const MODEL_ID = 'Xenova/clip-vit-base-patch32';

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
