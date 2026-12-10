import { tokenize } from './matchingAgent.js';

function extractKeywords(text) {
  return [...tokenize(text)].filter((w) => w.length >= 2);
}

function buildQuestionFromSecret(secret, index, category) {
  const lower = secret.toLowerCase();
  const keywords = extractKeywords(secret);
  // Extract numbers / codes too (e.g. last 4 digits, page numbers)
  const nums = secret.match(/\d{2,6}/g) || [];

  let prompt = `Provide a specific identifying detail not visible in public listings (check ${index + 1}).`;
  let hint = 'Describe unique internal, hidden, or personalized markings.';

  if (lower.includes('wallpaper') || lower.includes('lockscreen') || lower.includes('screen')) {
    prompt = 'What image or pattern is set as the device lockscreen or wallpaper?';
    hint = 'Describe the subject, scene, or colors on the screen.';
  } else if (lower.includes('sticker')) {
    prompt = 'Describe the exact design, subject, or placement of any stickers on the item.';
    hint = 'Mention what the stickers depict or where they are placed.';
  } else if (lower.includes('engraved') || lower.includes('initials') || lower.includes('monogram')) {
    prompt = 'Are there any engraved initials, names, or custom markings on the item? If so, what do they say?';
    hint = 'Provide exact letters, initials, or short text.';
  } else if (lower.includes('card') || lower.includes('inside') || lower.includes('cash') || lower.includes('pocket') || lower.includes('metro')) {
    prompt = 'Name at least one specific card, receipt, or item tucked inside the compartments/pockets.';
    hint = 'E.g. transit card, library card, gym pass, or exact contents.';
  } else if (lower.includes('id') || lower.includes('digit') || lower.includes('serial') || lower.includes('number')) {
    prompt = 'What are the last 3–4 digits of the ID, badge, or serial number on the item?';
    hint = 'Digits only or partial identifier.';
  } else if (lower.includes('bookmark') || lower.includes('page') || lower.includes('note') || lower.includes('name')) {
    prompt = 'Is there a handwritten name, annotation, or bookmark inside? Describe what it says or looks like.';
    hint = 'Include chapter/page, color of bookmark, or written name.';
  } else if (lower.includes('case') || lower.includes('pouch') || lower.includes('lanyard') || lower.includes('charm')) {
    prompt = 'Describe the accessory, case, charm, or lanyard attached to or enclosing the item.';
    hint = 'Mention color, material, or symbol.';
  } else if (category === 'Electronics') {
    prompt = 'Describe a hidden detail on the device (such as inside-case note, port cover, or custom sticker).';
  }

  return {
    id: `q-${index + 1}`,
    question: prompt,
    hint,
    expectedSecret: secret,
    expectedKeywords: [...new Set([...keywords, ...nums])],
    weight: 1,
  };
}

const FALLBACK_CATEGORY_QUESTIONS = {
  Electronics: [
    {
      question: 'What protective case, sleeve, or attached sticker/charm differentiates your device?',
      hint: 'Include color, texture, or sticker theme.',
    },
    {
      question: 'Describe any scratch, wear mark, or lockscreen/case interior detail.',
      hint: 'Specific corner, engraving, or screen detail.',
    },
  ],
  'Identification Card': [
    {
      question: 'What are the last 4 digits or birth month/year printed on the ID?',
      hint: 'Numeric confirmation.',
    },
    {
      question: 'Was the ID inside a holder or attached to a lanyard? Describe its color or logo.',
      hint: 'Lanyard/sleeve description.',
    },
  ],
  Wallet: [
    {
      question: 'Name two specific cards or passes currently inside the wallet.',
      hint: 'E.g. student ID, transit card, bank name.',
    },
    {
      question: 'Is there any distinctive wear, zipper charm, or photo/receipt inside?',
      hint: 'Internal pocket detail.',
    },
  ],
  Book: [
    {
      question: 'What handwritten name, margin note, or bookmark can be found inside?',
      hint: 'First/last name or bookmark color/topic.',
    },
    {
      question: 'Which chapter or page range has visible highlights or sticky tabs?',
      hint: 'Approximate chapter or tab color.',
    },
  ],
  'Personal Accessory': [
    {
      question: 'Describe any custom sticker, dent, engraving, or attachment on the item.',
      hint: 'Location and appearance.',
    },
    {
      question: 'Where on the item is the most noticeable mark of personal use?',
      hint: 'Lid, base, temple arm, strap, etc.',
    },
  ],
  'Bag & Backpack': [
    {
      question: 'Name two items stored inside the main or front pocket.',
      hint: 'Contents inside the bag.',
    },
    {
      question: 'Describe any keychain, pin, luggage tag, or patch attached to the exterior.',
      hint: 'Color or emblem.',
    },
  ],
};

