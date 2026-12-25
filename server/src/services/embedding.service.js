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

export function createEmbeddingService() {
  let pipelinePromise = null;

  async function loadModels() {
    if (!pipelinePromise) {
      pipelinePromise = (async () => {
        const {
          AutoProcessor,
          AutoTokenizer,
          CLIPVisionModelWithProjection,
          CLIPTextModelWithProjection,
          RawImage,
        } = await import('@huggingface/transformers');

        const [processor, tokenizer, visionModel, textModel] = await Promise.all([
          AutoProcessor.from_pretrained(MODEL_ID),
          AutoTokenizer.from_pretrained(MODEL_ID),
          CLIPVisionModelWithProjection.from_pretrained(MODEL_ID),
          CLIPTextModelWithProjection.from_pretrained(MODEL_ID),
        ]);

        return { processor, tokenizer, visionModel, textModel, RawImage };
      })().catch((err) => {
        pipelinePromise = null;
        throw err;
      });
    }
    return pipelinePromise;
  }

  async function embedImageBuffer(buffer, mimeType = 'image/png') {
    const { processor, visionModel, RawImage } = await loadModels();
    const blob = new Blob([buffer], { type: mimeType });
    const image = await RawImage.fromBlob(blob);
    const imageInputs = await processor(image);
    const { image_embeds } = await visionModel(imageInputs);
    return l2Normalize(image_embeds.data);
  }

  async function embedText(text) {
    const { tokenizer, textModel } = await loadModels();
    const textInputs = tokenizer([text], { padding: true, truncation: true });
    const { text_embeds } = await textModel(textInputs);
    return l2Normalize(text_embeds.data);
  }

  return {
    embedImageBuffer,
    embedText,
  };
}
