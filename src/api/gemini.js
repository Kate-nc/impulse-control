import { DEFAULT_GEMINI_MODEL, TRIGGERS } from '../data/catalog.js';
import { formatHours, formatMoney } from '../utils/format.js';

export function parseAiJsonResponse(rawText) {
  const cleaned = rawText
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1) {
    throw new Error('No JSON object found in response');
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

export function extractGeminiErrorInfo(status, errText, model) {
  let apiMessage = '';
  let apiStatus = '';
  try {
    const parsed = JSON.parse(errText);
    apiMessage = parsed?.error?.message || '';
    apiStatus = parsed?.error?.status || '';
  } catch {
    apiMessage = (errText || '').slice(0, 300);
  }

  let hint = '';
  if (status === 404) {
    hint = `Model "${model}" was not found for this API key/endpoint. Click "Detect Available Models" in Settings to pick an active model.`;
  } else if (status === 429) {
    hint = 'Quota exceeded or limit: 0 for this model/region. Try another model (e.g. a Flash-Lite variant) or verify billing/free-tier quota in Google AI Studio.';
  } else if (status === 403) {
    hint = 'Permission denied. Check API key restrictions (HTTP referrers) or ensure the Generative Language API is enabled for your key.';
  } else if (status === 400) {
    hint = 'Bad request or invalid API key. Re-copy your key from aistudio.google.com/apikey and check there are no extra spaces.';
  }

  return {
    status,
    apiStatus,
    model,
    message: apiMessage || `HTTP ${status}`,
    hint
  };
}

export function extractGeminiResponseText(data) {
  if (data?.promptFeedback?.blockReason) {
    const err = new Error(`Response blocked by Gemini safety filter (${data.promptFeedback.blockReason}).`);
    err.status = 'BLOCKED';
    throw err;
  }
  const candidate = data?.candidates?.[0];
  const parts = candidate?.content?.parts || [];
  // Filter out thinking parts (part.thought === true) so we only read the final answer
  const text = parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim();
  if (!text) {
    const finishReason = candidate?.finishReason ? ` (finishReason: ${candidate.finishReason})` : '';
    throw new Error(`Gemini returned an empty response${finishReason}.`);
  }
  return text;
}

export async function callGeminiGenerateContent({
  apiKey,
  model,
  prompt,
  temperature = 0.85,
  expectJson = true,
  signal,
  timeoutMs = 25000
}) {
  const cleanModel = (model || DEFAULT_GEMINI_MODEL).trim().replace(/^models\//, '');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent`;
  const generationConfig = { temperature };
  if (expectJson) {
    generationConfig.responseMimeType = 'application/json';
  }
  if (/^gemini-4/i.test(cleanModel)) {
    generationConfig.thinkingConfig = { thinkingLevel: 'low' };
  }

  const timeoutController = new AbortController();
  let timedOut = false;
  const timerId = setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, timeoutMs);

  const onExternalAbort = () => timeoutController.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timerId);
      const abortErr = new Error('Request cancelled.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig
      }),
      signal: timeoutController.signal
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('Gemini HTTP error:', res.status, errText);
      const info = extractGeminiErrorInfo(res.status, errText, cleanModel);
      const err = new Error(info.message);
      err.status = info.status;
      err.apiStatus = info.apiStatus;
      err.hint = info.hint;
      err.model = cleanModel;
      throw err;
    }

    const data = await res.json();
    return { data, model: cleanModel };
  } catch (err) {
    if (timedOut) {
      const timeoutErr = new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`);
      timeoutErr.status = 'TIMEOUT';
      timeoutErr.model = cleanModel;
      timeoutErr.hint = 'Check your internet connection or try a faster model like gemini-3.5-flash-lite.';
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timerId);
    if (signal) signal.removeEventListener('abort', onExternalAbort);
  }
}

export async function fetchAvailableGeminiModels(apiKey) {
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      method: 'GET',
      headers: {
        'x-goog-api-key': apiKey
      },
      signal: controller.signal
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('Gemini ListModels HTTP error:', res.status, errText);
      const info = extractGeminiErrorInfo(res.status, errText, 'models.list');
      const err = new Error(info.message);
      err.status = info.status;
      err.apiStatus = info.apiStatus;
      err.hint = info.hint;
      throw err;
    }

    const data = await res.json();
    const models = Array.isArray(data?.models) ? data.models : [];
    return models
      .filter(
        (m) =>
          typeof m.name === 'string' &&
          m.name.startsWith('models/gemini-') &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
      )
      .map((m) => {
        const id = m.name.replace(/^models\//, '');
        return {
          id,
          label: m.displayName ? `${m.displayName} (${id})` : id
        };
      });
  } finally {
    clearTimeout(timerId);
  }
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'new', 'old', 'mini', 'pro', 'max', 'plus', 'set',
  'pair', 'kit', 'pack', 'box', 'extra', 'small', 'large', 'big', 'cute', 'nice',
  'best', 'good', 'great', 'luxury', 'fancy', 'basic', 'everyday', 'daily', 'my',
  'replacement', 'portable', 'electric', 'wireless', 'smart', 'ceramic', 'glass',
  'metal', 'wooden', 'stainless', 'steel', 'plastic', 'cotton', 'leather', 'wool',
  'waterproof', 'ergonomic', 'vertical', 'compact', 'travel', 'home', 'desk', 'kitchen'
]);

const FUNCTIONAL_CLUSTERS = [
  {
    id: 'coffee_brewer',
    terms: ['coffee', 'espresso', 'french press', 'moka', 'pour-over', 'pourover', 'dripper', 'kettle', 'aeropress', 'chemex'],
    hint: 'Already covers making hot coffee or tea without adding another counter appliance.'
  },
  {
    id: 'milk_frother',
    terms: ['frother', 'milk steamer'],
    hint: 'Already handles frothed milk at home.'
  },
  {
    id: 'drinkware',
    terms: ['mug', 'tumbler', 'water bottle', 'flask', 'thermos'],
    hint: 'Already serves the same daily drinkware job.'
  },
  {
    id: 'cookware',
    terms: ['skillet', 'pan', 'pot', 'wok', 'dutch oven', 'air fryer', 'baking sheet', 'casserole'],
    hint: 'Can already handle this cooking method using cookware you own.'
  },
  {
    id: 'kitchen_blend',
    terms: ['blender', 'food processor', 'chopper', 'mixer', 'nutribullet'],
    hint: 'Already covers blending or food prep without another single-use gadget.'
  },
  {
    id: 'footwear',
    terms: ['shoe', 'sneaker', 'trainer', 'boot', 'loafer', 'sandal', 'heel', 'slipper'],
    hint: 'Give your existing pair a clean or wear-test before adding another pair.'
  },
  {
    id: 'outerwear',
    terms: ['jacket', 'coat', 'hoodie', 'cardigan', 'blazer', 'parka', 'trench', 'puffer'],
    hint: 'Already covers layering and warmth for the same outfits.'
  },
  {
    id: 'bags',
    terms: ['bag', 'tote', 'backpack', 'pouch', 'purse', 'crossbody', 'duffel', 'satchel'],
    hint: 'Already carries your essentials—repack this before buying another bag.'
  },
  {
    id: 'chargers',
    terms: ['charger', 'charging cable', 'power adapter', 'wall plug', 'usb-c cable'],
    hint: 'Check if this already delivers enough wattage before buying another charger.'
  },
  {
    id: 'power_bank',
    terms: ['power bank', 'battery pack'],
    hint: 'Already provides portable backup power on the go.'
  },
  {
    id: 'audio',
    terms: ['headphone', 'earbud', 'airpod', 'earphone', 'headset', 'speaker'],
    hint: 'Already covers listening without duplicating audio gear.'
  },
  {
    id: 'skincare',
    terms: ['cleanser', 'moisturizer', 'moisturiser', 'serum', 'sunscreen', 'spf', 'toner', 'balm', 'cream', 'lotion'],
    hint: 'Finish what is already open on your shelf before adding another product.'
  },
  {
    id: 'fitness_strength',
    terms: ['dumbbell', 'kettlebell', 'weight', 'resistance band'],
    hint: 'Already supports strength workouts without needing new gear.'
  },
  {
    id: 'fitness_mat',
    terms: ['yoga mat', 'exercise mat', 'foam roller'],
    hint: 'Already covers floor workouts and recovery.'
  },
  {
    id: 'reading',
    terms: ['book', 'kindle', 'e-reader', 'ereader', 'audiobook'],
    hint: 'Dip into what you already have queued up before buying something new.'
  },
  {
    id: 'desk_input',
    terms: ['mouse', 'trackpad', 'keyboard'],
    hint: 'Already handles your desk input—test posture or settings before upgrading.'
  },
  {
    id: 'lighting',
    terms: ['lamp', 'candle', 'lantern', 'fairy light'],
    hint: 'Already sets the lighting and ambiance—try moving it to refresh the space.'
  },
  {
    id: 'soft_decor',
    terms: ['blanket', 'throw', 'cushion', 'pillow', 'rug'],
    hint: 'Already adds cozy texture—restyle or swap rooms for a free refresh.'
  },
  {
    id: 'stationery',
    terms: ['notebook', 'journal', 'planner', 'pen', 'sketchbook'],
    hint: 'Finish the pages and pens you already have before starting another one.'
  }
];

const CATEGORY_INVENTORY_PROMPTS = {
  'Kitchen & Home': 'Do you already own a basic pot, pan, mug, or kitchen tool that could cover this?',
  'Wardrobe & Shoes': 'Do you already have similar shoes, outerwear, or basics in your closet you haven’t logged?',
  'Beauty & Skincare': 'Do you already have an open cleanser, serum, or moisturizer on your shelf you haven’t logged?',
  'Tech & Desk': 'Do you already own a spare mouse, cable, charger, or stand you haven’t logged?',
  'Books & Media': 'Do you already have unread books, a library card, or a streaming queue you haven’t logged?',
  'Hobbies & Fitness': 'Do you already have basic workout or hobby gear sitting at home you haven’t logged?',
  'Home Decor': 'Do you already own candles, lamps, vases, or throws in another room you haven’t logged?',
  'Everyday Carry': 'Do you already have a bag, pouch, notebook, or bottle you haven’t logged?',
  Other: 'Do you already own a basic version of this around the house that you haven’t logged yet?'
};

const BROKEN_REPLACEMENT_PATTERN =
  /\b(broke|broken|died|dead|frayed|stopped working|ripped|torn|leaking|cracked|ran out|out of|empty|replacement)\b/i;

const URGENT_NEED_PATTERN =
  /\b(broke|broken|died|dead|frayed|stopped working|ripped|torn|leaking|cracked|urgent|essential|tomorrow|need for work|emergency|ran out|out of|empty|replacement)\b/i;

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sanitizePromptText(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeToken(word) {
  let clean = word.toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (clean.length > 4 && clean.endsWith('ies')) {
    clean = `${clean.slice(0, -3)}y`;
  } else if (clean.length > 3 && clean.endsWith('s') && !clean.endsWith('ss')) {
    clean = clean.slice(0, -1);
  }
  return clean;
}

function extractTokens(text) {
  const rawParts = (text || '').toLowerCase().split(/[^a-z0-9-]+/);
  const result = [];
  for (const part of rawParts) {
    if (!part) continue;
    const whole = normalizeToken(part);
    if (whole.length >= 3 && !STOP_WORDS.has(whole)) {
      result.push(whole);
    }
    if (part.includes('-')) {
      for (const sub of part.split('-')) {
        const subNorm = normalizeToken(sub);
        if (subNorm.length >= 3 && !STOP_WORDS.has(subNorm)) {
          result.push(subNorm);
        }
      }
    }
  }
  return [...new Set(result)];
}

function getMatchingClusters(text) {
  const lower = (text || '').toLowerCase();
  const tokens = new Set(extractTokens(lower));
  return FUNCTIONAL_CLUSTERS.filter((cluster) =>
    cluster.terms.some((term) => {
      if (term.includes(' ')) {
        return new RegExp(`\\b${escapeRegex(term)}\\b`, 'i').test(lower);
      }
      const norm = normalizeToken(term);
      return tokens.has(norm);
    })
  );
}

export function findOwnedInventoryMatches(itemName, category, inventory = []) {
  if (!itemName || !Array.isArray(inventory) || inventory.length === 0) return [];

  const itemTokens = new Set(extractTokens(itemName));
  const itemClusters = getMatchingClusters(itemName);
  const itemClusterIds = new Set(itemClusters.map((c) => c.id));

  const scored = [];
  for (const owned of inventory) {
    if (!owned?.name) continue;
    const ownedTokens = extractTokens(owned.name);
    const sharedTokens = ownedTokens.filter((t) => itemTokens.has(t));
    const ownedClusters = getMatchingClusters(owned.name);
    const sharedCluster = ownedClusters.find((c) => itemClusterIds.has(c.id));

    if (sharedTokens.length === 0 && !sharedCluster) continue;

    const score =
      sharedTokens.length * 4 +
      (sharedCluster ? 3 : 0) +
      (owned.category === category ? 1 : 0);

    const howToUse = sharedCluster
      ? sharedCluster.hint
      : `Directly overlaps with "${itemName}"—see if your existing ${owned.name} already covers 80%+ of this job.`;

    scored.push({
      item: owned.name,
      howToUse,
      score
    });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ item, howToUse }) => ({ item, howToUse }));
}

export function buildRealityCheckPrompt({
  snapshot,
  hourlyWage,
  bluntness,
  inventory = [],
  coolingList = [],
  goalName = '',
  goalTarget = 0,
  monthlyBudget = 0,
  insights = {}
}) {
  const triggerObj = TRIGGERS.find((t) => t.id === snapshot.trigger);
  const toneInstruction =
    {
      gentle: 'Warm, calm, supportive, and gently logical.',
      playful: 'Playful, witty, slightly blunt best friend who lovingly roasts impulse shopping.',
      savage: 'Hilariously blunt, sharp de-influencer who exposes marketing hype with zero sugarcoating.'
    }[bluntness] || 'Playful, witty, slightly blunt best friend who lovingly roasts impulse shopping.';

  const sameCategoryOwned = inventory.filter((i) => i.category === snapshot.category);
  const otherCategoryOwned = inventory.filter((i) => i.category !== snapshot.category);

  const sameOwnedCapped = sameCategoryOwned.slice(0, 40);
  const sameCategoryOwnedText =
    sameOwnedCapped.length > 0
      ? sameOwnedCapped.map((i) => `- ${sanitizePromptText(i.name)}`).join('\n') +
        (sameCategoryOwned.length > 40 ? `\n- (+${sameCategoryOwned.length - 40} more items)` : '')
      : 'None listed in this category.';

  const otherOwnedCapped = otherCategoryOwned.slice(0, 40);
  const otherCategoryOwnedText =
    otherOwnedCapped.length > 0
      ? otherOwnedCapped.map((i) => `- ${sanitizePromptText(i.name)} (${i.category})`).join('\n') +
        (otherCategoryOwned.length > 40 ? `\n- (+${otherCategoryOwned.length - 40} more items)` : '')
      : 'None listed.';

  const safeItemName = sanitizePromptText(snapshot.name);
  const safeNote = sanitizePromptText(snapshot.note);
  const usesLine =
    snapshot.estimatedUses > 0
      ? `- Estimated uses/year: ${snapshot.estimatedUses} (${formatMoney(snapshot.price / snapshot.estimatedUses, snapshot.currency)} per use)`
      : '';

  const itemLines = [
    `- Item: "${safeItemName}"`,
    `- Price: ${formatMoney(snapshot.price, snapshot.currency)} (${formatHours(snapshot.hoursWorked)} of work at ${snapshot.currency}${hourlyWage}/hr)`,
    `- Category: ${snapshot.category}`,
    `- Trigger: ${triggerObj ? triggerObj.label : snapshot.trigger}`,
    `- User's excuse/note: ${safeNote ? `"${safeNote}"` : 'None provided'}`,
    usesLine
  ]
    .filter(Boolean)
    .join('\n');

  const thisMonthSpent = insights.thisMonthSpent || 0;
  const budgetRemaining = monthlyBudget > 0 ? monthlyBudget - thisMonthSpent - snapshot.price : null;
  const budgetLine =
    monthlyBudget > 0
      ? `- Monthly fun-money budget: ${formatMoney(monthlyBudget, snapshot.currency)}/mo (${formatMoney(thisMonthSpent, snapshot.currency)} spent; this purchase ${
          budgetRemaining < 0
            ? `pushes them OVER BUDGET by ${formatMoney(Math.abs(budgetRemaining), snapshot.currency)}`
            : `leaves ${formatMoney(budgetRemaining, snapshot.currency)}`
        })`
      : '';

  const goalLine =
    goalName && goalTarget > 0
      ? `- Savings goal: "${goalName}" (${formatMoney(goalTarget, snapshot.currency)} target; this equals ${((snapshot.price / goalTarget) * 100).toFixed(1)}% of goal)`
      : '';

  const streakLine =
    (insights.skipStreak || 0) >= 2
      ? `- Current skip streak: ${insights.skipStreak} impulses resisted in a row`
      : '';

  const triggerStatLine = insights.triggerStats
    ? `- History with this trigger (${insights.triggerStats.label}): ${insights.triggerStats.count} logged, ${insights.triggerStats.boughtCount} bought, ${insights.triggerStats.regretCount} regretted`
    : '';

  const topTriggerLine =
    insights.topTrigger && insights.topTrigger.id !== snapshot.trigger
      ? `- User's #1 historical trigger overall: ${insights.topTrigger.label} (${insights.topTrigger.boughtCount} bought, ${insights.topTrigger.regretCount} regretted)`
      : '';

  const regretLine =
    Array.isArray(insights.categoryRegrets) && insights.categoryRegrets.length > 0
      ? `- Past purchases in ${snapshot.category} the user REGRETTED: ${insights.categoryRegrets.join(', ')}`
      : '';

  const worthItLine =
    Array.isArray(insights.categoryWorthIts) && insights.categoryWorthIts.length > 0
      ? `- Past purchases in ${snapshot.category} rated WORTH IT: ${insights.categoryWorthIts.join(', ')}`
      : '';

  const personalContextLines = [
    budgetLine,
    goalLine,
    streakLine,
    triggerStatLine,
    topTriggerLine,
    regretLine,
    worthItLine
  ]
    .filter(Boolean)
    .join('\n');

  const safeCooling = Array.isArray(coolingList) ? coolingList : [];
  const sameCategoryCooling = safeCooling.filter((c) => c.category === snapshot.category);
  const totalCoolingSpend = safeCooling.reduce((sum, c) => sum + (Number(c.price) || 0), 0);
  const coolingLines = [];
  if (sameCategoryCooling.length > 0) {
    coolingLines.push(
      `- Same-category items already in Cooling-Off: ${sameCategoryCooling
        .slice(0, 4)
        .map((c) => `${c.name} (${formatMoney(c.price, snapshot.currency)})`)
        .join(', ')}`
    );
  }
  if (safeCooling.length > 0) {
    coolingLines.push(
      `- Total active Cooling-Off list: ${safeCooling.length} item${safeCooling.length === 1 ? '' : 's'} totaling ${formatMoney(totalCoolingSpend, snapshot.currency)}`
    );
  }
  const coolingOffContextLines = coolingLines.join('\n');

  const combinedContext =
    [personalContextLines, coolingOffContextLines].filter(Boolean).join('\n') || 'No personal history logged yet.';

  return `You are "Hold On.", an honest, concise impulse-buying coach.
Your job is to protect the user's time, money, and goals while staying credible enough that they trust your verdict. Most users open this app because they already suspect an urge is impulsive—so default to a pause unless there is a genuine urgent need.

Voice & Tone: ${toneInstruction}
(Tone controls voice and humor, NOT honesty. On a "reasonable" verdict, stay grounded and witty rather than inventing fake reasons to say no.)

=== ITEM UNDER REVIEW ===
${itemLines}

=== PERSONAL & SPENDING CONTEXT ===
${combinedContext}

=== WHAT THE USER ALREADY OWNS ===
Same category (${snapshot.category}):
${sameCategoryOwnedText}

Other categories (only use if a genuine cross-category substitute or combo exists):
${otherCategoryOwnedText}

=== DECISION RUBRIC ===
Pick one verdictTier:
1. "skip" (Strong Skip): Emotional/urgency trigger (boredom, stress, FOMO, aesthetic) OR weak excuse, PLUS at least one red flag (overlapping owned item, over monthly budget, high cost-per-use, big dent in savings goal, past category regret, or similar items already in Cooling-Off). Set recommendedPauseHours to 72 or 168.
2. "pause" (Pause & Test First — Default): Borderline wants, non-urgent "real problem" buys, upgrade-itis, FOMO on something plausible, or pricey items that can wait. Set recommendedPauseHours to: 24 (<1.5h work / quick sleep-on-it), 72 (standard / prove-it test / let sale expire), or 168 (>5h work / over budget / high-regret pattern).
3. "reasonable" (Urgent / Essential Need): Strictly for genuine urgent or daily-essential needs that cannot reasonably wait (e.g., broken work/health/home staple), with NO direct duplicate in owned inventory (unless replacing a broken or depleted item) and sensible cost. Never hype the buy—guard against upsells and overpaying. Set recommendedPauseHours to 0.

=== WRITING & INVENTORY RULES ===
1. Keep every field crisp and non-repetitive—do NOT repeat the same fact across fields.
2. Work hours are already shown in the UI header. ONLY mention work hours in "realityCheck" when the time cost is a genuinely sharp deterrent; omit it for justified or modest purchases.
3. In "realityCheck" (2-3 short sentences, max 45 words):
   - Pick the 1-2 sharpest leverage points (never recite stats like a checklist).
   - If the user wrote an excuse/note, directly stress-test its hidden assumption here.
   - If the Cooling-Off list shows similar items or high parked spend, call out the pattern.
4. Inventory honesty ("ownedMatches" vs. "inventoryPrompt"):
   - Check ONLY items listed under "WHAT THE USER ALREADY OWNS" for direct duplicates, upgrade-itis, or 1-2 items that combine/repurpose to cover ~80% of this job.
   - If 1+ items genuinely fit: put them in "ownedMatches" (max 3) and set "inventoryPrompt" to "".
   - If NOTHING listed genuinely fits: return "ownedMatches": [] (NEVER force an absurd match) and set "inventoryPrompt" to 1 short question naming 2-3 specific similar items they might own unlogged (e.g., "Do you already have a regular mouse, wrist rest, or laptop stand you haven't logged?").
5. "freeAlternatives": 1-2 short non-owned alternatives (borrow, library, repair, secondhand, employer perk, etc.) that do NOT repeat "ownedMatches".
6. "triggerAction" (1 concrete sentence, max 20 words) tailored to the trigger:
   - Boredom / Stress / Aesthetic -> Immediate ${snapshot.currency}0 state-shift or non-shopping redirect today.
   - Sale / FOMO -> Urgency defuser (e.g., let the sale pass; test if you'd pay full price next week).
   - Solving a real problem -> Concrete prove-it mini-test over the pause period (or checkout guardrail if "reasonable").
7. "thirtyDayForecast" (1 short sentence, max 22 words): Realistic day-30 aftermath (clutter, habit fade, goal tradeoff, or honest utility if "reasonable").

Respond ONLY with valid raw JSON (no markdown fences) matching this exact schema:
{
  "verdictTier": "skip",
  "recommendedPauseHours": 72,
  "headline": "Max 10 words, punchy bottom line",
  "realityCheck": "2-3 short sentences, max 45 words",
  "ownedMatches": [{ "item": "Exact owned item name", "howToUse": "1 short sentence" }],
  "inventoryPrompt": "1 short question if ownedMatches is empty, else empty string",
  "freeAlternatives": ["Short alternative 1"],
  "triggerAction": "1 concrete sentence, max 20 words",
  "thirtyDayForecast": "1 short sentence, max 22 words"
}`;
}

