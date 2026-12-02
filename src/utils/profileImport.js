import { CATEGORIES, DEFAULT_PROFILE, TRIGGERS } from '../data/catalog.js';

const VALID_CATEGORIES = new Set(CATEGORIES);
const VALID_TRIGGERS = new Set(TRIGGERS.map((t) => t.id));
const VALID_RATINGS = new Set(['worth_it', 'meh', 'regret']);
const VALID_USAGE = new Set(['never', 'rarely', 'occasionally', 'regularly', 'daily']);

function cleanStringList(list, maxItems = 30, maxLen = 140) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const entry of list) {
    const cleaned = String(entry || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLen);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

function normalizeTakeaways(list, maxItems = 25) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const entry of list) {
    const rawText = typeof entry === 'string' ? entry : entry?.text;
    const text = String(rawText || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 220);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id:
        (typeof entry?.id === 'string' && entry.id.trim()) ||
        `tk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      sourceItemName:
        typeof entry?.sourceItemName === 'string' ? entry.sourceItemName.trim().slice(0, 80) : '',
      createdAt: Number.isFinite(Number(entry?.createdAt)) ? Number(entry.createdAt) : Date.now()
    });
    if (out.length >= maxItems) break;
  }
  return out;
}

export function normalizeProfile(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PROFILE };
  }
  return {
    personalTriggers: cleanStringList(raw.personalTriggers, 25, 100),
    dangerZones: cleanStringList(raw.dangerZones, 25, 100),
    regretPatterns: cleanStringList(raw.regretPatterns, 25, 140),
    worthItTraits: cleanStringList(raw.worthItTraits, 25, 140),
    personalRules: cleanStringList(raw.personalRules, 20, 160),
    aiBaselineSummary:
      typeof raw.aiBaselineSummary === 'string'
        ? raw.aiBaselineSummary.trim().slice(0, 2000)
        : '',
    learnedTakeaways: normalizeTakeaways(raw.learnedTakeaways, 25),
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : null
  };
}

export function mergeProfiles(existing, incoming, mode = 'merge') {
  const base = normalizeProfile(existing);
  const next = normalizeProfile(incoming);
  if (mode === 'replace') {
    return {
      ...next,
      learnedTakeaways: next.learnedTakeaways.length > 0 ? next.learnedTakeaways : base.learnedTakeaways,
      updatedAt: Date.now()
    };
  }
  return {
    personalTriggers: cleanStringList([...base.personalTriggers, ...next.personalTriggers], 25, 100),
    dangerZones: cleanStringList([...base.dangerZones, ...next.dangerZones], 25, 100),
    regretPatterns: cleanStringList([...base.regretPatterns, ...next.regretPatterns], 25, 140),
    worthItTraits: cleanStringList([...base.worthItTraits, ...next.worthItTraits], 25, 140),
    personalRules: cleanStringList([...base.personalRules, ...next.personalRules], 20, 160),
    aiBaselineSummary: next.aiBaselineSummary || base.aiBaselineSummary,
    learnedTakeaways: normalizeTakeaways([...next.learnedTakeaways, ...base.learnedTakeaways], 25),
    updatedAt: Date.now()
  };
}

export function hasAnyProfileData(profile) {
  const p = normalizeProfile(profile);
  return (
    p.personalTriggers.length > 0 ||
    p.dangerZones.length > 0 ||
    p.regretPatterns.length > 0 ||
    p.worthItTraits.length > 0 ||
    p.personalRules.length > 0 ||
    p.aiBaselineSummary.length > 0 ||
    p.learnedTakeaways.length > 0
  );
}

function normalizeImportedPastPurchase(item, index = 0) {
  if (!item || typeof item !== 'object') return null;
  const name = String(item.name || item.item || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  if (!name) return null;

  const rawPrice = Number(item.price);
  const price = Number.isFinite(rawPrice) && rawPrice >= 0 ? rawPrice : 0;

  const rawCat = typeof item.category === 'string' ? item.category.trim() : '';
  const category = VALID_CATEGORIES.has(rawCat) ? rawCat : 'Other';

  const rawTrigger = typeof item.trigger === 'string' ? item.trigger.trim().toLowerCase() : '';
  const trigger = VALID_TRIGGERS.has(rawTrigger) ? rawTrigger : 'boredom';

  const rawRating = typeof item.regretRating === 'string'
    ? item.regretRating.trim().toLowerCase()
    : typeof item.rating === 'string'
      ? item.rating.trim().toLowerCase()
      : 'regret';
  const regretRating = VALID_RATINGS.has(rawRating) ? rawRating : 'regret';

  const rawUsage = typeof item.usage === 'string'
    ? item.usage.trim().toLowerCase()
    : typeof item.checkInUsage === 'string'
      ? item.checkInUsage.trim().toLowerCase()
      : '';
  const checkInUsage = VALID_USAGE.has(rawUsage) ? rawUsage : '';

  const rawReasons = Array.isArray(item.reasons)
    ? item.reasons
    : Array.isArray(item.checkInReasons)
      ? item.checkInReasons
      : [];
  const checkInReasons = cleanStringList(rawReasons, 6, 80);

  const checkInNote = String(item.note || item.reason || item.checkInNote || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);

  return {
    id: `base-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 5)}`,
    name,
    price,
    category,
    trigger,
    hoursWorked: 0,
    outcome: 'bought',
    resolvedAt: Date.now() - 45 * 86400 * 1000 - index * 1000,
    isBaselineSeed: true,
    regretRating,
    regretRatedAt: Date.now(),
    checkInUsage,
    checkInReasons,
    checkInNote
  };
}

function tryExtractJsonObject(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return null;

  // 1. Prefer fenced ```json ... ``` blocks first
  const fenceMatches = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
  for (const match of fenceMatches) {
    const candidate = (match[1] || '').trim();
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        const parsed = JSON.parse(candidate.slice(start, end + 1));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed;
        }
      } catch {
        // continue checking other blocks
      }
    }
  }

  // 2. Fallback to outermost { ... } in the raw text
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(text.slice(start, end + 1));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      return null;
    }
  }

  return null;
}

export function parseExternalProfileInput(rawText) {
  const cleaned = String(rawText || '').trim();
  if (!cleaned) {
    return { ok: false, error: 'Paste a JSON block or plain-text summary first.' };
  }

  const parsed = tryExtractJsonObject(cleaned);
  if (parsed) {
    const hasRecognizedKey = [
      'personalTriggers',
      'triggers',
      'dangerZones',
      'regretPatterns',
      'regretReasons',
      'worthItTraits',
      'personalRules',
      'rules',
      'aiBaselineSummary',
      'summary',
      'pastPurchases',
      'baselinePurchases'
    ].some((k) => k in parsed);

    if (hasRecognizedKey) {
      const profile = normalizeProfile({
        personalTriggers: parsed.personalTriggers ?? parsed.triggers ?? [],
        dangerZones: parsed.dangerZones ?? [],
        regretPatterns: parsed.regretPatterns ?? parsed.regretReasons ?? [],
        worthItTraits: parsed.worthItTraits ?? [],
        personalRules: parsed.personalRules ?? parsed.rules ?? [],
        aiBaselineSummary:
          typeof parsed.aiBaselineSummary === 'string'
            ? parsed.aiBaselineSummary
            : typeof parsed.summary === 'string'
              ? parsed.summary
              : '',
        learnedTakeaways: parsed.learnedTakeaways ?? []
      });

      const rawPast = Array.isArray(parsed.pastPurchases)
        ? parsed.pastPurchases
        : Array.isArray(parsed.baselinePurchases)
          ? parsed.baselinePurchases
          : [];
      const pastPurchases = rawPast
        .map((item, idx) => normalizeImportedPastPurchase(item, idx))
        .filter(Boolean)
        .slice(0, 30);

      const totalFields =
        profile.personalTriggers.length +
        profile.dangerZones.length +
        profile.regretPatterns.length +
        profile.worthItTraits.length +
        profile.personalRules.length +
        (profile.aiBaselineSummary ? 1 : 0) +
        pastPurchases.length;

      if (totalFields > 0) {
        return {
          ok: true,
          mode: 'json',
          profile,
          pastPurchases
        };
      }
    }
  }

  // Fallback: treat pasted text as a plain-text summary for aiBaselineSummary
  return {
    ok: true,
    mode: 'text',
    profile: normalizeProfile({
      aiBaselineSummary: cleaned.slice(0, 2000)
    }),
    pastPurchases: []
  };
}

export function buildExternalAuditPrompt(mode = 'orders', { currency = '£' } = {}) {
  const validCats = CATEGORIES.join(', ');
  const jsonTemplate = `{
  "personalTriggers": ["e.g. Late-night scrolling", "e.g. Post-work stress"],
  "dangerZones": ["e.g. Amazon after 10pm", "e.g. TikTok Shop"],
  "regretPatterns": ["e.g. Bought for a fantasy version of myself", "e.g. Novelty wore off within a week"],
  "worthItTraits": ["e.g. Replaced something broken", "e.g. Used weekly for 6+ months"],
  "personalRules": ["e.g. No clothes shopping after 9pm", "e.g. Wait 7 days on any hobby gear"],
  "aiBaselineSummary": "2-4 crisp sentences summarizing my impulse patterns, biggest regret blind spots, and what actually makes a purchase worth it for me.",
  "pastPurchases": [
    {
      "name": "Short item name",
      "price": 45,
      "category": "Kitchen & Home",
      "trigger": "fomo",
      "regretRating": "regret",
      "usage": "rarely",
      "reasons": ["Novelty wore off", "Too annoying to use/clean"],
      "note": "Short 1-sentence lesson"
    }
  ]
}`;

  const sharedRules = `Valid categories for pastPurchases: ${validCats}.