export function generateVerificationQuestions(lostItem, foundItem) {
  const questions = [];
  const secrets = [...(foundItem.secretDetails || [])];

  // Supplement from distinctive features if fewer than 2 explicit secrets
  for (const feat of foundItem.distinctiveFeatures || []) {
    if (secrets.length >= 3) break;
    if (!secrets.some((s) => s.toLowerCase() === feat.toLowerCase())) {
      secrets.push(feat);
    }
  }

  for (let i = 0; i < Math.min(3, secrets.length); i++) {
    questions.push(buildQuestionFromSecret(secrets[i], i, foundItem.category));
  }

  // Ensure at least 2–3 questions using category-specific fallbacks anchored on foundItem's brand/description
  const fallbacks =
    FALLBACK_CATEGORY_QUESTIONS[foundItem.category] ||
    FALLBACK_CATEGORY_QUESTIONS['Personal Accessory'];

  let fbIdx = 0;
  while (questions.length < 2 && fbIdx < fallbacks.length) {
    const fb = fallbacks[fbIdx++];
    const fallbackExpected = [
      ...(foundItem.brand ? [foundItem.brand.toLowerCase()] : []),
      ...extractKeywords(`${foundItem.description} ${(foundItem.primaryColors || []).join(' ')}`),
    ];
    questions.push({
      id: `q-${questions.length + 1}`,
      question: fb.question,
      hint: fb.hint,
      expectedSecret: `${foundItem.brand} ${foundItem.description}`.trim(),
      expectedKeywords: [...new Set(fallbackExpected)],
      weight: 0.8,
    });
  }

  // Add a contextual confirmation question about approximate location/time
  if (questions.length < 3) {
    questions.push({
      id: `q-${questions.length + 1}`,
      question: `Around which area or landmark in ${foundItem.venueType.replace('_', ' ')} did you last have this item?`,
      hint: 'Name the room, hall, gate, or nearby zone.',
      expectedSecret: `${foundItem.locationName} ${foundItem.locationZone} ${lostItem.locationName}`,
      expectedKeywords: extractKeywords(`${foundItem.locationName} ${foundItem.locationZone} ${lostItem.locationName}`),
      weight: 0.7,
    });
  }

  return questions.map((q) => ({
    id: q.id,
    question: q.question,
    hint: q.hint,
    expectedSecret: q.expectedSecret,
    expectedKeywords: q.expectedKeywords,
    weight: q.weight,
  }));
}

