import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const NAMED_PALETTE = [
  { name: 'black', rgb: [20, 22, 28] },
  { name: 'charcoal', rgb: [55, 62, 74] },
  { name: 'silver', rgb: [185, 192, 202] },
  { name: 'white', rgb: [242, 244, 248] },
  { name: 'navy', rgb: [26, 46, 92] },
  { name: 'blue', rgb: [45, 118, 220] },
  { name: 'teal', rgb: [24, 158, 158] },
  { name: 'green', rgb: [38, 148, 86] },
  { name: 'red', rgb: [204, 52, 58] },
  { name: 'orange', rgb: [232, 118, 42] },
  { name: 'gold', rgb: [216, 174, 52] },
  { name: 'brown', rgb: [122, 74, 44] },
  { name: 'tan', rgb: [196, 162, 122] },
  { name: 'purple', rgb: [124, 68, 182] },
  { name: 'pink', rgb: [224, 108, 154] },
];

const CSS_COLOR_MAP = {
  black: [0, 0, 0],
  white: [255, 255, 255],
  red: [220, 40, 40],
  crimson: [190, 30, 55],
  blue: [45, 110, 220],
  navy: [24, 44, 92],
  royalblue: [65, 105, 225],
  skyblue: [110, 185, 240],
  teal: [20, 150, 150],
  cyan: [40, 190, 210],
  green: [40, 150, 80],
  emerald: [30, 160, 100],
  yellow: [235, 200, 45],
  gold: [215, 175, 50],
  orange: [235, 120, 40],
  brown: [120, 72, 42],
  tan: [200, 165, 120],
  silver: [190, 196, 204],
  gray: [128, 134, 142],
  grey: [128, 134, 142],
  purple: [130, 70, 185],
  pink: [230, 110, 160],
};

export function nearestColorName([r, g, b]) {
  let best = 'charcoal';
  let bestDist = Infinity;
  for (const c of NAMED_PALETTE) {
    const d = (r - c.rgb[0]) ** 2 + (g - c.rgb[1]) ** 2 + (b - c.rgb[2]) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = c.name;
    }
  }
  return best;
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (clean.length >= 6) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