Valid trigger IDs: boredom, stress, fomo, aesthetic, problem.
Valid regretRating values: regret, meh, worth_it.
Valid usage values: never, rarely, occasionally, regularly, daily.
Keep all prices in ${currency} as plain numbers (no symbols). Include up to 10 of my most telling past regrets AND best worth-it purchases in "pastPurchases".
When we finish, output ONLY a single fenced \`\`\`json\`\`\` block matching this exact schema so I can paste it straight into my impulse-control app ("Hold On."):

\`\`\`json
${jsonTemplate}
\`\`\``;

  if (mode === 'interview') {
    return `I'm building my personal spending & impulse-control baseline for my app ("Hold On.").
Please interview me to uncover my shopping triggers, high-risk danger zones (apps/stores/times of day), why I tend to regret purchases, and what actually makes a purchase worth it for me.

How to run this:
1. Ask me 1–2 short, sharp questions at a time (6–8 questions total) covering:
   - My top 3–5 regrettable purchases from the last year and why they disappointed me
   - My 2–3 best "worth it" purchases and what made them different
   - When/where/in what mood I tend to impulse shop
   - Excuses I tell myself that usually backfire
   - 2–4 practical personal guardrails/rules I want enforced next time I'm tempted
2. Don't lecture or shame me—be perceptive, honest, and concise.
3. Once you have enough signal, synthesize everything and give me the final JSON block below.

${sharedRules}

Start by asking your first 1–2 questions.`;
  }

  return `I'm going to share past purchase history (order lists, email receipts, or a spending log) so you can build my personal impulse-control baseline for my app ("Hold On.").

Your job:
1. Analyze the purchases I share for recurring categories, price patterns, likely triggers, and danger zones (stores/apps/times).
2. Ask me 3–4 quick follow-up questions about which specific items turned out to be regrets vs. genuinely worth it, and why—don't guess blindly on regret if it's unclear.
3. Once I answer, distill my real patterns, personal anti-regret rules, and a concise coaching summary.

${sharedRules}

Ready—ask me to paste my order history (or tell me what format works best for you).`;
}
