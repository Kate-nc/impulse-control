import { describe, expect, it } from 'vitest';
import {
  buildRealityCheckPrompt,
  extractGeminiErrorInfo,
  extractGeminiResponseText,
  findOwnedInventoryMatches,
  generateFallbackVerdict,
  normalizeAiVerdict,
  parseAiJsonResponse
} from '../src/api/gemini.js';
import {
  computeHistoryInsights,
  computeMonthlySpend,
  computeSkipStreak,
  getPendingRegretCheckIns,
  mergeBackupData
} from '../src/utils/analytics.js';
import { formatCountdown, formatHours, formatMoney, normalizeSafeUrl } from '../src/utils/format.js';

describe('format helpers', () => {
  it('formats whole and fractional currency values cleanly', () => {
    expect(formatMoney(45, '£')).toBe('£45');
    expect(formatMoney(9.99, '£')).toBe('£9.99');
    expect(formatMoney(0.49, '$')).toBe('$0.49');
  });

  it('formats hours worked cleanly', () => {
    expect(formatHours(0)).toBe('0 mins');
    expect(formatHours(0.5)).toBe('30 mins');
    expect(formatHours(2)).toBe('2 hrs');
    expect(formatHours(2.25)).toBe('2h 15m');
  });

  it('formats countdowns and ready state', () => {
    expect(formatCountdown(0)).toBe('Ready to decide!');
    expect(formatCountdown(-5000)).toBe('Ready to decide!');
    expect(formatCountdown(90 * 1000)).toBe('00h 01m 30s');
    expect(formatCountdown(26 * 3600 * 1000)).toBe('1d 2h 0m');
  });

  it('normalizes safe URLs and rejects unsafe schemes', () => {
    expect(normalizeSafeUrl('https://example.com/item')).toBe('https://example.com/item');
    expect(normalizeSafeUrl('example.com/item')).toBe('https://example.com/item');
    expect(normalizeSafeUrl('javascript:alert(1)')).toBe('');
    expect(normalizeSafeUrl('')).toBe('');
  });
});

