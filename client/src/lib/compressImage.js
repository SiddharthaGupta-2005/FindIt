export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

function renameWithExtension(originalName, mimeType) {
  const base = String(originalName || 'photo').replace(/\.[^.]+$/, '');
  if (mimeType === 'image/webp') return `${base}.webp`;
  if (mimeType === 'image/jpeg') return `${base}.jpg`;
  return originalName || 'photo.png';
}

export async function compressAndStripExif(
  file,
  { maxDimension = 1600, quality = 0.82 } = {}
) {
  const originalBytes = file?.size || 0;

  if (
    !file ||
    typeof createImageBitmap !== 'function' ||
    typeof document === 'undefined'
  ) {
    return {
      file,
      originalBytes,
      compressedBytes: originalBytes,
      stripped: false,
    };
  }

  let bitmap = null;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        file,
        originalBytes,
        compressedBytes: originalBytes,
        stripped: false,
      };
    }

    ctx.drawImage(bitmap, 0, 0, width, height);

    let blob = await canvasToBlob(canvas, 'image/webp', quality);
    let outputType = 'image/webp';
    if (!blob || blob.size === 0) {
      blob = await canvasToBlob(canvas, 'image/jpeg', quality);
      outputType = 'image/jpeg';
    }

    if (!blob || blob.size === 0) {
      return {
        file,
        originalBytes,
        compressedBytes: originalBytes,
        stripped: false,
      };
    }

    const compressedFile = new File(
      [blob],
      renameWithExtension(file.name, outputType),
      { type: outputType, lastModified: Date.now() }
    );

    return {
      file: compressedFile,
      originalBytes,
      compressedBytes: compressedFile.size,
      stripped: true,
    };
  } catch {
    return {
      file,
      originalBytes,
      compressedBytes: originalBytes,
      stripped: false,
    };
  } finally {
    if (bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
  }
}
