import sharp from 'sharp';

function srgbChannelToLinear(c) {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function labPivot(t) {
  return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
}

export function rgbToLab(r, g, b) {
  const lr = srgbChannelToLinear(r);
  const lg = srgbChannelToLinear(g);
  const lb = srgbChannelToLinear(b);

  // sRGB D65 -> XYZ (scaled to reference white)
  const x = (lr * 0.4124564 + lg * 0.3575761 + lb * 0.1804375) / 0.95047;
  const y = (lr * 0.2126729 + lg * 0.7151522 + lb * 0.072175) / 1.0;
  const z = (lr * 0.0193339 + lg * 0.119192 + lb * 0.9503041) / 1.08883;

  const fx = labPivot(x);
  const fy = labPivot(y);
  const fz = labPivot(z);

  const L = 116 * fy - 16;
  const a = 500 * (fx - fy);
  const labB = 200 * (fy - fz);

  return [
    Number(L.toFixed(2)),
    Number(a.toFixed(2)),
    Number(labB.toFixed(2)),
  ];
}

export function deltaE76(labA, labB) {
  if (!Array.isArray(labA) || !Array.isArray(labB)) return Infinity;
  return Math.hypot(
    labA[0] - labB[0],
    labA[1] - labB[1],
    labA[2] - labB[2]
  );
}

function rgbToHex(r, g, b) {
  const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function isSaturatedLab(lab) {
  if (!Array.isArray(lab)) return false;
  return Math.hypot(lab[1], lab[2]) > 18;
}

export function getLabColorName([L, a, b]) {
  const chroma = Math.hypot(a, b);
  if (chroma < 12) {
    if (L < 22) return 'black';
    if (L < 55) return 'charcoal';
    if (L < 82) return 'gray';
    return 'white';
  }

  let hue = (Math.atan2(b, a) * 180) / Math.PI;
  if (hue < 0) hue += 360;

  if (hue >= 340 || hue < 20) {
    return L < 40 ? 'maroon' : 'red';
  }
  if (hue < 50) {
    return L < 48 ? 'brown' : 'orange';
  }
  if (hue < 85) {
    return L < 55 ? 'olive' : 'yellow';
  }
  if (hue < 160) {
    return L < 40 ? 'dark green' : 'green';
  }
  if (hue < 205) {
    return 'teal';
  }
  if (hue < 265) {
    return L < 38 ? 'navy' : 'blue';
  }
  if (hue < 310) {
    return 'purple';
  }
  return 'pink';
}

export async function extractColorSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return [];
  }

  const size = 16;
  const { data, info } = await sharp(buffer)
    .resize(size, size, { fit: 'cover' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const buckets = new Map();
  let totalWeight = 0;

  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      const idx = (y * info.width + x) * info.channels;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      const inCenter = x >= 3 && x <= 12 && y >= 3 && y <= 12;
      const weight = inCenter ? 2 : 1;
      totalWeight += weight;

      const lab = rgbToLab(r, g, b);
      const key = `${Math.round(lab[0] / 16)}:${Math.round(lab[1] / 16)}:${Math.round(lab[2] / 16)}`;

      const entry = buckets.get(key) || {
        weight: 0,
        sumR: 0,
        sumG: 0,
        sumB: 0,
        sumL: 0,
        sumA: 0,
        sumLabB: 0,
      };
      entry.weight += weight;
      entry.sumR += r * weight;
      entry.sumG += g * weight;
      entry.sumB += b * weight;
      entry.sumL += lab[0] * weight;
      entry.sumA += lab[1] * weight;
      entry.sumLabB += lab[2] * weight;
      buckets.set(key, entry);
    }
  }

  if (totalWeight === 0 || buckets.size === 0) {
    return [];
  }

  const topBuckets = Array.from(buckets.values())
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3);

  const topWeightSum = topBuckets.reduce((acc, item) => acc + item.weight, 0);

  return topBuckets.map((entry) => {
    const lab = [
      Number((entry.sumL / entry.weight).toFixed(2)),
      Number((entry.sumA / entry.weight).toFixed(2)),
      Number((entry.sumLabB / entry.weight).toFixed(2)),
    ];
    return {
      lab,
      hex: rgbToHex(
        entry.sumR / entry.weight,
        entry.sumG / entry.weight,
        entry.sumB / entry.weight
      ),
      name: getLabColorName(lab),
      weight: Number((entry.weight / topWeightSum).toFixed(3)),
    };
  });
}

function directedColorScore(src, dst) {
  let score = 0;
  let totalWeight = 0;
  for (const cA of src) {
    let minD = Infinity;
    for (const cB of dst) {
      const d = deltaE76(cA.lab, cB.lab);
      if (d < minD) minD = d;
    }
    const sim = Math.max(0, 1 - minD / 60);
    const w = cA.weight ?? 1;
    score += sim * w;
    totalWeight += w;
  }
  return totalWeight > 0 ? score / totalWeight : 0;
}

export function computeColorSimilarity(sigA, sigB) {
  if (!Array.isArray(sigA) || !sigA.length || !Array.isArray(sigB) || !sigB.length) {
    return { score: 0, conflict: false, sharedColorName: null };
  }

  let minDeltaE = Infinity;
  let bestPair = null;

  for (const cA of sigA) {
    for (const cB of sigB) {
      const d = deltaE76(cA.lab, cB.lab);
      if (d < minDeltaE) {
        minDeltaE = d;
        bestPair = [cA, cB];
      }
    }
  }

  const satA = sigA.filter((c) => isSaturatedLab(c.lab) && (c.weight ?? 1) >= 0.2);
  const satB = sigB.filter((c) => isSaturatedLab(c.lab) && (c.weight ?? 1) >= 0.2);

  let conflict = false;
  if (satA.length > 0 && satB.length > 0) {
    let minSatDeltaE = Infinity;
    for (const cA of satA) {
      for (const cB of satB) {
        const d = deltaE76(cA.lab, cB.lab);
        if (d < minSatDeltaE) minSatDeltaE = d;
      }
    }
    conflict = minSatDeltaE > 45;
  } else if (minDeltaE > 55) {
    conflict = true;
  }

  const symScore = (directedColorScore(sigA, sigB) + directedColorScore(sigB, sigA)) / 2;
  const finalScore = conflict ? 0 : Number(Math.max(0, Math.min(1, symScore)).toFixed(4));

  return {
    score: finalScore,
    conflict,
    sharedColorName: !conflict && minDeltaE <= 25 && bestPair ? bestPair[0].name : null,
  };
}