describe('Gemini response and error parsing', () => {
  it('parses fenced or raw JSON responses', () => {
    const raw = '```json\n{"headline":"Hold off","realityCheck":"Wait"}\n```';
    expect(parseAiJsonResponse(raw)).toEqual({ headline: 'Hold off', realityCheck: 'Wait' });
  });

  it('ignores thought parts when extracting Gemini response text', () => {
    const payload = {
      candidates: [
        {
          content: {
            parts: [
              { thought: true, text: 'internal reasoning...' },
              { text: '{"headline":"Skip it"}' }
            ]
          }
        }
      ]
    };
    expect(extractGeminiResponseText(payload)).toBe('{"headline":"Skip it"}');
  });

  it('extracts structured HTTP error hints', () => {
    const body = JSON.stringify({ error: { message: 'Model not found', status: 'NOT_FOUND' } });
    const info = extractGeminiErrorInfo(404, body, 'gemini-old');
    expect(info.status).toBe(404);
    expect(info.message).toBe('Model not found');
    expect(info.hint).toContain('Detect Available Models');
  });

  it('builds a structured prompt with split inventory, cooling-off context, and excuse', () => {
    const prompt = buildRealityCheckPrompt({
      snapshot: {
        name: 'Ceramic pour-over coffee set',
        price: 68,
        category: 'Kitchen & Home',
        trigger: 'aesthetic',
        note: 'Matches my kitchen vibe',
        estimatedUses: 0,
        hoursWorked: 3.4,
        currency: '£'
      },
      hourlyWage: 20,
      bluntness: 'playful',
      inventory: [
        { name: 'French press', category: 'Kitchen & Home' },
        { name: 'Reusable water bottle', category: 'Everyday Carry' }
      ],
      coolingList: [{ name: 'Electric milk frother', price: 35, category: 'Kitchen & Home' }],
      goalName: 'Japan Trip',
      goalTarget: 2000,
      monthlyBudget: 100,
      insights: {
        thisMonthSpent: 20,
        skipStreak: 3,
        categoryRegrets: ['Waffle Maker'],
        categoryWorthIts: ['Cast iron skillet'],
        triggerStats: { id: 'aesthetic', label: 'Aesthetic envy', count: 4, boughtCount: 2, regretCount: 1 }
      }
    });

    expect(prompt).toContain('Same category (Kitchen & Home):\n- French press');
    expect(prompt).toContain('Other categories');
    expect(prompt).toContain('- Reusable water bottle (Everyday Carry)');
    expect(prompt).toContain('Same-category items already in Cooling-Off: Electric milk frother (£35)');
    expect(prompt).toContain('User\'s excuse/note: "Matches my kitchen vibe"');
    expect(prompt).toContain('rated WORTH IT: Cast iron skillet');
    expect(prompt).toContain('ONLY mention work hours in "realityCheck"');
  });

  it('normalizes AI verdicts safely and clears inventoryPrompt when ownedMatches exist', () => {
    const normalized = normalizeAiVerdict(
      {
        verdictTier: 'invalid_tier',
        recommendedPauseHours: 999,
        headline: 'Park it first',
        realityCheck: 'Give it a few days.',
        ownedMatches: [{ item: 'French press', howToUse: 'Makes coffee already.' }],
        inventoryPrompt: 'Should be cleared because ownedMatches is non-empty',
        freeAlternatives: ['Restyle your counter'],
        triggerAction: 'Make coffee phone-free tomorrow.',
        thirtyDayForecast: 'Still using your French press.'
      },
      { hoursWorked: 2, trigger: 'aesthetic' }
    );

    expect(normalized.verdictTier).toBe('pause');
    expect(normalized.recommendedPauseHours).toBe(72);
    expect(normalized.ownedMatches).toEqual([{ item: 'French press', howToUse: 'Makes coffee already.' }]);
    expect(normalized.inventoryPrompt).toBe('');

    // Drops hallucinated ownedMatches not present in user's inventory and falls back to category inventoryPrompt
    const filtered = normalizeAiVerdict(
      {
        verdictTier: 'pause',
        recommendedPauseHours: null,
        headline: 'Hold off',
        realityCheck: 'Think twice.',
        ownedMatches: [{ item: 'Imaginary espresso machine', howToUse: 'Use it' }],
        inventoryPrompt: ''
      },
      { category: 'Tech & Desk', hoursWorked: 6, trigger: 'boredom' },
      [{ name: 'Laptop', category: 'Tech & Desk' }]
    );
    expect(filtered.recommendedPauseHours).toBe(168);
    expect(filtered.ownedMatches).toEqual([]);
    expect(filtered.inventoryPrompt).toContain('mouse');
  });

  it('matches genuine functional inventory overlaps without substring false positives', () => {
    const coffeeMatches = findOwnedInventoryMatches('Ceramic pour-over coffee dripper', 'Kitchen & Home', [
      { name: 'French press', category: 'Kitchen & Home' },
      { name: 'Electric kettle', category: 'Kitchen & Home' },
      { name: 'Baking sheet', category: 'Kitchen & Home' }
    ]);
    expect(coffeeMatches.map((m) => m.item)).toEqual(['French press', 'Electric kettle']);

    const mouseMatches = findOwnedInventoryMatches('Ergonomic vertical mouse', 'Tech & Desk', [
      { name: 'Laptop', category: 'Tech & Desk' },
      { name: 'Desk lamp', category: 'Tech & Desk' },
      { name: 'USB-C hub', category: 'Tech & Desk' }
    ]);
    expect(mouseMatches).toEqual([]);

    const chargerMatches = findOwnedInventoryMatches('Replacement laptop charger', 'Tech & Desk', [
      { name: 'Portable power bank', category: 'Tech & Desk' }
    ]);
    expect(chargerMatches).toEqual([]);

    // Ensure short cluster terms ('book', 'pan', 'coat', 'pen') do not substring-match unrelated words
    expect(
      findOwnedInventoryMatches('MacBook Pro stand', 'Tech & Desk', [
        { name: 'Unread books stack', category: 'Books & Media' }
      ])
    ).toEqual([]);
    expect(
      findOwnedInventoryMatches('Cargo pants', 'Wardrobe & Shoes', [
        { name: 'Cast iron skillet', category: 'Kitchen & Home' },
        { name: 'Soap dispenser', category: 'Kitchen & Home' },
        { name: 'Notebook & pens', category: 'Everyday Carry' }
      ])
    ).toEqual([]);
    expect(
      findOwnedInventoryMatches('Non-stick coated frying pan', 'Kitchen & Home', [
        { name: 'Wool coat', category: 'Wardrobe & Shoes' }
      ])
    ).toEqual([]);
  });

  it('returns Strong Skip with top-2 prioritized signals and cooling-off awareness in offline mode', () => {
    const verdict = generateFallbackVerdict({
      item: 'Luxury Mug',
      price: 50,
      category: 'Kitchen & Home',
      trigger: 'fomo',
      hoursWorked: 2.5,
      currency: '£',
      bluntness: 'playful',
      inventory: [],
      coolingList: [{ name: 'Milk Frother', price: 35, category: 'Kitchen & Home' }],
      goalName: 'Japan Trip',
      goalTarget: 1000,
      estimatedUses: 10,
      monthlyBudget: 100,
      thisMonthSpent: 70,
      skipStreak: 3,
      categoryRegrets: ['Waffle Maker']
    });

    expect(verdict.verdictTier).toBe('skip');
    expect(verdict.recommendedPauseHours).toBe(168);
    expect(verdict.realityCheck).toContain('£20 over');
    expect(verdict.realityCheck).toContain('Milk Frother');
    // Keeps realityCheck concise by capping appended signals to top 2
    expect(verdict.realityCheck).not.toContain('3-impulse skip streak');
    expect(verdict.ownedMatches).toEqual([]);
    expect(verdict.inventoryPrompt.length).toBeGreaterThan(10);
  });

  it('defaults non-urgent real problems without duplicates to Pause and urgent replacements to Reasonable', () => {
    const pauseVerdict = generateFallbackVerdict({
      item: 'Ergonomic vertical mouse',
      price: 85,
      category: 'Tech & Desk',
      trigger: 'problem',
      note: 'Wrist has been aching slightly after long workdays',
      hoursWorked: 4.25,
      currency: '£',
      bluntness: 'playful',
      inventory: [{ name: 'Desk lamp', category: 'Tech & Desk' }],
      monthlyBudget: 120,
      thisMonthSpent: 20
    });
    expect(pauseVerdict.verdictTier).toBe('pause');
    expect(pauseVerdict.recommendedPauseHours).toBe(72);
    expect(pauseVerdict.ownedMatches).toEqual([]);
    expect(pauseVerdict.inventoryPrompt).toContain('mouse');

    const urgentVerdict = generateFallbackVerdict({
      item: 'Replacement laptop charger',
      price: 28,
      category: 'Tech & Desk',
      trigger: 'problem',
      note: 'My charger cable frayed and died, need for work tomorrow',
      hoursWorked: 1.4,
      currency: '£',
      bluntness: 'playful',
      inventory: [{ name: 'Portable power bank', category: 'Tech & Desk' }],
      monthlyBudget: 120,
      thisMonthSpent: 20
    });
    expect(urgentVerdict.verdictTier).toBe('reasonable');
    expect(urgentVerdict.recommendedPauseHours).toBe(0);

    // Replacing a broken item that already exists in inventory should still be allowed as Reasonable
    const brokenOwnedVerdict = generateFallbackVerdict({
      item: 'Replacement laptop charger',
      price: 28,
      category: 'Tech & Desk',
      trigger: 'problem',
      note: 'My old charger frayed and stopped working',
      hoursWorked: 1.4,
      currency: '£',
      bluntness: 'playful',
      inventory: [{ name: 'Laptop charger', category: 'Tech & Desk' }],
      monthlyBudget: 120,
      thisMonthSpent: 20
    });
    expect(brokenOwnedVerdict.verdictTier).toBe('reasonable');
    expect(brokenOwnedVerdict.recommendedPauseHours).toBe(0);
    expect(brokenOwnedVerdict.ownedMatches[0].howToUse).toContain('repaired');
  });
});