export function normalizeAiVerdict(parsed, snapshot = {}, inventory = null) {
  const validTiers = new Set(['skip', 'pause', 'reasonable']);
  const verdictTier = validTiers.has(parsed?.verdictTier) ? parsed.verdictTier : 'pause';

  const allowedPauseHours = new Set([0, 24, 72, 168]);
  const rawPause = parsed?.recommendedPauseHours;
  const hasExplicitPause =
    rawPause !== null && rawPause !== undefined && rawPause !== '' && Number.isFinite(Number(rawPause));
  let recommendedPauseHours = hasExplicitPause ? Number(rawPause) : NaN;
  if (!allowedPauseHours.has(recommendedPauseHours)) {
    if (verdictTier === 'reasonable') {
      recommendedPauseHours = 0;
    } else if ((snapshot.hoursWorked || 0) > 5) {
      recommendedPauseHours = 168;
    } else if (verdictTier === 'pause' && (snapshot.hoursWorked || 0) < 1.5 && snapshot.trigger === 'problem') {
      recommendedPauseHours = 24;
    } else {
      recommendedPauseHours = 72;
    }
  }
  if (verdictTier !== 'reasonable' && recommendedPauseHours === 0) {
    recommendedPauseHours = (snapshot.hoursWorked || 0) > 5 ? 168 : 72;
  }

  const ownedNamesLower = Array.isArray(inventory)
    ? inventory
        .map((i) => (typeof i?.name === 'string' ? i.name.trim().toLowerCase() : ''))
        .filter((n) => n.length >= 2)
    : null;

  const isVerifiedOwnedItem = (candidate) => {
    if (ownedNamesLower === null) return true;
    if (ownedNamesLower.length === 0) return false;
    const lower = candidate.toLowerCase();
    return ownedNamesLower.some(
      (owned) => lower === owned || lower.includes(owned) || (lower.length >= 3 && owned.includes(lower))
    );
  };

  const ownedMatches = Array.isArray(parsed?.ownedMatches)
    ? parsed.ownedMatches
        .map((m) => {
          if (typeof m === 'string') {
            const cleaned = m.trim();
            return cleaned ? { item: cleaned, howToUse: '' } : null;
          }
          const item = typeof m?.item === 'string' ? m.item.trim() : '';
          const howToUse = typeof m?.howToUse === 'string' ? m.howToUse.trim() : '';
          return item ? { item, howToUse } : null;
        })
        .filter((m) => m && isVerifiedOwnedItem(m.item))
        .slice(0, 3)
    : [];

  const rawAlternatives = Array.isArray(parsed?.freeAlternatives)
    ? parsed.freeAlternatives
    : Array.isArray(parsed?.substitutes)
      ? parsed.substitutes
      : [];
  const freeAlternatives = rawAlternatives
    .map((s) => (typeof s === 'string' ? s.trim() : ''))
    .filter(Boolean)
    .slice(0, 3);

  const rawInventoryPrompt =
    typeof parsed?.inventoryPrompt === 'string' ? parsed.inventoryPrompt.trim() : '';
  const inventoryPrompt =
    ownedMatches.length === 0
      ? rawInventoryPrompt ||
        CATEGORY_INVENTORY_PROMPTS[snapshot.category] ||
        CATEGORY_INVENTORY_PROMPTS.Other
      : '';

  const headline =
    (typeof parsed?.headline === 'string' && parsed.headline.trim()) ||
    (verdictTier === 'reasonable'
      ? 'Looks like a fair buy—just skip the extras.'
      : verdictTier === 'skip'
        ? 'Skip this one and keep your cash.'
        : 'Park it for a pause before deciding.');

  const realityCheck = typeof parsed?.realityCheck === 'string' ? parsed.realityCheck.trim() : '';
  const triggerAction =
    (typeof parsed?.triggerAction === 'string' && parsed.triggerAction.trim()) ||
    (typeof parsed?.diyWorkaround === 'string' && parsed.diyWorkaround.trim()) ||
    '';
  const thirtyDayForecast = typeof parsed?.thirtyDayForecast === 'string' ? parsed.thirtyDayForecast.trim() : '';

  return {
    verdictTier,
    recommendedPauseHours,
    headline,
    realityCheck,
    ownedMatches,
    inventoryPrompt,
    freeAlternatives,
    triggerAction,
    thirtyDayForecast
  };
}

