import fs from 'node:fs';
import path from 'node:path';
import { analyzeImageFile } from '../imageAnalyzer.js';

export const CATEGORIES = [
  'Electronics',
  'Identification Card',
  'Wallet',
  'Book',
  'Personal Accessory',
  'Bag & Backpack',
  'Keys',
  'Other',
];

const CATEGORY_RULES = [
  {
    category: 'Identification Card',
    keywords: ['id card', 'student id', 'badge', 'passport', 'driver license', 'license', 'keycard', 'access card', 'campus card', 'lanyard'],
  },
  {
    category: 'Electronics',
    keywords: ['macbook', 'laptop', 'iphone', 'phone', 'smartphone', 'ipad', 'tablet', 'airpods', 'earbuds', 'headphones', 'sony', 'bose', 'kindle', 'watch', 'smartwatch', 'charger', 'ssd', 'usb', 'camera', 'switch'],
  },
  {
    category: 'Wallet',
    keywords: ['wallet', 'purse', 'cardholder', 'billfold', 'coin pouch', 'clutch'],
  },
  {
    category: 'Book',
    keywords: ['book', 'textbook', 'notebook', 'journal', 'planner', 'novel', 'binder', 'calculus', 'physics', 'manual'],
  },
  {
    category: 'Bag & Backpack',
    keywords: ['backpack', 'bag', 'tote', 'duffel', 'messenger', 'satchel', 'luggage', 'suitcase'],
  },
  {
    category: 'Keys',
    keywords: ['key', 'keys', 'keychain', 'car key', 'fob', 'carabiner'],
  },
  {
    category: 'Personal Accessory',
    keywords: ['bottle', 'hydro flask', 'flask', 'thermos', 'glasses', 'sunglasses', 'ray-ban', 'umbrella', 'scarf', 'ring', 'bracelet', 'watch', 'hat', 'cap', 'earrings', 'necklace'],
  },
];

const KNOWN_BRANDS = [
  'Apple', 'MacBook', 'iPhone', 'iPad', 'AirPods', 'Samsung', 'Sony', 'Bose', 'Dell', 'Lenovo',
  'HP', 'Asus', 'Kindle', 'Hydro Flask', 'Yeti', 'Ray-Ban', 'Oakley', 'Herschel', 'Fjallraven',
  'North Face', 'Patagonia', 'Nike', 'Adidas', 'Coach', 'Fossil', 'Casio', 'Garmin', 'Logitech', 'Anker',
];

const COLOR_WORDS = [
  'black', 'charcoal', 'silver', 'white', 'navy', 'blue', 'teal', 'green', 'red', 'crimson',
  'orange', 'gold', 'yellow', 'brown', 'tan', 'leather', 'purple', 'pink', 'rose', 'space gray', 'gray',
];

const FEATURE_PATTERNS = [
  { regex: /(?:with|has)\s+([^.,;]+?sticker[s]?)/gi, label: (m) => m[1].trim() },
  { regex: /(?:engraved|engravings?)\s+(?:with\s+)?([^.,;]+)/gi, label: (m) => `engraved: ${m[1].trim()}` },
  { regex: /(?:scratch|scratched|dent|crack|cracked|scuff)[^.,;]*/gi, label: (m) => m[0].trim() },
  { regex: /(?:in|inside)\s+(?:a\s+)?([a-z]+\s+(?:silicone\s+)?case|sleeve|pouch|holder)/gi, label: (m) => m[1].trim() },
  { regex: /(?:lanyard|keychain|charm|tag|bookmark|initials|monogram)[^.,;]*/gi, label: (m) => m[0].trim() },
];

export function inferCategory(text, providedCategory) {
  if (providedCategory && CATEGORIES.includes(providedCategory) && providedCategory !== 'Other') {
    return providedCategory;
  }
  const lower = text.toLowerCase();
  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      return rule.category;
    }
  }
  return providedCategory && CATEGORIES.includes(providedCategory) ? providedCategory : 'Other';
}

