import { CATEGORIES, TRIGGERS } from '../data/catalog.js';
import { formatHours, formatMoney } from '../utils/format.js';

export const CATEGORY_INVENTORY_PROMPTS = {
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

function sanitizePromptText(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseAiJsonResponse(rawText) {
  const cleaned = String(rawText || '')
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

function escapeRegex(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function singularizeWord(word) {
  let clean = String(word || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (clean.length > 4 && clean.endsWith('ies')) {
    clean = `${clean.slice(0, -3)}y`;
  } else if (clean.length > 3 && clean.endsWith('s') && !clean.endsWith('ss')) {
    clean = clean.slice(0, -1);
  }
  return clean;
}

function normalizePhraseWords(str) {
  return String(str || '')
    .toLowerCase()
    .split(/[^a-z0-9'-]+/)
    .map(singularizeWord)
    .filter(Boolean);
}

const CATEGORY_SET_LOWER = new Set(CATEGORIES.map((c) => c.toLowerCase()));

function stripCandidateDecorators(str) {
  let cleaned = String(str || '').trim();
  const catMatch = cleaned.match(/^(.+?)\s*\(([^()]+)\)$/);
  if (catMatch && CATEGORY_SET_LOWER.has(catMatch[2].trim().toLowerCase())) {
    cleaned = catMatch[1].trim();
  }
  cleaned = cleaned.replace(/^(?:my|your|the|existing|current)\s+/i, '').trim();
  return cleaned;
}

function buildOwnedItemLookup(inventory) {
  if (!Array.isArray(inventory)) return null;
  return inventory
    .map((i) => {
      const name = typeof i?.name === 'string' ? i.name.trim() : '';
      const words = normalizePhraseWords(name);
      return {
        name,
        lower: name.toLowerCase(),
        words,
        phrase: words.join(' ')
      };
    })
    .filter((entry) => entry.lower.length >= 2);
}

function resolveOwnedItemName(candidate, inventoryEntries) {
  const raw = typeof candidate === 'string' ? candidate.trim() : '';
  if (!raw) return null;
  if (inventoryEntries === null) return raw;
  if (inventoryEntries.length === 0) return null;

  const cleaned = stripCandidateDecorators(raw) || raw;
  const lower = cleaned.toLowerCase();
  const candWords = normalizePhraseWords(cleaned);
  const candPhrase = candWords.join(' ');

  // 1. Exact case-insensitive or singularized phrase match
  const exact = inventoryEntries.find(
    (entry) => entry.lower === lower || (candPhrase.length >= 2 && entry.phrase === candPhrase)
  );
  if (exact) return exact.name;

  // 2. Whole-word / phrase match (handles plurals like "Pen" -> "Notebook & pens" while blocking "Pot" -> "Instant Pot")
  const candRegex = candPhrase.length >= 3 ? new RegExp(`\\b${escapeRegex(candPhrase)}\\b`, 'i') : null;
  let bestMatch = null;
  let bestScore = Infinity;

  for (const entry of inventoryEntries) {
    const forwardMatch = Boolean(candRegex && candRegex.test(entry.phrase));
    const entryRegex = entry.phrase.length >= 3 ? new RegExp(`\\b${escapeRegex(entry.phrase)}\\b`, 'i') : null;
    const reverseMatch = Boolean(
      entryRegex &&
      entry.words.length > candWords.length / 2 &&
      entryRegex.test(candPhrase)
    );

    if (forwardMatch || reverseMatch) {
      const diff = Math.abs(entry.phrase.length - candPhrase.length);
      if (diff < bestScore) {
        bestScore = diff;
        bestMatch = entry.name;
      }
    }
  }

  return bestMatch;
}

function formatOutcomeDetail(detail, currency) {
  if (typeof detail === 'string') return sanitizePromptText(detail);
  if (!detail || typeof detail !== 'object') return '';
  const bits = [];
  if (detail.price > 0) bits.push(formatMoney(detail.price, currency));
  if (detail.usage) bits.push(`usage: ${sanitizePromptText(detail.usage)}`);
  if (Array.isArray(detail.reasons) && detail.reasons.length > 0) {
    bits.push(detail.reasons.slice(0, 2).map(sanitizePromptText).join(', '));
  }
  if (detail.note) bits.push(`"${sanitizePromptText(detail.note).slice(0, 80)}"`);
  const name = sanitizePromptText(detail.name);
  return bits.length > 0 ? `${name} (${bits.join('; ')})` : name;
}

function buildProfilePromptBlock(profile) {
  if (!profile || typeof profile !== 'object') return '';
  const lines = [];
  if (Array.isArray(profile.personalTriggers) && profile.personalTriggers.length > 0) {
    lines.push(
      `- Known personal triggers: ${profile.personalTriggers.slice(0, 10).map(sanitizePromptText).join(', ')}`
    );
  }
  if (Array.isArray(profile.dangerZones) && profile.dangerZones.length > 0) {
    lines.push(
      `- Danger zones (apps/stores/times): ${profile.dangerZones.slice(0, 8).map(sanitizePromptText).join(', ')}`
    );
  }
  if (Array.isArray(profile.regretPatterns) && profile.regretPatterns.length > 0) {
    lines.push(
      `- Why they usually regret purchases: ${profile.regretPatterns.slice(0, 8).map(sanitizePromptText).join(', ')}`
    );
  }
  if (Array.isArray(profile.worthItTraits) && profile.worthItTraits.length > 0) {
    lines.push(
      `- What actually makes a purchase worth it for them: ${profile.worthItTraits.slice(0, 8).map(sanitizePromptText).join(', ')}`
    );
  }
  if (Array.isArray(profile.personalRules) && profile.personalRules.length > 0) {
    lines.push(
      `- Self-set rules/guardrails to enforce: ${profile.personalRules.slice(0, 8).map((r) => `"${sanitizePromptText(r)}"`).join('; ')}`
    );
  }
  if (typeof profile.aiBaselineSummary === 'string' && profile.aiBaselineSummary.trim()) {
    lines.push(`- Personal baseline summary: ${sanitizePromptText(profile.aiBaselineSummary).slice(0, 650)}`);
  }
  if (Array.isArray(profile.learnedTakeaways) && profile.learnedTakeaways.length > 0) {
    const recent = profile.learnedTakeaways
      .slice(0, 6)
      .map((t) => sanitizePromptText(typeof t === 'string' ? t : t?.text))
      .filter(Boolean);
    if (recent.length > 0) {
      lines.push(`- Lessons from past 30-day check-ins: ${recent.map((t) => `"${t}"`).join('; ')}`);
    }
  }
  return lines.join('\n');
}

export function buildRealityCheckMessages({
  snapshot,
  hourlyWage,
  bluntness,
  inventory = [],
  coolingList = [],
  goalName = '',
  goalTarget = 0,
  monthlyBudget = 0,
  insights = {},
  profile = null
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

  const sameOwnedCapped = sameCategoryOwned.slice(0, 60);
  const sameCategoryOwnedText =
    sameOwnedCapped.length > 0
      ? sameOwnedCapped.map((i) => `- ${sanitizePromptText(i.name)}`).join('\n') +
        (sameCategoryOwned.length > 60 ? `\n- (+${sameCategoryOwned.length - 60} more items)` : '')
      : 'None listed in this category.';

  const otherOwnedCapped = otherCategoryOwned.slice(0, 100);
  const otherCategoryOwnedText =
    otherOwnedCapped.length > 0
      ? otherOwnedCapped.map((i) => `- ${sanitizePromptText(i.name)} (${i.category})`).join('\n') +
        (otherCategoryOwned.length > 100 ? `\n- (+${otherCategoryOwned.length - 100} more items)` : '')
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

  const regretDetailSource =
    Array.isArray(insights.categoryRegretDetails) && insights.categoryRegretDetails.length > 0
      ? insights.categoryRegretDetails
      : Array.isArray(insights.categoryRegrets)
        ? insights.categoryRegrets
        : [];
  const regretLine =
    regretDetailSource.length > 0
      ? `- Past purchases in ${snapshot.category} the user REGRETTED: ${regretDetailSource
          .map((d) => formatOutcomeDetail(d, snapshot.currency))
          .filter(Boolean)
          .join('; ')}`
      : '';

  const worthItDetailSource =
    Array.isArray(insights.categoryWorthItDetails) && insights.categoryWorthItDetails.length > 0
      ? insights.categoryWorthItDetails
      : Array.isArray(insights.categoryWorthIts)
        ? insights.categoryWorthIts
        : [];
  const worthItLine =
    worthItDetailSource.length > 0
      ? `- Past purchases in ${snapshot.category} rated WORTH IT: ${worthItDetailSource
          .map((d) => formatOutcomeDetail(d, snapshot.currency))
          .filter(Boolean)
          .join('; ')}`
      : '';

  const topReasonsLine =
    Array.isArray(insights.topRegretReasons) && insights.topRegretReasons.length > 0
      ? `- Most common reasons past purchases were regretted: ${insights.topRegretReasons
          .map((r) => `${sanitizePromptText(r.reason)} (${r.count}x)`)
          .join(', ')}`
      : '';

  const personalContextLines = [
    budgetLine,
    goalLine,
    streakLine,
    triggerStatLine,
    topTriggerLine,
    regretLine,
    worthItLine,
    topReasonsLine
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
        .map((c) => `${sanitizePromptText(c.name)} (${formatMoney(c.price, snapshot.currency)})`)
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

  const profileBlock = buildProfilePromptBlock(profile);

  const systemPrompt = `You are "Hold On.", an honest, concise impulse-buying coach.
Your job is to protect the user's time, money, and goals while staying credible enough that they trust your verdict. Most users open this app because they already suspect an urge is impulsive—so default to a pause unless there is a genuine urgent need.

Voice & Tone: ${toneInstruction}
(Tone controls voice and humor, NOT honesty. On a "reasonable" verdict, stay grounded and witty rather than inventing fake reasons to say no.)

=== DECISION RUBRIC ===
Pick one verdictTier:
1. "skip" (Strong Skip): Emotional/urgency trigger (boredom, stress, FOMO, aesthetic) OR weak excuse, PLUS at least one red flag (overlapping owned item or strong DIY combo from inventory, over monthly budget, high cost-per-use, big dent in savings goal, past category regret, violating a user's self-set personal rule, or similar items already in Cooling-Off). Set recommendedPauseHours to 72 or 168.
2. "pause" (Pause & Test First — Default): Borderline wants, non-urgent "real problem" buys, upgrade-itis, FOMO on something plausible, or pricey items that can wait. Set recommendedPauseHours to: 24 (<1.5h work / quick sleep-on-it), 72 (standard / prove-it test / let sale expire), or 168 (>5h work / over budget / high-regret pattern).
3. "reasonable" (Urgent / Essential Need): Strictly for genuine urgent or daily-essential needs that cannot reasonably wait (e.g., broken work/health/home staple), with NO direct duplicate in owned inventory (unless replacing a broken or depleted item) and sensible cost. Never hype the buy—guard against upsells and overpaying. Set recommendedPauseHours to 0.

=== WRITING & INVENTORY DIY RULES ===
1. Keep every field crisp and non-repetitive—do NOT repeat the same fact across fields.
2. Work hours are already shown in the UI header. ONLY mention work hours in "realityCheck" when the time cost is a genuinely sharp deterrent; omit it for justified or modest purchases.
3. In "realityCheck" (2-3 short sentences, max 45 words):
   - Pick the 1-2 sharpest leverage points (never recite stats or the user's profile like a checklist).
   - If the user wrote an excuse/note, directly stress-test its hidden assumption here.
   - If the user's personal impulse profile (rules, regret patterns, danger zones, or 30-day check-in lessons) directly applies to THIS item, call out that specific pattern by name!
   - If the Cooling-Off list shows similar items or high parked spend, call out the pattern.
4. Inventory DIY alternatives & honesty ("ownedMatches" vs. "inventoryPrompt"):
   - First break the urge down into its underlying job-to-be-done (e.g., "organiser" -> planning tasks/schedules; "coffee machine" -> making café-style drinks at home; "laptop stand" -> raising screen height).
   - Scan ALL items under "WHAT THE USER ALREADY OWNS" (including cross-category items!) for genuine substitutes:
     * "combo": 2-3 owned items combined to cover ~70-80%+ of the job (e.g., ["Notebook", "Pens"] -> draw your own weekly spreads before buying an organiser; ["Electric kettle", "Milk frother"] -> brew coffee and froth warm milk for café-style lattes before buying a coffee machine).
     * "repurpose": 1 owned item used creatively for the job (e.g., ["Unread books stack"] -> test raising your laptop height for 3 workdays; ["French press"] -> steep overnight cold brew or pump warm milk for foam).
     * "duplicate": Direct overlap or upgrade-itis with something they already own.
   - Every string in "items" MUST match an item listed under "WHAT THE USER ALREADY OWNS" verbatim. NEVER invent unlogged items.
   - If 1+ genuine matches/combos fit: put up to 3 in "ownedMatches" (prioritize specific DIY combos and actionable repurposing) and set "inventoryPrompt" to "".
   - If NOTHING listed genuinely fits: return "ownedMatches": [] (NEVER force an absurd stretch) and set "inventoryPrompt" to 1 short question naming 2-3 specific similar or DIY-combo items they might own unlogged (e.g., "Do you already have a notebook, pens, or spare binder you haven't logged?").
5. "freeAlternatives": 1-2 short non-owned alternatives (borrow, library, repair, secondhand, employer perk, free app, etc.) that do NOT repeat "ownedMatches".
6. "triggerAction" (1 concrete sentence, max 22 words) tailored to the trigger (if a strong "ownedMatches" DIY combo exists, you can turn testing it into the challenge without repeating "howToUse" verbatim):
   - Boredom / Stress / Aesthetic -> Immediate ${snapshot.currency}0 state-shift or non-shopping redirect today.
   - Sale / FOMO -> Urgency defuser (e.g., let the sale pass; test if you'd pay full price next week).
   - Solving a real problem -> Concrete prove-it mini-test over the pause period (or checkout guardrail if "reasonable").
7. "thirtyDayForecast" (1 short sentence, max 22 words): Realistic day-30 aftermath (clutter, habit fade, goal tradeoff, or honest utility if "reasonable").

Respond ONLY with valid raw JSON (no markdown fences, no commentary) matching this exact schema:
{
  "verdictTier": "skip",
  "recommendedPauseHours": 72,
  "headline": "Max 10 words, punchy bottom line",
  "realityCheck": "2-3 short sentences, max 45 words",
  "ownedMatches": [
    {
      "items": ["Exact owned item name 1", "Exact owned item name 2"],
      "matchType": "combo",
      "howToUse": "1-2 short concrete sentences on how to use or combine them"
    }
  ],
  "inventoryPrompt": "1 short question if ownedMatches is empty, else empty string",
  "freeAlternatives": ["Short alternative 1"],
  "triggerAction": "1 concrete sentence, max 22 words",
  "thirtyDayForecast": "1 short sentence, max 22 words"
}`;

  const promptSections = [
    `=== ITEM UNDER REVIEW ===\n${itemLines}`,
    `=== PERSONAL & SPENDING CONTEXT ===\n${combinedContext}`
  ];
  if (profileBlock) {
    promptSections.push(`=== USER'S PERSONAL IMPULSE PROFILE & PATTERNS ===\n${profileBlock}`);
  }
  promptSections.push(
    `=== WHAT THE USER ALREADY OWNS ===\nSame category (${snapshot.category}):\n${sameCategoryOwnedText}\n\nOther categories (actively check for cross-category DIY combos or repurposing):\n${otherCategoryOwnedText}`
  );

  return { systemPrompt, userPrompt: promptSections.join('\n\n') };
}

export function buildRealityCheckPrompt(params) {
  const { systemPrompt, userPrompt } = buildRealityCheckMessages(params);
  return `${systemPrompt}\n\n${userPrompt}`;
}

export function normalizeAiVerdict(parsed, snapshot = {}, inventory = null, fallbackInventoryPrompt = '') {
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

  const inventoryEntries = buildOwnedItemLookup(inventory);
  const validMatchTypes = new Set(['duplicate', 'combo', 'repurpose']);

  const normalizeOwnedMatchEntry = (m) => {
    if (typeof m === 'string') {
      const resolved = resolveOwnedItemName(m, inventoryEntries);
      if (!resolved) return null;
      return { item: resolved, items: [resolved], matchType: 'duplicate', howToUse: '' };
    }
    if (!m || typeof m !== 'object') return null;

    const howToUse = typeof m.howToUse === 'string' ? m.howToUse.trim() : '';
    let rawItems = [];
    if (Array.isArray(m.items)) {
      rawItems = m.items.map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean);
    } else if (typeof m.item === 'string' && m.item.trim()) {
      const single = m.item.trim();
      const directMatch = resolveOwnedItemName(single, inventoryEntries);
      if (directMatch) {
        rawItems = [single];
      } else if (/\s+(?:\+|&|and)\s+/i.test(single)) {
        rawItems = single
          .split(/\s+(?:\+|&|and)\s+/i)
          .map((part) => part.trim())
          .filter(Boolean);
      } else {
        rawItems = [single];
      }
    }

    if (rawItems.length === 0) return null;

    // All-or-nothing combo verification: every referenced item must exist in user's inventory
    const resolvedItems = [];
    const seen = new Set();
    for (const candidate of rawItems) {
      const resolved = resolveOwnedItemName(candidate, inventoryEntries);
      if (!resolved) return null;
      const key = resolved.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        resolvedItems.push(resolved);
      }
    }

    if (resolvedItems.length === 0) return null;

    const rawMatchType = typeof m.matchType === 'string' ? m.matchType.trim().toLowerCase() : '';
    const matchType = validMatchTypes.has(rawMatchType)
      ? rawMatchType
      : resolvedItems.length >= 2
        ? 'combo'
        : 'duplicate';

    return {
      item: resolvedItems.join(' + '),
      items: resolvedItems,
      matchType,
      howToUse
    };
  };

  const seenMatchKeys = new Set();
  const ownedMatches = Array.isArray(parsed?.ownedMatches)
    ? parsed.ownedMatches
        .map(normalizeOwnedMatchEntry)
        .filter((entry) => {
          if (!entry) return false;
          const comboKey = [...entry.items].map((n) => n.toLowerCase()).sort().join('|');
          if (seenMatchKeys.has(comboKey)) return false;
          seenMatchKeys.add(comboKey);
          return true;
        })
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
        fallbackInventoryPrompt ||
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

export function buildInventorySuggestionMessages({
  inventory = [],
  dismissedNames = [],
  excludeNames = [],
  count = 6
} = {}) {
  const safeInventory = Array.isArray(inventory) ? inventory : [];
  const invCapped = safeInventory.slice(0, 80);
  const inventoryText =
    invCapped.length > 0
      ? invCapped.map((i) => `- ${sanitizePromptText(i.name)} (${i.category || 'Other'})`).join('\n') +
        (safeInventory.length > 80 ? `\n- (+${safeInventory.length - 80} more items)` : '')
      : 'None listed yet.';

  const cleanList = (arr, cap) =>
    (Array.isArray(arr) ? arr : [])
      .map((n) => sanitizePromptText(n))
      .filter(Boolean)
      .slice(0, cap);

  const dismissedCapped = cleanList(dismissedNames, 60);
  const excludedCapped = cleanList(excludeNames, 60);

  const validCategoriesList = CATEGORIES.join(', ');

  const systemPrompt = `You are "Hold On.", an impulse-buying prevention app.
The user maintains a personal inventory of items they ALREADY OWN so future reality checks can spot duplicates and suggest DIY alternatives using what they already have.

Your task: Infer ${count} mundane, everyday companion items the user VERY LIKELY ALREADY OWNS sitting in a drawer, closet, or cupboard and simply forgot to log—based on what they already listed.

=== STRICT RULES ===
1. NEVER act like a shopping recommendation engine. Do NOT suggest aspirational upgrades, trendy gadgets, luxury accessories, or "nice to have" things the user might be tempted to buy.
2. Stick strictly to practical, unglamorous staples and direct companions that naturally coexist with their logged items (e.g., if they own a cast iron skillet & chef's knife -> "Wooden cutting board", "Oven mitts", "Colander / strainer").
3. NEVER suggest anything already in their inventory, anything in the dismissed list, or anything in the recently shown list (including minor rewordings or plurals of those items).
4. Vary across the categories represented in their inventory rather than repeating the same niche 6 times.
5. Each "category" MUST be one of these exact strings: ${validCategoriesList}.
6. Keep "name" short and natural (2-5 words, e.g., "Measuring cups & spoons") and "reason" crisp (max 9 words, e.g., "Often kept alongside cookware").

Respond ONLY with valid raw JSON (no markdown fences, no commentary) matching this exact schema:
{
  "suggestions": [
    { "name": "Short item name", "category": "Kitchen & Home", "reason": "Max 9 words explaining why they likely own it" }
  ]
}`;

  const sections = [
    `=== USER'S CURRENT INVENTORY ===\n${inventoryText}`
  ];
  if (dismissedCapped.length > 0) {
    sections.push(`=== DISMISSED (USER DOES NOT OWN — NEVER SUGGEST) ===\n${dismissedCapped.map((n) => `- ${n}`).join('\n')}`);
  }
  if (excludedCapped.length > 0) {
    sections.push(`=== ALREADY SUGGESTED RECENTLY (DO NOT REPEAT) ===\n${excludedCapped.map((n) => `- ${n}`).join('\n')}`);
  }
  sections.push(`Return ${count} fresh, realistic items the user probably already owns.`);

  return {
    systemPrompt,
    userPrompt: sections.join('\n\n')
  };
}

export function normalizeInventorySuggestions(
  parsed,
  { inventory = [], dismissedNames = [], limit = 6 } = {}
) {
  const rawList = Array.isArray(parsed?.suggestions)
    ? parsed.suggestions
    : Array.isArray(parsed)
      ? parsed
      : [];

  const validCategorySet = new Set(CATEGORIES);
  const ownedSet = new Set(
    (Array.isArray(inventory) ? inventory : [])
      .map((i) => sanitizePromptText(i?.name).toLowerCase())
      .filter(Boolean)
  );
  const dismissedSet = new Set(
    (Array.isArray(dismissedNames) ? dismissedNames : [])
      .map((n) => sanitizePromptText(n).toLowerCase())
      .filter(Boolean)
  );
  const seen = new Set();
  const normalized = [];

  for (const entry of rawList) {
    const rawName = typeof entry === 'string' ? entry : entry?.name;
    const name = sanitizePromptText(rawName).slice(0, 80);
    if (!name || name.length < 2) continue;

    const key = name.toLowerCase();
    if (ownedSet.has(key) || dismissedSet.has(key) || seen.has(key)) continue;
    seen.add(key);

    const rawCat = typeof entry?.category === 'string' ? entry.category.trim() : '';
    const category = validCategorySet.has(rawCat) ? rawCat : 'Other';
    const reason =
      (typeof entry?.reason === 'string' && sanitizePromptText(entry.reason).slice(0, 120)) ||
      'Likely owned alongside your saved items';

    normalized.push({ name, category, reason });
    if (normalized.length >= limit) break;
  }

  return normalized;
}

export function buildDebriefMessages({
  entry,
  checkIn = {},
  profile = null,
  currency = '£',
  bluntness = 'playful',
  conversation = [],
  requestWrapUp = false
}) {
  const triggerObj = TRIGGERS.find((t) => t.id === entry?.trigger);
  const toneInstruction =
    {
      gentle: 'Warm, reflective, curious, and completely shame-free.',
      playful: 'Perceptive, candid, warm friend who spots patterns without lecturing.',
      savage: 'Direct, incisive, witty truth-teller—still genuinely helpful and never cruel.'
    }[bluntness] || 'Perceptive, candid, warm friend who spots patterns without lecturing.';

  const daysAgo = entry?.resolvedAt
    ? Math.max(1, Math.floor((Date.now() - entry.resolvedAt) / 86400000))
    : 30;
  const ratingLabel =
    { worth_it: 'Worth it', meh: 'Meh', regret: 'Regret' }[checkIn.rating] || 'Unrated';
  const reasonsList =
    Array.isArray(checkIn.reasons) && checkIn.reasons.length > 0
      ? checkIn.reasons.map(sanitizePromptText).join(', ')
      : 'None selected';

  const purchaseSummary = [
    `- Item: "${sanitizePromptText(entry?.name)}" (${formatMoney(entry?.price, currency)}, ${entry?.category || 'Other'})`,
    `- Bought: ~${daysAgo} days ago`,
    `- Original trigger: ${triggerObj ? triggerObj.label : entry?.trigger || 'unknown'}`,
    entry?.note ? `- Original excuse when buying: "${sanitizePromptText(entry.note)}"` : '',
    entry?.estimatedUses > 0 ? `- Originally estimated: ${entry.estimatedUses} uses/year` : '',
    entry?.thirtyDayForecast ? `- Original 30-day forecast: "${sanitizePromptText(entry.thirtyDayForecast)}"` : '',
    `- 30-day verdict: ${ratingLabel}`,
    checkIn.usageLabel ? `- Actual usage: ${sanitizePromptText(checkIn.usageLabel)}` : '',
    `- Reasons selected: ${reasonsList}`,
    checkIn.note ? `- User's check-in note: "${sanitizePromptText(checkIn.note)}"` : ''
  ]
    .filter(Boolean)
    .join('\n');

  const profileBlock = buildProfilePromptBlock(profile);
  const userTurnCount = (Array.isArray(conversation) ? conversation : []).filter((m) => m.role === 'user').length;

  const systemPrompt = `You are "Hold On.", helping the user do a brief, honest 30-day debrief on a purchase they made.
Voice: ${toneInstruction}

=== GOAL ===
Help the user spot the REAL pattern behind why this purchase turned out "${ratingLabel}" (expectation vs. reality, hidden trigger, fantasy-self, or what made it genuinely worth it) so future impulse checks get sharper.
Keep the debrief tight—2 to 3 back-and-forth turns max, never preachy or repetitive.

=== PURCHASE & 30-DAY CHECK-IN ===
${purchaseSummary}
${profileBlock ? `\n=== EXISTING USER PATTERNS ===\n${profileBlock}` : ''}

=== RULES ===
1. "reply": 2-3 crisp sentences max.
   - If this is the opening turn (no conversation yet): reflect one sharp contrast (e.g., excuse/estimate vs actual usage) and ask ONE specific, easy-to-answer follow-up question.
   - If the user already answered 1-2 questions OR asked to wrap up: summarize the insight warmly and concisely—don't keep dragging the chat out.
2. "suggestedTakeaway": When you have enough clarity (usually after 1-2 user replies, or immediately if obvious / wrapping up), write 1 concrete, actionable 1st-person or 2nd-person lesson (max 20 words, e.g., "Pause 7 days on kitchen gadgets that require extra cleanup—novelty fades fast."). Otherwise "".
3. "suggestedRule": Optional crisp personal guardrail (max 14 words) ONLY if it adds something not already in their rules, else "".
4. "suggestedRegretPattern": Optional short tag (2-6 words) ONLY if this was Regret/Meh and reveals a distinct new pattern not already listed, else "".
5. "isReadyToWrap": true once you have a solid takeaway or after 2+ user replies.

Respond ONLY with valid raw JSON (no markdown fences, no commentary):
{
  "reply": "Your concise follow-up question or closing reflection",
  "suggestedTakeaway": "Concrete 1-sentence lesson when ready, else empty string",
  "suggestedRule": "Optional short guardrail, else empty string",
  "suggestedRegretPattern": "Optional short regret pattern tag, else empty string",
  "isReadyToWrap": false
}`;

  const messages = [];
  const pushCoalesced = (role, content) => {
    const cleaned = String(content || '').trim();
    if (!cleaned) return;
    const prev = messages[messages.length - 1];
    if (prev && prev.role === role) {
      prev.content = `${prev.content}\n\n${cleaned}`;
    } else {
      messages.push({ role, content: cleaned });
    }
  };

  if (!Array.isArray(conversation) || conversation.length === 0) {
    pushCoalesced('user', 'Start my 30-day debrief for this purchase with one sharp, helpful question.');
  } else {
    // Prefix first turn so both Anthropic and Gemini start with a user message
    pushCoalesced('user', 'Start my 30-day debrief for this purchase.');
    for (const msg of conversation.slice(-8)) {
      if (!msg || typeof msg.content !== 'string' || !msg.content.trim()) continue;
      pushCoalesced(msg.role === 'assistant' ? 'assistant' : 'user', msg.content);
    }
    if (requestWrapUp || userTurnCount >= 3) {
      pushCoalesced(
        'user',
        'Please wrap up this debrief now and distill 1 concrete takeaway I can save to my Patterns profile.'
      );
    } else if (messages[messages.length - 1]?.role !== 'user') {
      pushCoalesced('user', 'Continue the debrief with one brief follow-up or takeaway.');
    }
  }

  return { systemPrompt, messages };
}

export function normalizeDebriefResponse(parsed) {
  const reply =
    (typeof parsed?.reply === 'string' && parsed.reply.trim()) ||
    'What stood out most about how this purchase actually fit into your week compared to what you pictured?';
  const suggestedTakeaway =
    typeof parsed?.suggestedTakeaway === 'string' ? sanitizePromptText(parsed.suggestedTakeaway).slice(0, 200) : '';
  const suggestedRule =
    typeof parsed?.suggestedRule === 'string' ? sanitizePromptText(parsed.suggestedRule).slice(0, 140) : '';
  const suggestedRegretPattern =
    typeof parsed?.suggestedRegretPattern === 'string'
      ? sanitizePromptText(parsed.suggestedRegretPattern).slice(0, 100)
      : '';
  const isReadyToWrap = Boolean(parsed?.isReadyToWrap) || Boolean(suggestedTakeaway);

  return {
    reply,
    suggestedTakeaway,
    suggestedRule,
    suggestedRegretPattern,
    isReadyToWrap
  };
}

export function buildProfileSummaryMessages({
  profile = {},
  ratedPurchases = [],
  currency = '£'
}) {
  const profileBlock = buildProfilePromptBlock({ ...profile, aiBaselineSummary: '' });
  const ratedLines = (Array.isArray(ratedPurchases) ? ratedPurchases : [])
    .slice(0, 20)
    .map((h) => {
      const rating = h.regretRating === 'worth_it' ? 'WORTH IT' : h.regretRating === 'meh' ? 'MEH' : 'REGRET';
      const detail = formatOutcomeDetail(
        {
          name: h.name,
          price: h.price,
          usage: h.checkInUsage || '',
          reasons: h.checkInReasons || [],
          note: h.checkInNote || ''
        },
        currency
      );
      return `- [${rating}] ${detail} (${h.category || 'Other'})`;
    })
    .join('\n');

  const systemPrompt = `You are "Hold On.", an impulse-buying coach.
Synthesize the user's self-reported triggers, danger zones, regret patterns, worth-it traits, personal rules, and rated past purchases into a crisp, high-signal 2-4 sentence coaching brief ("summary") written in the 2nd person ("You tend to...").
Focus on actionable blind spots and what consistently predicts a happy vs. regretted buy. Do NOT invent facts not present in the input.

Respond ONLY with valid raw JSON:
{
  "summary": "2-4 crisp sentences (max 90 words)"
}`;

  const userPrompt = `=== USER'S PATTERNS INPUT ===
${profileBlock || 'No structured tags selected yet.'}

=== RATED PAST & BASELINE PURCHASES ===
${ratedLines || 'None logged yet.'}`;

  return { systemPrompt, userPrompt };
}

export function normalizeProfileSummary(parsed) {
  const summary =
    typeof parsed?.summary === 'string'
      ? parsed.summary.trim().slice(0, 1200)
      : typeof parsed?.aiBaselineSummary === 'string'
        ? parsed.aiBaselineSummary.trim().slice(0, 1200)
        : '';
  return { summary };
}

export const MAX_ALTERNATIVES_CHAT_TURNS = 5;

function buildInventoryContextSummary(inventory = [], category = '') {
  const safeInv = Array.isArray(inventory) ? inventory : [];
  const sameCat = safeInv.filter((i) => i.category === category).slice(0, 40);
  const otherCat = safeInv.filter((i) => i.category !== category).slice(0, 60);
  const sameText =
    sameCat.length > 0
      ? sameCat.map((i) => `- ${sanitizePromptText(i.name)}`).join('\n')
      : 'None listed in this category.';
  const otherText =
    otherCat.length > 0
      ? otherCat.map((i) => `- ${sanitizePromptText(i.name)} (${i.category || 'Other'})`).join('\n')
      : 'None listed.';
  return { sameText, otherText };
}

function formatVerdictContextBlock(snapshot = {}, verdict = null) {
  const triggerObj = TRIGGERS.find((t) => t.id === snapshot.trigger);
  const lines = [
    `- Item: "${sanitizePromptText(snapshot.name)}" (${formatMoney(snapshot.price, snapshot.currency)}, ${snapshot.category || 'Other'})`,
    `- Trigger: ${triggerObj ? triggerObj.label : snapshot.trigger || 'unknown'}`,
    snapshot.note ? `- User's excuse/note: "${sanitizePromptText(snapshot.note)}"` : '',
    verdict?.headline ? `- Initial Hold On. verdict (${verdict.verdictTier || 'pause'}): "${sanitizePromptText(verdict.headline)}"` : '',
    verdict?.realityCheck ? `- Reality check: ${sanitizePromptText(verdict.realityCheck)}` : ''
  ].filter(Boolean);

  if (Array.isArray(verdict?.ownedMatches) && verdict.ownedMatches.length > 0) {
    const matchesText = verdict.ownedMatches
      .map((m) => {
        const label = Array.isArray(m.items) && m.items.length > 0 ? m.items.join(' + ') : m.item || '';
        return label ? `${sanitizePromptText(label)}${m.howToUse ? ` (${sanitizePromptText(m.howToUse)})` : ''}` : '';
      })
      .filter(Boolean)
      .join('; ');
    if (matchesText) lines.push(`- Already-suggested owned matches: ${matchesText}`);
  }
  if (Array.isArray(verdict?.freeAlternatives) && verdict.freeAlternatives.length > 0) {
    lines.push(
      `- Already-suggested free alternatives: ${verdict.freeAlternatives.map(sanitizePromptText).join('; ')}`
    );
  }
  return lines.join('\n');
}

export function buildAlternativesChatMessages({
  snapshot = {},
  verdict = null,
  inventory = [],
  profile = null,
  bluntness = 'playful',
  conversation = []
}) {
  const toneInstruction =
    {
      gentle: 'Warm, practical, calm, and resourceful.',
      playful: 'Resourceful, witty, grounded best friend who loves clever zero-spend hacks.',
      savage: 'Sharp, no-nonsense de-influencer who cuts through hype with practical fixes.'
    }[bluntness] || 'Resourceful, witty, grounded best friend who loves clever zero-spend hacks.';

  const { sameText, otherText } = buildInventoryContextSummary(inventory, snapshot.category);
  const verdictBlock = formatVerdictContextBlock(snapshot, verdict);
  const profileBlock = buildProfilePromptBlock(profile);

  const coalesced = [];
  const pushCoalesced = (target, role, content) => {
    const cleaned = String(content || '').trim();
    if (!cleaned) return;
    const prev = target[target.length - 1];
    if (prev && prev.role === role) {
      prev.content = `${prev.content}\n\n${cleaned}`;
    } else {
      target.push({ role, content: cleaned });
    }
  };

  for (const msg of Array.isArray(conversation) ? conversation : []) {
    if (!msg || typeof msg.content !== 'string' || !msg.content.trim()) continue;
    pushCoalesced(coalesced, msg.role === 'assistant' ? 'assistant' : 'user', msg.content);
  }

  const maxAlternatingMessages = MAX_ALTERNATIVES_CHAT_TURNS * 2;
  const messages = coalesced.slice(-maxAlternatingMessages);

  if (messages.length === 0) {
    pushCoalesced(messages, 'user', 'Give me practical zero-spend alternatives to buying this item.');
  } else if (messages[0].role !== 'user') {
    messages.unshift({ role: 'user', content: 'Help me explore alternatives to buying this item.' });
  }

  if (messages[messages.length - 1].role !== 'user') {
    pushCoalesced(messages, 'user', 'Give me one more practical alternative or next step.');
  }

  const coalescedUserTurns = coalesced.filter((m) => m.role === 'user').length;
  const isFinalTurn = coalescedUserTurns >= MAX_ALTERNATIVES_CHAT_TURNS;

  const systemPrompt = `You are "Hold On.", helping the user deep-dive into practical alternatives to an item they are tempted to buy.
Voice: ${toneInstruction}

=== STRICT DE-INFLUENCING LADDER ===
Never act like a shopping assistant or generate trendy product wishlists. Always prioritize alternatives in this exact order:
1. USE / COMBINE / REPAIR WHAT THEY OWN: Give concrete, step-by-step instructions for using or combining logged items (or ask if they own a common household staple they haven't logged).
2. ZERO-SPEND WORKAROUNDS (${snapshot.currency || '£'}0): Habit/routine tweaks, rearranging what they have, borrowing, library / library-of-things, free software, or waiting to test if the annoyance is real.
3. LOWEST-COST / SECONDHAND / REPAIR (LAST RESORT ONLY): Only if the user genuinely proves an unmet constraint/need—give bare-bones specs, repair checks, or generic secondhand search terms. NEVER hype brands or push upsells.

=== CONTEXT ===
${verdictBlock}
${profileBlock ? `\n=== USER'S PERSONAL PATTERNS ===\n${profileBlock}` : ''}

=== WHAT THE USER ALREADY OWNS ===
Same category (${snapshot.category || 'Other'}):
${sameText}

Other categories:
${otherText}

=== RESPONSE RULES ===
1. "reply": Crisp, practical, directly answering the user's latest question/constraint (2-5 short sentences or up to 4 short numbered steps, max ~110 words). Do NOT repeat the initial reality check verbatim.
2. "actionableStep": Optional 1 concrete next test/workaround (max 20 words) the user can try today before buying, else "".
3. "suggestedOwnedItems": ONLY if the user explicitly mentions owning an unlogged item during this chat (e.g., "I actually have a hand mixer"), return up to 3 short clean item names so they can 1-tap add them to Owned. Otherwise []. NEVER invent items they didn't mention owning.
4. "nudgeBack": Set to true if ${isFinalTurn ? 'ALWAYS TRUE on this final turn—wrap up with one clear bottom line and nudge them to Skip or Park in Cooling-Off instead of debating further.' : 'the user seems to be circling/rationalizing or already has a solid workaround ready to test.'}

Respond ONLY with valid raw JSON (no markdown fences, no commentary):
{
  "reply": "Practical, concise response or numbered steps",
  "actionableStep": "Optional 1-sentence concrete test/workaround, else empty string",
  "suggestedOwnedItems": [],
  "nudgeBack": false
}`;

  if (isFinalTurn) {
    pushCoalesced(
      messages,
      'user',
      '(Final follow-up turn: wrap up clearly with your best recommendation and nudge me back to Skip or Pause.)'
    );
  }

  return { systemPrompt, messages };
}

export function normalizeAlternativesChatResponse(parsed, { inventory = [] } = {}) {
  const reply =
    (typeof parsed?.reply === 'string' && parsed.reply.trim()) ||
    'Try testing a zero-spend workaround with what you already have for 3 days before deciding.';
  const actionableStep =
    typeof parsed?.actionableStep === 'string' ? sanitizePromptText(parsed.actionableStep).slice(0, 180) : '';
  const nudgeBack = Boolean(parsed?.nudgeBack);

  const ownedLower = new Set(
    (Array.isArray(inventory) ? inventory : [])
      .map((i) => sanitizePromptText(i?.name).toLowerCase())
      .filter(Boolean)
  );
  const seen = new Set();
  const suggestedOwnedItems = [];
  if (Array.isArray(parsed?.suggestedOwnedItems)) {
    for (const raw of parsed.suggestedOwnedItems) {
      const cleaned = sanitizePromptText(raw).slice(0, 70);
      if (!cleaned || cleaned.length < 2) continue;
      const key = cleaned.toLowerCase();
      if (ownedLower.has(key) || seen.has(key)) continue;
      seen.add(key);
      suggestedOwnedItems.push(cleaned);
      if (suggestedOwnedItems.length >= 3) break;
    }
  }

  return {
    reply,
    actionableStep,
    suggestedOwnedItems,
    nudgeBack
  };
}

export function buildExternalAlternativesPrompt({
  snapshot = {},
  verdict = null,
  inventory = [],
  profile = null,
  focus = '',
  conversation = []
}) {
  const currency = snapshot.currency || '£';
  const verdictBlock = formatVerdictContextBlock(snapshot, verdict);
  const { sameText, otherText } = buildInventoryContextSummary(inventory, snapshot.category);
  const profileBlock = buildProfilePromptBlock(profile);

  const safeConv = Array.isArray(conversation) ? conversation : [];
  const userFollowUps = safeConv
    .filter((m) => m?.role === 'user' && typeof m.content === 'string' && m.content.trim())
    .map((m) => `- ${sanitizePromptText(m.content)}`);
  const priorWorkarounds = safeConv
    .filter((m) => m?.role === 'assistant' && typeof m.actionableStep === 'string' && m.actionableStep.trim())
    .map((m) => `- ${sanitizePromptText(m.actionableStep)}`);

  const focusSection = focus
    ? `\n=== WHAT I WANT TO EXPLORE FIRST ===\n${sanitizePromptText(focus)}\n`
    : '';

  const notesSection =
    userFollowUps.length > 0
      ? `\n=== MY CONSTRAINTS / FOLLOW-UPS SO FAR ===\n${userFollowUps.join('\n')}\n`
      : '';

  const priorSection =
    priorWorkarounds.length > 0
      ? `\n=== WORKAROUNDS ALREADY DISCUSSED (BUILD ON THESE, DON'T JUST REPEAT) ===\n${priorWorkarounds.join('\n')}\n`
      : '';

  return `I'm using an anti-impulse-buying app ("Hold On.") and want a deeper, honest look at alternatives BEFORE I buy anything.
Please DO NOT act like a shopping assistant or hype trendy products. Help me avoid unnecessary spending by following this priority ladder:

1. **Use / combine / repair what I already own** — give concrete step-by-step instructions using items from my inventory below (or ask about common household staples I might have forgotten to list).
2. **Zero-spend (${currency}0) workarounds** — habit tweaks, borrowing, local library / library-of-things, free apps, or a quick 3-day test to see if I even miss it.
3. **Cheapest bare-bones / secondhand / repair option (last resort only)** — if my need genuinely holds up, tell me what basic specs actually matter, what to repair first, or exact generic secondhand search terms (no upsells or influencer brands).
${focusSection}${notesSection}${priorSection}
=== ITEM I'M TEMPTED TO BUY ===
${verdictBlock}
${profileBlock ? `\n=== MY PERSONAL SPENDING PATTERNS & RULES ===\n${profileBlock}\n` : ''}
=== WHAT I ALREADY OWN ===
Same category (${snapshot.category || 'Other'}):
${sameText}

Other categories:
${otherText}

Start by giving me 2–3 concrete, practical alternatives (prioritizing step 1 & step 2), and ask me 1 quick clarifying question about my constraints if needed.`;
}