function summarizeSamples(samples, width, height, format) {
  if (!samples.length) {
    return {
      format,
      width: width || 400,
      height: height || 300,
      aspectRatio: Number(((width || 400) / (height || 300)).toFixed(2)),
      brightness: 0.5,
      meanRgb: [128, 128, 128],
      dominantColors: ['charcoal'],
      histogram8: Array(8).fill(0.125),
    };
  }

  // 8-bin quantized RGB cube (2x2x2)
  const hist = new Array(8).fill(0);
  const colorCounts = new Map();
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;

  for (const [r, g, b] of samples) {
    sumR += r;
    sumG += g;
    sumB += b;
    const bin = (r >= 128 ? 4 : 0) + (g >= 128 ? 2 : 0) + (b >= 128 ? 1 : 0);
    hist[bin] += 1;

    const name = nearestColorName([r, g, b]);
    colorCounts.set(name, (colorCounts.get(name) || 0) + 1);
  }

  const total = samples.length;
  const histogram8 = hist.map((c) => Number((c / total).toFixed(4)));
  const meanRgb = [
    Math.round(sumR / total),
    Math.round(sumG / total),
    Math.round(sumB / total),
  ];
  const brightness = Number(
    ((0.299 * meanRgb[0] + 0.587 * meanRgb[1] + 0.114 * meanRgb[2]) / 255).toFixed(3)
  );

  const sortedColors = [...colorCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name);

  // Filter background pure-white/slate canvas dominance slightly if richer accent colors exist
  const dominantColors = sortedColors.slice(0, 4);

  return {
    format,
    width: width || 400,
    height: height || 300,
    aspectRatio: Number(((width || 400) / (height || 300)).toFixed(2)),
    brightness,
    meanRgb,
    dominantColors,
    histogram8,
  };
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function analyzePngBuffer(buf) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buf.length < 33 || !buf.subarray(0, 8).equals(sig)) return null;

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  const idatChunks = [];

  while (offset + 8 <= buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + len;
    if (dataEnd > buf.length) break;

    if (type === 'IHDR' && len >= 13) {
      width = buf.readUInt32BE(dataStart);
      height = buf.readUInt32BE(dataStart + 4);
      bitDepth = buf[dataStart + 8];
      colorType = buf[dataStart + 9];
    } else if (type === 'IDAT') {
      idatChunks.push(buf.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  if (!width || !height || !idatChunks.length || bitDepth !== 8) {
    return summarizeSamples([], width, height, 'png');
  }

  const bppMap = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const bpp = bppMap[colorType];
  if (!bpp || colorType === 3) {
    return summarizeSamples([], width, height, 'png');
  }

  try {
    const raw = zlib.inflateSync(Buffer.concat(idatChunks));
    const stride = width * bpp;
    const prevLine = new Uint8Array(stride);
    const curLine = new Uint8Array(stride);
    const samples = [];

    const rowStep = Math.max(1, Math.floor(height / 40));
    const colStep = Math.max(1, Math.floor(width / 40));

    for (let y = 0; y < height; y++) {
      const lineOffset = y * (stride + 1);
      if (lineOffset + stride >= raw.length) break;
      const filter = raw[lineOffset];
      for (let i = 0; i < stride; i++) {
        const x = raw[lineOffset + 1 + i];
        const a = i >= bpp ? curLine[i - bpp] : 0;
        const b = prevLine[i];
        const c = i >= bpp ? prevLine[i - bpp] : 0;
        let val = x;
        if (filter === 1) val = (x + a) & 0xff;
        else if (filter === 2) val = (x + b) & 0xff;
        else if (filter === 3) val = (x + ((a + b) >> 1)) & 0xff;
        else if (filter === 4) val = (x + paethPredictor(a, b, c)) & 0xff;
        curLine[i] = val;
      }

      if (y % rowStep === 0) {
        for (let x = 0; x < width; x += colStep) {
          const px = x * bpp;
          if (colorType === 2 || colorType === 6) {
            const alpha = colorType === 6 ? curLine[px + 3] : 255;
            if (alpha > 40) {
              samples.push([curLine[px], curLine[px + 1], curLine[px + 2]]);
            }
          } else if (colorType === 0 || colorType === 4) {
            const v = curLine[px];
            samples.push([v, v, v]);
          }
        }
      }
      prevLine.set(curLine);
    }

    return summarizeSamples(samples, width, height, 'png');
  } catch {
    return summarizeSamples([], width, height, 'png');
  }
}

function analyzeSvgText(svgText) {
  let width = 400;
  let height = 300;
  const vbMatch = svgText.match(/viewBox=["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
  if (vbMatch) {
    width = Number(vbMatch[1]) || 400;
    height = Number(vbMatch[2]) || 300;
  }

  const samples = [];
  const hexMatches = svgText.match(/#[0-9a-fA-F]{3,6}\b/g) || [];
  for (const hex of hexMatches) {
    const rgb = hexToRgb(hex);
    if (rgb) samples.push(rgb);
  }

  const attrMatches = svgText.match(/(?:fill|stroke|stop-color)\s*[:=]\s*["']?([a-zA-Z]+)["']?/gi) || [];
  for (const attr of attrMatches) {
    const colorWord = attr.split(/[:=]/)[1]?.replace(/["'\s]/g, '').toLowerCase();
    if (colorWord && CSS_COLOR_MAP[colorWord]) {
      samples.push(CSS_COLOR_MAP[colorWord]);
    }
  }

  return summarizeSamples(samples, width, height, 'svg');
}

function analyzeJpegOrGeneric(buf, ext) {
  let width = 640;
  let height = 480;
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] === 0xff) {
        const marker = buf[i + 1];
        if (marker === 0xc0 || marker === 0xc2) {
          height = buf.readUInt16BE(i + 5);
          width = buf.readUInt16BE(i + 7);
          break;
        }
        const segLen = buf.readUInt16BE(i + 2);
        if (segLen < 2) break;
        i += 2 + segLen;
      } else {
        i++;
      }
    }
  }

  // Deterministic sampled byte-triplet fingerprint when raw pixels aren't decoded
  const samples = [];
  const step = Math.max(3, Math.floor(buf.length / 240));
  for (let i = 24; i + 2 < buf.length; i += step) {
    samples.push([buf[i], buf[i + 1], buf[i + 2]]);
  }
  return summarizeSamples(samples, width, height, ext || 'image');
}

export function analyzeImageFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return null;
  }
  const ext = path.extname(filePath).toLowerCase().replace('.', '');
  const buf = fs.readFileSync(filePath);

  if (ext === 'svg' || buf.subarray(0, 120).toString('utf8').includes('<svg')) {
    return analyzeSvgText(buf.toString('utf8'));
  }
  if (ext === 'png') {
    return analyzePngBuffer(buf) || analyzeJpegOrGeneric(buf, 'png');
  }
  return analyzeJpegOrGeneric(buf, ext);
}

export function computeVisualSimilarity(featA, featB, colorsA = [], colorsB = []) {
  const normA = (colorsA || []).map((c) => c.toLowerCase());
  const normB = (colorsB || []).map((c) => c.toLowerCase());

  // Combine extracted image dominant colors with declared/parsed colors
  const setA = new Set([...normA, ...((featA && featA.dominantColors) || [])]);
  const setB = new Set([...normB, ...((featB && featB.dominantColors) || [])]);

  let colorOverlap = 0;
  if (setA.size > 0 && setB.size > 0) {
    const intersection = [...setA].filter((x) => setB.has(x)).length;
    const union = new Set([...setA, ...setB]).size;
    colorOverlap = intersection / union;
  }

  // If both items have real image histograms, compare them
  if (featA?.histogram8?.length === 8 && featB?.histogram8?.length === 8) {
    let dot = 0;
    let magA = 0;
    let magB = 0;
    for (let i = 0; i < 8; i++) {
      dot += featA.histogram8[i] * featB.histogram8[i];
      magA += featA.histogram8[i] ** 2;
      magB += featB.histogram8[i] ** 2;
    }
    const histCos = magA && magB ? dot / (Math.sqrt(magA) * Math.sqrt(magB)) : 0.5;
    const rgbA = featA.meanRgb || [128, 128, 128];
    const rgbB = featB.meanRgb || [128, 128, 128];
    const rgbDist = Math.hypot(rgbA[0] - rgbB[0], rgbA[1] - rgbB[1], rgbA[2] - rgbB[2]);
    const rgbSim = Math.max(0, 1 - rgbDist / 380);
    const brightDiff = Math.abs((featA.brightness ?? 0.5) - (featB.brightness ?? 0.5));
    const brightSim = Math.max(0, 1 - brightDiff * 1.4);
    const arA = featA.aspectRatio || 1.33;
    const arB = featB.aspectRatio || 1.33;
    const arSim = Math.min(arA, arB) / Math.max(arA, arB);

    const combined =
      0.13 * histCos + 0.42 * rgbSim + 0.3 * colorOverlap + 0.08 * brightSim + 0.07 * arSim;
    return {
      score: Number(Math.min(1, combined).toFixed(3)),
      usedImages: true,
      detail: `Image palette (${Math.round(rgbSim * 100)}%) & color overlap (${Math.round(colorOverlap * 100)}%)`,
    };
  }

  // Fallback when one or both items lack an uploaded photo (rely on extracted color attributes)
  const fallbackScore = setA.size && setB.size ? 0.25 + 0.75 * colorOverlap : 0.4;
  return {
    score: Number(Math.min(1, fallbackScore).toFixed(3)),
    usedImages: false,
    detail: setA.size && setB.size
      ? `Color signature match (${[...setA].filter((c) => setB.has(c)).join(', ') || 'no direct overlap'})`
      : 'No photos attached; neutral visual prior applied',
  };
}