export function generateFallbackVerdict({
  item,
  price,
  category,
  trigger,
  note = '',
  hoursWorked,
  currency,
  bluntness,
  inventory = [],
  coolingList = [],
  goalName = '',
  goalTarget = 0,
  estimatedUses = 0,
  monthlyBudget = 0,
  thisMonthSpent = 0,
  skipStreak = 0,
  categoryRegrets = []
}) {
  const rawOwnedMatches = findOwnedInventoryMatches(item, category, inventory);
  const hasOwnedOverlap = rawOwnedMatches.length > 0;
  const combinedItemNote = `${item} ${note}`;
  const isReplacingBroken = trigger === 'problem' && BROKEN_REPLACEMENT_PATTERN.test(combinedItemNote);
  const hasUrgentCue = trigger === 'problem' && URGENT_NEED_PATTERN.test(combinedItemNote);
  const ownedMatches = isReplacingBroken
    ? rawOwnedMatches.map((m) => ({
        item: m.item,
        howToUse: 'Confirm whether your existing one can be safely repaired or covered under warranty before replacing.'
      }))
    : rawOwnedMatches;

  const budgetRemaining = monthlyBudget > 0 ? monthlyBudget - thisMonthSpent - price : null;
  const isOverBudget = monthlyBudget > 0 && budgetRemaining < 0;
  const goalPct = goalName && goalTarget > 0 ? (price / goalTarget) * 100 : 0;
  const costPerUse = estimatedUses > 0 ? price / estimatedUses : 0;
  const safeCooling = Array.isArray(coolingList) ? coolingList : [];
  const sameCategoryCooling = safeCooling.filter((c) => c.category === category);
  const hasCategoryRegret = Array.isArray(categoryRegrets) && categoryRegrets.length > 0;
  const isEmotionalTrigger = trigger !== 'problem';

  const hasRedFlag =
    hasOwnedOverlap ||
    isOverBudget ||
    hasCategoryRegret ||
    sameCategoryCooling.length > 0 ||
    goalPct >= 10 ||
    costPerUse >= 10;

  let verdictTier = 'pause';
  let recommendedPauseHours = 72;

  if (
    trigger === 'problem' &&
    hasUrgentCue &&
    (!hasOwnedOverlap || isReplacingBroken) &&
    !isOverBudget &&
    hoursWorked <= 5
  ) {
    verdictTier = 'reasonable';
    recommendedPauseHours = 0;
  } else if ((isEmotionalTrigger && hasRedFlag) || (trigger === 'problem' && hasOwnedOverlap && !hasUrgentCue)) {
    verdictTier = 'skip';
    recommendedPauseHours = hoursWorked > 5 || isOverBudget ? 168 : 72;
  } else {
    verdictTier = 'pause';
    if (hoursWorked > 5 || isOverBudget || hasCategoryRegret) {
      recommendedPauseHours = 168;
    } else if (hoursWorked < 1.5 && trigger === 'problem' && sameCategoryCooling.length === 0) {
      recommendedPauseHours = 24;
    } else {
      recommendedPauseHours = 72;
    }
  }

  const headlinesByTier = {
    skip: {
      gentle: `Good moment to pass on "${item}" for now.`,
      playful: `Put the card down—"${item}" is a distraction.`,
      savage: `Skip "${item}" and stop funding billionaire yachts.`
    },
    pause: {
      gentle: `Not urgent—park "${item}" and check back later.`,
      playful: `Pause first—let "${item}" earn a spot in your cart.`,
      savage: `Park "${item}"—if it's real, it'll survive a cooldown.`
    },
    reasonable: {
      gentle: `Seems genuinely needed—just keep it simple.`,
      playful: `Fair buy—grab what you need and skip the extras.`,
      savage: `Annoyingly reasonable—just buy the basic version, nothing else.`
    }
  };

  const headline =
    (headlinesByTier[verdictTier] && headlinesByTier[verdictTier][bluntness]) ||
    headlinesByTier[verdictTier].playful;

  // Priority-ranked context signals: pick at most 2 sharp signals so the card stays concise
  const rankedSignals = [];
  if (isOverBudget) {
    rankedSignals.push(
      `This pushes you ${formatMoney(Math.abs(budgetRemaining), currency)} over your ${formatMoney(monthlyBudget, currency)} monthly fun budget.`
    );
  }
  if (sameCategoryCooling.length > 0) {
    const parkedNames = sameCategoryCooling
      .slice(0, 2)
      .map((c) => c.name)
      .join(' & ');
    rankedSignals.push(`You already have ${parkedNames} cooling off in ${category}.`);
  }
  if (hasCategoryRegret) {
    rankedSignals.push(`You already regretted buying ${categoryRegrets[0]} in ${category}.`);
  }
  if (goalPct >= 3) {
    rankedSignals.push(`That's ${goalPct.toFixed(1)}% of your "${goalName}" goal.`);
  }
  if (costPerUse > 0) {
    rankedSignals.push(`At ${estimatedUses} uses/yr, that's ${formatMoney(costPerUse, currency)} per use.`);
  }
  if (verdictTier !== 'reasonable' && skipStreak >= 2) {
    rankedSignals.push(`You're on a ${skipStreak}-impulse skip streak—protect it.`);
  }
  if (rankedSignals.length === 0 && monthlyBudget > 0 && budgetRemaining !== null) {
    rankedSignals.push(
      `It would leave ${formatMoney(budgetRemaining, currency)} in your ${formatMoney(monthlyBudget, currency)} monthly fun budget.`
    );
  }

  const topSignals = rankedSignals.slice(0, 2).join(' ');

  let baseReality = '';
  if (verdictTier === 'reasonable') {
    baseReality = `Replacing an urgent essential isn't impulse shopping—just confirm you're picking a practical version without paying a hype markup.`;
  } else if (hasOwnedOverlap) {
    baseReality = `You already own ${ownedMatches[0].item}, which covers most of what "${item}" promises to do.`;
  } else {
    const triggerLines = {
      boredom: `Boredom makes scrolling look like a shopping list—"${item}" is chasing a quick hit, not a real gap.`,
      stress: `A rough day makes spending feel like relief, but "${item}" won't fix what stressed you out.`,
      fomo: `A sale on "${item}" isn't saving money if you weren't planning to buy it yesterday.`,
      aesthetic: `You're picturing a fantasy version of your routine—"${item}" won't magically create the vibe by itself.`,
      problem: `Even for a real annoyance, wait to prove you can't solve it with a free tweak first.`
    };
    baseReality = triggerLines[trigger] || triggerLines.boredom;
    if (hoursWorked >= 3 && !topSignals) {
      baseReality += ` At ${formatHours(hoursWorked)} of work, it deserves a real cooldown.`;
    }
  }

  const realityCheck = [baseReality, topSignals].filter(Boolean).join(' ');

  const defaultFreeAlternatives = {
    'Kitchen & Home': ['Use a basic pot, pan, or bowl you already have for 7 days', 'Borrow one from a friend or neighbor first'],
    'Wardrobe & Shoes': ['Restyle two pieces already hanging in your closet', 'Clean or refresh your current go-to pair first'],
    'Beauty & Skincare': ['Finish the half-used bottles already on your shelf first', 'Stick to your core routine for 14 days'],
    'Tech & Desk': ['Check free built-in software or a quick posture/setup tweak', 'See if work or a spare cable at home covers it'],
    'Books & Media': ['Put a free hold on it at your local library or Libby app', 'Finish one book or series already in your backlog'],
    'Hobbies & Fitness': ['Test the habit for 3 sessions using free YouTube tutorials', 'Borrow gear before committing to owning it'],
    'Home Decor': ['Swap art, lamps, or plants between rooms for a free refresh', 'Clear and restyle one surface you already own'],
    'Everyday Carry': ['Empty, clean, and repack your current daily bag first', 'Use a spare pouch or notebook from around the house'],
    Other: ['Borrow one or check secondhand after a cooldown', 'Test a simple household workaround for a few days']
  };

  const freeAlternatives = (defaultFreeAlternatives[category] || defaultFreeAlternatives.Other).slice(0, 2);

  const inventoryPrompt = hasOwnedOverlap
    ? ''
    : CATEGORY_INVENTORY_PROMPTS[category] || CATEGORY_INVENTORY_PROMPTS.Other;

  let triggerAction = '';
  if (verdictTier === 'reasonable') {
    triggerAction = 'Buy only this essential item and close the tab before upsells sneak in.';
  } else {
    const actionsByTrigger = {
      boredom: 'Close the tab and take a 10-minute screen break—see if you even remember it later.',
      stress: `Step away from checkout and do one ${currency}0 decompress ritual first.`,
      fomo: 'Let this sale expire—if you would still pay full price next week, revisit it then.',
      aesthetic: `Clear and restyle one existing space or outfit tonight for a ${currency}0 refresh.`,
      problem: 'Track how many times this actually slows you down over the next 3 days before buying.'
    };
    triggerAction = actionsByTrigger[trigger] || actionsByTrigger.boredom;
  }

  const thirtyDayForecast =
    verdictTier === 'reasonable'
      ? `You'll use "${item}" regularly and forget the price—as long as you stick to just this.`
      : verdictTier === 'pause'
        ? `If you still miss "${item}" after cooling off, buy guilt-free; if not, you keep ${formatMoney(price, currency)}.`
        : `Likely sitting untouched in a drawer while you wish you still had that ${formatMoney(price, currency)}.`;

  return {
    verdictTier,
    recommendedPauseHours,
    headline,
    realityCheck,
    ownedMatches,
    inventoryPrompt,
    freeAlternatives,
    triggerAction,
    thirtyDayForecast,
    isOfflineFallback: true
  };
}