describe('behavioral analytics and backup merge', () => {
  const now = new Date('2026-12-15T12:00:00Z').getTime();
  const day = 86400 * 1000;

  it('computes consecutive skip streaks from latest decision backward', () => {
    const history = [
      { id: '1', outcome: 'bought', resolvedAt: now - 5 * day },
      { id: '2', outcome: 'skipped', resolvedAt: now - 3 * day },
      { id: '3', outcome: 'skipped', resolvedAt: now - 1 * day }
    ];
    expect(computeSkipStreak(history)).toBe(2);
  });

  it('computes current-month bought spend only', () => {
    const history = [
      { id: '1', outcome: 'bought', price: 40, resolvedAt: new Date('2026-12-03T10:00:00Z').getTime() },
      { id: '2', outcome: 'skipped', price: 90, resolvedAt: new Date('2026-12-05T10:00:00Z').getTime() },
      { id: '3', outcome: 'bought', price: 60, resolvedAt: new Date('2026-11-20T10:00:00Z').getTime() }
    ];
    expect(computeMonthlySpend(history, now)).toBe(40);
  });

  it('detects bought items due for 30-day regret check-in', () => {
    const history = [
      { id: 'old-unrated', outcome: 'bought', resolvedAt: now - 35 * day },
      { id: 'old-rated', outcome: 'bought', regretRating: 'regret', resolvedAt: now - 40 * day },
      { id: 'recent', outcome: 'bought', resolvedAt: now - 10 * day },
      { id: 'old-skipped', outcome: 'skipped', resolvedAt: now - 45 * day }
    ];
    const pending = getPendingRegretCheckIns(history, now, 30);
    expect(pending.map((p) => p.id)).toEqual(['old-unrated']);
  });

  it('surfaces category regrets, worth-its, and trigger stats in history insights', () => {
    const history = [
      { id: '1', name: 'Gadget A', category: 'Tech & Desk', trigger: 'fomo', outcome: 'bought', regretRating: 'regret', price: 80, resolvedAt: now - 32 * day },
      { id: '2', name: 'Gadget B', category: 'Tech & Desk', trigger: 'fomo', outcome: 'skipped', price: 50, resolvedAt: now - 1 * day },
      { id: '3', name: 'USB-C Hub', category: 'Tech & Desk', trigger: 'problem', outcome: 'bought', regretRating: 'worth_it', price: 35, resolvedAt: now - 40 * day }
    ];
    const insights = computeHistoryInsights(history, 'Tech & Desk', now, 'problem');
    expect(insights.skipStreak).toBe(1);
    expect(insights.categoryRegrets).toEqual(['Gadget A']);
    expect(insights.categoryWorthIts).toEqual(['USB-C Hub']);
    expect(insights.topTrigger?.id).toBe('fomo');
    expect(insights.triggerStats?.id).toBe('problem');
    expect(insights.triggerStats?.boughtCount).toBe(1);
  });

  it('merges backups without duplicating existing records', () => {
    const prev = {
      inventory: [{ id: 'a', name: 'Yoga Mat', category: 'Hobbies & Fitness' }],
      coolingList: [{ id: 'c1', name: 'Lamp' }],
      history: [{ id: 'h1', name: 'Mug', resolvedAt: 100 }],
      settings: { currency: '£', hourlyWage: 20 }
    };
    const incoming = {
      inventory: [
        { id: 'b', name: 'yoga mat', category: 'Hobbies & Fitness' },
        { id: 'c', name: 'Blender', category: 'Kitchen & Home' }
      ],
      coolingList: [{ id: 'c1', name: 'Lamp' }, { id: 'c2', name: 'Shoes' }],
      history: [{ id: 'h1', name: 'Mug', resolvedAt: 100 }, { id: 'h2', name: 'Coat', resolvedAt: 200 }]
    };
    const merged = mergeBackupData(prev, incoming, 'merge', { currency: '£', hourlyWage: 20 });
    expect(merged.inventory.map((i) => i.name)).toEqual(['Yoga Mat', 'Blender']);
    expect(merged.coolingList.map((c) => c.id)).toEqual(['c1', 'c2']);
    expect(merged.history.map((h) => h.id)).toEqual(['h2', 'h1']);
  });
});
