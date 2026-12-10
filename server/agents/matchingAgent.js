import { computeVisualSimilarity } from '../imageAnalyzer.js';
import { computeSpatialScore } from '../venues.js';

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'near', 'by', 'is', 'was', 'it', 'my', 'i', 'lost', 'found', 'item', 'left', 'around',
]);

const SYNONYMS = {
  laptop: ['macbook', 'notebook', 'computer', 'ultrabook'],
  macbook: ['laptop', 'apple', 'notebook'],
  earbuds: ['airpods', 'headphones', 'earphones'],
  airpods: ['earbuds', 'headphones', 'apple'],
  headphones: ['earbuds', 'airpods', 'headset', 'sony', 'bose'],
  wallet: ['cardholder', 'billfold', 'purse'],
  id: ['badge', 'card', 'identification', 'student', 'license'],
  badge: ['id', 'card', 'lanyard', 'pass'],
  bottle: ['flask', 'thermos', 'hydro'],
  textbook: ['book', 'manual', 'workbook'],
  book: ['textbook', 'novel', 'journal', 'notebook'],
  backpack: ['bag', 'rucksack', 'pack'],
  bag: ['backpack', 'tote', 'satchel'],
  gray: ['grey', 'charcoal', 'silver', 'space'],
  grey: ['gray', 'charcoal', 'silver'],
  blue: ['navy', 'cobalt', 'teal'],
  navy: ['blue', 'dark'],
};

export function tokenize(text = '') {
  const raw = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));

  const expanded = new Set(raw);
  for (const w of raw) {
    if (SYNONYMS[w]) {
      for (const syn of SYNONYMS[w]) expanded.add(syn);
    }
  }
  return expanded;
}

const SUBTYPE_GROUPS = [
  { subtype: 'laptop', words: ['laptop', 'macbook', 'notebook', 'ultrabook', 'chromebook', 'thinkpad'] },
  { subtype: 'phone', words: ['iphone', 'phone', 'smartphone', 'galaxy', 'pixel'] },
  { subtype: 'earbuds', words: ['airpods', 'earbuds', 'earphones', 'buds'] },
  { subtype: 'headphones', words: ['headphones', 'headset', 'wh-1000xm5', 'over-ear'] },
  { subtype: 'tablet', words: ['ipad', 'tablet', 'kindle', 'e-reader'] },
  { subtype: 'storage_power', words: ['ssd', 'usb', 'charger', 'adapter', 'powerbank', 'cable'] },
  { subtype: 'watch', words: ['watch', 'smartwatch', 'garmin'] },
];

export function detectSubtype(item) {
  const text = `${item.title || ''} ${item.description || ''}`.toLowerCase();
  for (const g of SUBTYPE_GROUPS) {
    if (g.words.some((w) => text.includes(w))) return g.subtype;
  }
  return null;
}

export function computeSemanticScore(lostItem, foundItem) {
  const catMatch = lostItem.category === foundItem.category;
  const compatibleCategories =
    (lostItem.category === 'Personal Accessory' && foundItem.category === 'Electronics') ||
    (lostItem.category === 'Electronics' && foundItem.category === 'Personal Accessory');

  const subA = detectSubtype(lostItem);
  const subB = detectSubtype(foundItem);
  const subtypeConflict = Boolean(subA && subB && subA !== subB);

  const categoryScore = subtypeConflict ? 0.1 : catMatch ? 1.0 : compatibleCategories ? 0.45 : 0.05;

  const brandA = (lostItem.brand || '').trim().toLowerCase();
  const brandB = (foundItem.brand || '').trim().toLowerCase();
  const brandScore =
    brandA && brandB
      ? brandA === brandB
        ? 1.0
        : brandA.includes(brandB) || brandB.includes(brandA)
        ? 0.85
        : 0.1
      : 0.5;

  const tokensA = tokenize(
    `${lostItem.title} ${lostItem.description} ${(lostItem.distinctiveFeatures || []).join(' ')}`
  );
  const tokensB = tokenize(
    `${foundItem.title} ${foundItem.description} ${(foundItem.distinctiveFeatures || []).join(' ')}`
  );

  let tokenOverlap = 0;
  if (tokensA.size > 0 && tokensB.size > 0) {
    const inter = [...tokensA].filter((t) => tokensB.has(t)).length;
    const union = new Set([...tokensA, ...tokensB]).size;
    // Slightly boost recall-weighted overlap so concise titles still match rich descriptions
    const jaccard = inter / union;
    const recall = inter / Math.min(tokensA.size, tokensB.size);
    tokenOverlap = 0.45 * jaccard + 0.55 * recall;
  }

  let score = 0.35 * categoryScore + 0.2 * brandScore + 0.45 * tokenOverlap;
  if ((!catMatch && !compatibleCategories) || subtypeConflict) {
    score = Math.min(score, 0.2);
  }

  return {
    score: Number(Math.min(1, score).toFixed(3)),
    catMatch: catMatch && !subtypeConflict,
    subtypeConflict,
    brandMatch: Boolean(brandA && brandB && brandA === brandB),
    detail: subtypeConflict
      ? `Different device subtypes (${subA} vs ${subB})`
      : catMatch
      ? `Same category (${lostItem.category})${brandA && brandA === brandB ? `, brand match (${lostItem.brand})` : ''}, ${Math.round(tokenOverlap * 100)}% text/feature alignment`
      : `Category mismatch (${lostItem.category} vs ${foundItem.category})`,
  };
}

