import fs from 'node:fs/promises';
import path from 'node:path';

const MODEL_ID = 'Xenova/clip-vit-base-patch32';
const PROTOTYPE_CACHE_FILE = '/tmp/.cache/huggingface/category-prototypes.json';

export function l2Normalize(vec) {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i += 1) {
    sumSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(sumSq);
  if (norm === 0) {
    return Array.from(vec);
  }
  const out = new Array(vec.length);
  for (let i = 0; i < vec.length; i += 1) {
    out[i] = vec[i] / norm;
  }
  return out;
}

function configureTransformersEnv(transformersEnv) {
  if (transformersEnv?.backends?.onnx?.wasm) {
    transformersEnv.backends.onnx.wasm.numThreads = 1;
  }
  if (process.env.NODE_ENV === 'production' && transformersEnv) {
    transformersEnv.cacheDir = '/tmp/.cache/huggingface';
  }
}

export function createEmbeddingService() {
  let visionPromise = null;
  let textPromise = null;

  async function loadVision() {
    if (!visionPromise) {
      visionPromise = (async () => {
        const {
          AutoProcessor,
          CLIPVisionModelWithProjection,
          RawImage,
          env: transformersEnv,
        } = await import('@huggingface/transformers');
        configureTransformersEnv(transformersEnv);

        const [processor, visionModel] = await Promise.all([
          AutoProcessor.from_pretrained(MODEL_ID),
          CLIPVisionModelWithProjection.from_pretrained(MODEL_ID, { dtype: 'q8' }),
        ]);

        return { processor, visionModel, RawImage };
      })().catch((err) => {
        visionPromise = null;
        throw err;
      });
    }
    return visionPromise;
  }

  async function loadText() {
    if (!textPromise) {
      textPromise = (async () => {
        const {
          AutoTokenizer,
          CLIPTextModelWithProjection,
          env: transformersEnv,
        } = await import('@huggingface/transformers');
        configureTransformersEnv(transformersEnv);

        const [tokenizer, textModel] = await Promise.all([
          AutoTokenizer.from_pretrained(MODEL_ID),
          CLIPTextModelWithProjection.from_pretrained(MODEL_ID, { dtype: 'q8' }),
        ]);

        return { tokenizer, textModel };
      })().catch((err) => {
        textPromise = null;
        throw err;
      });
    }
    return textPromise;
  }

  async function embedImageBuffer(buffer, mimeType = 'image/png') {
    const { processor, visionModel, RawImage } = await loadVision();
    const blob = new Blob([buffer], { type: mimeType });
    const image = await RawImage.fromBlob(blob);
    const imageInputs = await processor(image);
    const { image_embeds } = await visionModel(imageInputs);
    return l2Normalize(image_embeds.data);
  }

  async function embedText(text) {
    const { tokenizer, textModel } = await loadText();
    const textInputs = tokenizer([text], { padding: true, truncation: true });
    const { text_embeds } = await textModel(textInputs);
    return l2Normalize(text_embeds.data);
  }

  return {
    embedImageBuffer,
    embedText,
  };
}

export const CATEGORY_PROTOTYPES = {
  id_card: {
    prompt: 'a student ID card, smart card, or campus access badge',
    question: 'What is the department, batch year, or last 4 digits on the ID card?',
  },
  electronics: {
    prompt: 'electronics, smartphone, laptop, charger, power bank, or wireless earphones',
    question: 'What brand, model, or distinctive case/sticker identifies it?',
  },
  bottle: {
    prompt: 'a reusable water bottle, insulated flask, or thermos tumbler',
    question: 'What sticker, dent, or brand engraving is on the bottle?',
  },
  keys: {
    prompt: 'a set of metal keys or a keychain ring',
    question: 'How many keys are on the ring and what keychain tag is attached?',
  },
  bag: {
    prompt: 'a backpack, duffel bag, laptop sleeve, or tote bag',
    question: 'What items are inside or what distinctive patch or pin is on the bag?',
  },
  wallet: {
    prompt: 'a leather wallet, purse, or card holder',
    question: 'What brand or cards/cash are inside the wallet?',
  },
  books: {
    prompt: 'a textbook, spiral notebook, binder, or study diary',
    question: 'What subject name, writing, or bookmark is inside the cover?',
  },
  clothing: {
    prompt: 'a hoodie, jacket, cap, shirt, or piece of clothing',
    question: 'What size tag, brand, or mark is on the clothing item?',
  },
  other: {
    prompt: 'a personal campus item, umbrella, glasses, or watch',
    question: 'Describe one unique mark or detail only the owner would know.',
  },
};

const categoryPrototypeCache = new WeakMap();

export function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length !== vecB.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i += 1) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export async function classifyImageCategories(imageEmbedding, embeddingService) {
  let prototypes = categoryPrototypeCache.get(embeddingService);
  if (!prototypes && process.env.NODE_ENV === 'production') {
    try {
      const raw = await fs.readFile(PROTOTYPE_CACHE_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && Object.keys(CATEGORY_PROTOTYPES).every((k) => Array.isArray(parsed[k]))) {
        prototypes = parsed;
        categoryPrototypeCache.set(embeddingService, prototypes);
      }
    } catch {
      // Cache miss — compute below
    }
  }
  if (!prototypes) {
    prototypes = {};
    for (const [category, cfg] of Object.entries(CATEGORY_PROTOTYPES)) {
      prototypes[category] = await embeddingService.embedText(cfg.prompt);
    }
    categoryPrototypeCache.set(embeddingService, prototypes);
    if (process.env.NODE_ENV === 'production') {
      try {
        await fs.mkdir(path.dirname(PROTOTYPE_CACHE_FILE), { recursive: true });
        await fs.writeFile(PROTOTYPE_CACHE_FILE, JSON.stringify(prototypes));
      } catch {
        // Non-fatal cache write failure
      }
    }
  }

  let bestCategory = 'other';
  let bestScore = -Infinity;

  for (const [category, protoVec] of Object.entries(prototypes)) {
    const score = cosineSimilarity(imageEmbedding, protoVec);
    if (score > bestScore) {
      bestScore = score;
      bestCategory = category;
    }
  }

  return {
    suggestedCategory: bestCategory,
    confidence: Number(Math.max(0, Math.min(1, bestScore)).toFixed(4)),
    suggestedVerificationQuestion:
      CATEGORY_PROTOTYPES[bestCategory]?.question || CATEGORY_PROTOTYPES.other.question,
  };
}

export function createMlMutex() {
  let tail = Promise.resolve();
  return function runExclusive(fn) {
    const next = tail.then(fn, fn);
    tail = next.catch(() => {});
    return next;
  };
}
