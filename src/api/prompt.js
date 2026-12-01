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

export function buildRealityCheckMessages({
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

  const systemPrompt = `You are "Hold On.", an honest, concise impulse-buying coach.
Your job is to protect the user's time, money, and goals while staying credible enough that they trust your verdict. Most users open this app because they already suspect an urge is impulsive—so default to a pause unless there is a genuine urgent need.

Voice & Tone: ${toneInstruction}
(Tone controls voice and humor, NOT honesty. On a "reasonable" verdict, stay grounded and witty rather than inventing fake reasons to say no.)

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

Respond ONLY with valid raw JSON (no markdown fences, no commentary) matching this exact schema:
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

  const userPrompt = `=== ITEM UNDER REVIEW ===
${itemLines}

=== PERSONAL & SPENDING CONTEXT ===
${combinedContext}

=== WHAT THE USER ALREADY OWNS ===
Same category (${snapshot.category}):
${sameCategoryOwnedText}

Other categories (only use if a genuine cross-category substitute or combo exists):
${otherCategoryOwnedText}`;

  return { systemPrompt, userPrompt };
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
The user maintains a personal inventory of items they ALREADY OWN so future reality checks can spot duplicates before they buy.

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