function scoreSingleAnswer(question, userAnswer = '') {
  const answer = String(userAnswer || '').trim();
  if (!answer) {
    return { questionId: question.id, score: 0, matchedKeywords: [], feedback: 'No answer provided.' };
  }

  const lowerAns = answer.toLowerCase();
  const ansTokens = extractKeywords(answer);
  const ansNums = answer.match(/\d{2,6}/g) || [];
  const allAnsTokens = new Set([...ansTokens, ...ansNums]);

  const expected = question.expectedKeywords || [];
  if (!expected.length) {
    return {
      questionId: question.id,
      score: answer.length >= 6 ? 70 : 30,
      matchedKeywords: [],
      feedback: 'Evaluated on specificity.',
    };
  }

  const matched = [];
  for (const kw of expected) {
    if (allAnsTokens.has(kw) || lowerAns.includes(kw)) {
      matched.push(kw);
    }
  }

  // Exact numeric match bonus (e.g., last 4 digits of ID/serial)
  const expectedNums = expected.filter((k) => /^\d+$/.test(k));
  const numBonus =
    expectedNums.length > 0 && expectedNums.some((n) => lowerAns.includes(n)) ? 0.35 : 0;

  const recall = matched.length / Math.min(expected.length, 4);
  const raw = Math.min(1, recall * 0.9 + numBonus);
  const score = Math.round(raw * 100);

  return {
    questionId: question.id,
    score,
    matchedKeywords: matched,
    feedback:
      score >= 65
        ? `Strong match (${matched.slice(0, 3).join(', ')})`
        : score >= 35
        ? `Partial match (${matched.slice(0, 2).join(', ') || 'weak overlap'})`
        : 'Answer did not match recorded hidden attributes.',
  };
}

async function callGeminiVerifierIfConfigured(geminiApiKey, questions, answers) {
  if (!geminiApiKey) return null;
  try {
    const qaPairs = questions.map((q, idx) => ({
      id: q.id,
      question: q.question,
      hiddenGroundTruth: q.expectedSecret,
      claimantAnswer: answers[idx]?.answer || '',
    }));

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `You are an Ownership Verification Agent. Grade the claimant's answers fairly against the hidden ground truth (accept synonyms & paraphrases, reject vague guesses or contradictions).
Return ONLY valid JSON:
{
  "overallScore": number (0-100),
  "verdict": "VERIFIED" | "NEEDS_REVIEW" | "FAILED",
  "summary": string,
  "perQuestion": [{ "questionId": string, "score": number, "feedback": string }]
}
Data: ${JSON.stringify(qaPairs)}`,
                },
              ],
            },
          ],
          generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
        }),
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

export async function evaluateVerificationAnswers(questions, answers, { geminiApiKey = '' } = {}) {
  const geminiEval = await callGeminiVerifierIfConfigured(geminiApiKey, questions, answers);
  if (geminiEval && typeof geminiEval.overallScore === 'number') {
    const score = Math.round(Math.min(100, Math.max(0, geminiEval.overallScore)));
    const verdict = score >= 65 ? 'VERIFIED' : score >= 40 ? 'NEEDS_REVIEW' : 'FAILED';
    return {
      score,
      verdict,
      provider: 'gemini-2.5-flash',
      summary: geminiEval.summary || `Verification scored ${score}% (${verdict}).`,
      perQuestion: geminiEval.perQuestion || [],
    };
  }

  let weightedSum = 0;
  let totalWeight = 0;
  const perQuestion = [];

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const ansObj = answers.find((a) => a.questionId === q.id) || answers[i] || {};
    const res = scoreSingleAnswer(q, ansObj.answer || '');
    const w = q.weight || 1;
    weightedSum += res.score * w;
    totalWeight += w;
    perQuestion.push(res);
  }

  const score = totalWeight > 0 ? Math.round(weightedSum / totalWeight) : 0;
  const verdict = score >= 65 ? 'VERIFIED' : score >= 40 ? 'NEEDS_REVIEW' : 'FAILED';
  const summary =
    verdict === 'VERIFIED'
      ? `Ownership confirmed (${score}% alignment with hidden item attributes).`
      : verdict === 'NEEDS_REVIEW'
      ? `Partial alignment (${score}%). Escalated to Lost & Found staff for quick manual check.`
      : `Verification failed (${score}%). Responses did not match private item details.`;

  return {
    score,
    verdict,
    provider: 'local-semantic-verifier',
    summary,
    perQuestion,
  };
}