export function computeTemporalScore(lostAtIso, foundAtIso) {
  const lostMs = new Date(lostAtIso).getTime();
  const foundMs = new Date(foundAtIso).getTime();
  if (Number.isNaN(lostMs) || Number.isNaN(foundMs)) {
    return { score: 0.5, hoursDelta: null, reason: 'Insufficient timestamp precision' };
  }

  const diffHours = (foundMs - lostMs) / (1000 * 60 * 60);

  // Found before lost? Allow small 3-hour grace for estimated user times, penalize larger inversions
  if (diffHours < -3) {
    const absH = Math.abs(diffHours);
    const penalty = Math.max(0.05, 0.35 * Math.exp(-absH / 24));
    return {
      score: Number(penalty.toFixed(3)),
      hoursDelta: Number(diffHours.toFixed(1)),
      reason: `Found timestamp is ${Math.round(absH)}h earlier than reported loss`,
    };
  }

  const absHours = Math.max(0, diffHours);
  let score = 1.0;
  if (absHours <= 4) score = 0.98;
  else if (absHours <= 24) score = 0.9;
  else if (absHours <= 72) score = 0.78;
  else if (absHours <= 168) score = 0.6;
  else score = Math.max(0.25, 0.6 * Math.exp(-(absHours - 168) / 240));

  const label =
    diffHours < 0
      ? `Found ~${Math.abs(diffHours).toFixed(1)}h within estimated loss window`
      : absHours < 1
      ? `Found ${Math.round(absHours * 60)} min after reported loss`
      : `Found ${absHours.toFixed(1)}h after reported loss`;

  return {
    score: Number(score.toFixed(3)),
    hoursDelta: Number(diffHours.toFixed(1)),
    reason: label,
  };
}

export function evaluateCandidatePair(lostItem, foundItem) {
  const visual = computeVisualSimilarity(
    lostItem.imageFeatures,
    foundItem.imageFeatures,
    lostItem.primaryColors,
    foundItem.primaryColors
  );
  const semantic = computeSemanticScore(lostItem, foundItem);
  const spatial = computeSpatialScore(lostItem, foundItem);
  const temporal = computeTemporalScore(lostItem.occurredAt, foundItem.occurredAt);

  // Weights: Visual 30%, Semantic/Attributes 35%, Spatial 20%, Temporal 15%
  let rawScore =
    visual.score * 30 +
    semantic.score * 35 +
    spatial.score * 20 +
    temporal.score * 15;

  // Hard guard against completely different item categories or device subtypes
  if (semantic.subtypeConflict || (!semantic.catMatch && semantic.score < 0.25)) {
    rawScore = Math.min(rawScore, 36);
  }

  const overallScore = Math.round(Math.min(99, Math.max(1, rawScore)));
  const tier =
    overallScore >= 78
      ? 'High Confidence'
      : overallScore >= 60
      ? 'Likely Match'
      : overallScore >= 48
      ? 'Possible Match'
      : 'Low';

  const reasoning = [
    `Semantic (${Math.round(semantic.score * 100)}%): ${semantic.detail}`,
    `Visual (${Math.round(visual.score * 100)}%): ${visual.detail}`,
    `Spatial (${Math.round(spatial.score * 100)}%): ${spatial.reason}`,
    `Temporal (${Math.round(temporal.score * 100)}%): ${temporal.reason}`,
  ].join(' • ');

  return {
    overallScore,
    tier,
    scoreBreakdown: {
      visual: Math.round(visual.score * 100),
      semantic: Math.round(semantic.score * 100),
      spatial: Math.round(spatial.score * 100),
      temporal: Math.round(temporal.score * 100),
    },
    reasoning,
  };
}

export function runMatchingAgent(targetItem, candidateItems, { threshold = 52 } = {}) {
  const matches = [];
  for (const candidate of candidateItems) {
    if (candidate.status === 'RECOVERED') continue;
    if (candidate.type === targetItem.type) continue;

    const lostItem = targetItem.type === 'lost' ? targetItem : candidate;
    const foundItem = targetItem.type === 'found' ? targetItem : candidate;

    const evaluation = evaluateCandidatePair(lostItem, foundItem);
    if (evaluation.overallScore >= threshold) {
      matches.push({
        lostItemId: lostItem.id,
        foundItemId: foundItem.id,
        lostItem,
        foundItem,
        ...evaluation,
      });
    }
  }

  return matches.sort((a, b) => b.overallScore - a.overallScore);
}