export function extractTextAttributes(title = '', description = '', extraSecret = '') {
  const combined = `${title} ${description}`.trim();
  const lower = combined.toLowerCase();

  const brand = KNOWN_BRANDS.find((b) => lower.includes(b.toLowerCase())) || '';

  const colors = [];
  for (const c of COLOR_WORDS) {
    if (new RegExp(`\\b${c}\\b`, 'i').test(lower)) {
      const normalized = c === 'space gray' || c === 'gray' ? 'charcoal' : c === 'crimson' ? 'red' : c;
      if (!colors.includes(normalized)) colors.push(normalized);
    }
  }

  const distinctiveFeatures = [];
  for (const fp of FEATURE_PATTERNS) {
    const matches = [...combined.matchAll(fp.regex)];
    for (const m of matches) {
      const val = fp.label(m);
      if (val && !distinctiveFeatures.includes(val)) {
        distinctiveFeatures.push(val);
      }
    }
  }

  const secretDetails = [];
  if (extraSecret && typeof extraSecret === 'string') {
    extraSecret
      .split(/[;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((s) => secretDetails.push(s));
  } else if (Array.isArray(extraSecret)) {
    extraSecret.map((s) => String(s).trim()).filter(Boolean).forEach((s) => secretDetails.push(s));
  }

  return { brand, colors, distinctiveFeatures, secretDetails };
}

async function callGeminiVisionIfConfigured({ geminiApiKey, title, description, imagePath }) {
  if (!geminiApiKey) return null;
  try {
    const parts = [
      {
        text: `You are an Intake & Multimodal Vision Agent for a Lost & Found platform.
Analyze the submitted item and return ONLY valid JSON with fields:
{
  "category": one of ${JSON.stringify(CATEGORIES)},
  "brand": string,
  "primaryColors": string[],
  "distinctiveFeatures": string[],
  "aiSummary": string (1 concise sentence)
}
Title: ${title}
Description: ${description}`,
      },
    ];

    if (imagePath && fs.existsSync(imagePath)) {
      const ext = path.extname(imagePath).toLowerCase();
      const mimeMap = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
      const mimeType = mimeMap[ext];
      if (mimeType) {
        const b64 = fs.readFileSync(imagePath).toString('base64');
        parts.push({ inline_data: { mime_type: mimeType, data: b64 } });
      }
    }

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
        }),
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function runIntakeVisionAgent(input, { geminiApiKey = '' } = {}) {
  const imageFeatures = input.imageFilePath ? analyzeImageFile(input.imageFilePath) : null;
  const textAttrs = extractTextAttributes(input.title, input.description, input.secretDetails);

  let aiProvider = 'local-multimodal';
  let category = inferCategory(`${input.title} ${input.description}`, input.category);
  let brand = input.brand || textAttrs.brand;

  const mergedColors = [...textAttrs.colors];
  if (imageFeatures?.dominantColors) {
    for (const c of imageFeatures.dominantColors) {
      if (!mergedColors.includes(c) && c !== 'white') {
        mergedColors.push(c);
      }
    }
  }
  if (!mergedColors.length && imageFeatures?.dominantColors?.length) {
    mergedColors.push(...imageFeatures.dominantColors.slice(0, 2));
  }

  let distinctiveFeatures = [...new Set([...(input.distinctiveFeatures || []), ...textAttrs.distinctiveFeatures])];
  let aiSummary = `${category}${brand ? ` (${brand})` : ''} in ${mergedColors.slice(0, 2).join('/') || 'neutral tones'}${
    distinctiveFeatures.length ? ` featuring ${distinctiveFeatures.slice(0, 2).join(', ')}` : ''
  }.`;

  // Optional Gemini Multimodal enhancement
  const geminiResult = await callGeminiVisionIfConfigured({
    geminiApiKey,
    title: input.title,
    description: input.description,
    imagePath: input.imageFilePath,
  });

  if (geminiResult) {
    aiProvider = 'gemini-2.5-flash';
    if (CATEGORIES.includes(geminiResult.category)) category = geminiResult.category;
    if (geminiResult.brand && !brand) brand = geminiResult.brand;
    if (Array.isArray(geminiResult.primaryColors)) {
      for (const c of geminiResult.primaryColors) {
        const lc = String(c).toLowerCase();
        if (!mergedColors.includes(lc)) mergedColors.push(lc);
      }
    }
    if (Array.isArray(geminiResult.distinctiveFeatures)) {
      distinctiveFeatures = [...new Set([...distinctiveFeatures, ...geminiResult.distinctiveFeatures])];
    }
    if (geminiResult.aiSummary) aiSummary = geminiResult.aiSummary;
  }

  return {
    category,
    brand,
    primaryColors: mergedColors.slice(0, 5),
    distinctiveFeatures: distinctiveFeatures.slice(0, 6),
    secretDetails: textAttrs.secretDetails,
    imageFeatures: imageFeatures || {},
    aiSummary,
    aiProvider,
  };
}
