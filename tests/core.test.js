import { describe, expect, it } from 'vitest';
import {
  buildAlternativesChatMessages,
  buildDebriefMessages,
  buildExternalAlternativesPrompt,
  buildInventorySuggestionMessages,
  buildProfileSummaryMessages,
  buildRealityCheckMessages,
  buildRealityCheckPrompt,
  detectExcusePattern,
  extractGeminiErrorInfo,
  extractGeminiResponseText,
  findOwnedInventoryMatches,
  generateFallbackVerdict,
  generateLocalInventorySuggestions,
  getSmartFreeAlternatives,
  getSmartInventoryPrompt,
  MAX_ALTERNATIVES_CHAT_TURNS,
  normalizeAiVerdict,
  normalizeAlternativesChatResponse,
  normalizeDebriefResponse,
  normalizeInventorySuggestions,
  parseAiJsonResponse
} from '../src/api/gemini.js';
import {
  callAnthropicMessages,
  extractAnthropicErrorInfo,
  extractAnthropicResponseText,
  fetchAvailableAnthropicModels
} from '../src/api/providers/anthropic.js';
import {
  getConfiguredProviders,
  migrateAppState,
  resolvePrimaryProvider,
  runProviderAlternativesChat,
  runProviderDebriefTurn,
  runProviderInventorySuggestions,
  runProviderProfileSummary,
  runProviderRealityCheck
} from '../src/api/aiClient.js';
import { DEFAULT_STATE } from '../src/data/catalog.js';
import {
  computeHistoryInsights,
  computeMonthlySpend,
  computeSkipStreak,
  getActionableRegretCheckIns,
  getPendingRegretCheckIns,
  getUpcomingRegretCheckIns,
  mergeBackupData
} from '../src/utils/analytics.js';
import { inferCategory } from '../src/utils/category.js';
import {
  buildThirtyDayCheckInIcs,
  formatCountdown,
  formatHours,
  formatMoney,
  formatReadyTime,
  formatWaitedDuration,
  normalizeSafeUrl
} from '../src/utils/format.js';
import {
  buildExternalAuditPrompt,
  mergeProfiles,
  parseExternalProfileInput
} from '../src/utils/profileImport.js';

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

  it('formats calm ready times for waiting items', () => {
    const base = new Date(2026, 11, 1, 10, 0, 0).getTime(); // Tue Dec 1, 2026 10:00 local
    expect(formatReadyTime(base - 1000, base)).toBe('ready to decide');
    expect(formatReadyTime(base + 40 * 60 * 1000, base)).toBe('ready in 40 min');
    expect(formatReadyTime(base + (59 * 60 + 30) * 1000, base)).toMatch(/^ready today, /);
    expect(formatReadyTime(base + (59 * 60 + 30) * 1000, base)).not.toContain('60 min');
    expect(formatReadyTime(base + 5 * 3600 * 1000, base)).toMatch(/^ready today, /);
    expect(formatReadyTime(base + 24 * 3600 * 1000, base)).toMatch(/^ready tomorrow, /);
    expect(formatReadyTime(base + 72 * 3600 * 1000, base)).toBe('ready Friday, 10am');
  });

  it('formats waited duration accurately including +24h extensions', () => {
    const addedAt = new Date(2026, 11, 1, 10, 0, 0).getTime();
    const hour = 3600 * 1000;
    expect(formatWaitedDuration({ addedAt, endsAt: addedAt + 24 * hour, durationHours: 24 })).toBe('1 day');
    expect(formatWaitedDuration({ addedAt, endsAt: addedAt + 96 * hour, durationHours: 72 })).toBe('4 days');
    expect(formatWaitedDuration({ addedAt, endsAt: addedAt + 192 * hour, durationHours: 168 })).toBe('8 days');
    expect(formatWaitedDuration({ durationHours: 12 })).toBe('12h');
  });

  it('normalizes safe URLs and rejects unsafe schemes', () => {
    expect(normalizeSafeUrl('https://example.com/item')).toBe('https://example.com/item');
    expect(normalizeSafeUrl('example.com/item')).toBe('https://example.com/item');
    expect(normalizeSafeUrl('javascript:alert(1)')).toBe('');
    expect(normalizeSafeUrl('')).toBe('');
  });
});

describe('category inference helper', () => {
  it('infers clear categories from item names using packs, associations, and clusters', () => {
    expect(inferCategory('linen shirt')).toBe('Wardrobe & Shoes');
    expect(inferCategory('Electric mug warmer')).toBe('Kitchen & Home');
    expect(inferCategory('3rd pair of beige loafers')).toBe('Wardrobe & Shoes');
    expect(inferCategory('Noise-cancelling earbuds')).toBe('Tech & Desk');
    expect(inferCategory('Desk lamp')).toBe('Tech & Desk');
    expect(inferCategory('Travel coffee mug')).toBe('Everyday Carry');
    expect(inferCategory('Vitamin C serum')).toBe('Beauty & Skincare');
    expect(inferCategory('Scented soy candle')).toBe('Home Decor');
    expect(inferCategory('Hardcover novel')).toBe('Books & Media');
    expect(inferCategory('Pilates yoga mat')).toBe('Hobbies & Fitness');
    expect(inferCategory('Leather wallet')).toBe('Everyday Carry');
    expect(inferCategory('MacBook Pro stand')).toBe('Tech & Desk');
    expect(inferCategory('Cargo pants')).toBe('Wardrobe & Shoes');
  });

  it('returns empty string for unknown, blank, or ambiguous names', () => {
    expect(inferCategory('')).toBe('');
    expect(inferCategory('   ')).toBe('');
    expect(inferCategory('Mystery gift voucher')).toBe('');
    expect(inferCategory('Something completely unknown')).toBe('');
    // Equal-weight tie across two distinct categories returns no guess
    expect(inferCategory('shirt mug')).toBe('');
    expect(inferCategory('dress serum')).toBe('');
  });

  it('handles empty category and trigger strings cleanly in computeHistoryInsights', () => {
    const now = new Date('2026-12-15T12:00:00Z').getTime();
    const history = [
      { id: '1', name: 'Gadget A', category: 'Tech & Desk', trigger: 'fomo', outcome: 'bought', regretRating: 'regret', price: 80, resolvedAt: now - 86400000 }
    ];
    const insights = computeHistoryInsights(history, '', now, '');
    expect(insights.categoryRegrets).toEqual([]);
    expect(insights.categoryWorthIts).toEqual([]);
    expect(insights.triggerStats).toBeNull();
    expect(insights.topTrigger?.id).toBe('fomo');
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
    expect(prompt).toContain('Same-category items already in Waiting: Electric milk frother (£35)');
    expect(prompt).toContain('User\'s excuse/note: "Matches my kitchen vibe"');
    expect(prompt).toContain('rated WORTH IT: Cast iron skillet');
    expect(prompt).toContain('ONLY mention work hours in "realityCheck"');
    expect(prompt).toContain('"matchType": "combo"');
    expect(prompt).toContain('job-to-be-done');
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
    expect(normalized.ownedMatches).toEqual([
      { item: 'French press', items: ['French press'], matchType: 'duplicate', howToUse: 'Makes coffee already.' }
    ]);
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

  it('verifies multi-item DIY combos all-or-nothing and canonicalizes bundled inventory names', () => {
    const inventory = [
      { name: 'Electric kettle', category: 'Kitchen & Home' },
      { name: 'Milk frother', category: 'Kitchen & Home' },
      { name: 'Notebook & pens', category: 'Everyday Carry' }
    ];

    const normalized = normalizeAiVerdict(
      {
        verdictTier: 'pause',
        recommendedPauseHours: 72,
        headline: 'Try your own setup first.',
        realityCheck: 'You already have the pieces.',
        ownedMatches: [
          {
            items: ['Electric kettle', 'Milk frother'],
            matchType: 'combo',
            howToUse: 'Brew coffee and froth warm milk for café-style lattes.'
          },
          {
            // Partially hallucinated combo must be dropped entirely
            items: ['Electric kettle', 'Espresso tamper'],
            matchType: 'combo',
            howToUse: 'Should be dropped because user does not own an espresso tamper.'
          },
          {
            // Split references to a bundled item canonicalize cleanly without duplicating badges
            items: ['Notebook', 'Pens'],
            matchType: 'combo',
            howToUse: 'Make your own spreads first.'
          }
        ]
      },
      { category: 'Kitchen & Home', hoursWorked: 3, trigger: 'aesthetic' },
      inventory
    );

    expect(normalized.ownedMatches).toEqual([
      {
        item: 'Electric kettle + Milk frother',
        items: ['Electric kettle', 'Milk frother'],
        matchType: 'combo',
        howToUse: 'Brew coffee and froth warm milk for café-style lattes.'
      },
      {
        item: 'Notebook & pens',
        items: ['Notebook & pens'],
        matchType: 'combo',
        howToUse: 'Make your own spreads first.'
      }
    ]);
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

  it('suggests multi-item DIY combos and repurposing alternatives in offline mode', () => {
    // Organiser urge with separate notebook + pens
    const organiserSeparate = findOwnedInventoryMatches('Weekly organiser', 'Tech & Desk', [
      { name: 'Dotted notebook', category: 'Everyday Carry' },
      { name: 'Gel pens', category: 'Everyday Carry' }
    ]);
    expect(organiserSeparate[0]).toMatchObject({
      item: 'Dotted notebook + Gel pens',
      items: ['Dotted notebook', 'Gel pens'],
      matchType: 'combo'
    });
    expect(organiserSeparate[0].howToUse.toLowerCase()).toContain('spread');

    // Organiser urge with bundled "Notebook & pens"
    const organiserBundled = findOwnedInventoryMatches('Daily organiser', 'Home Decor', [
      { name: 'Notebook & pens', category: 'Everyday Carry' }
    ]);
    expect(organiserBundled[0]).toMatchObject({
      item: 'Notebook & pens',
      items: ['Notebook & pens'],
      matchType: 'combo'
    });

    // Cable organiser should NOT trigger the paper spread recipe; it should suggest a pouch instead
    const cableOrg = findOwnedInventoryMatches('Cable organiser', 'Tech & Desk', [
      { name: 'Notebook & pens', category: 'Everyday Carry' },
      { name: 'Zippered tech/toiletry pouch', category: 'Everyday Carry' }
    ]);
    expect(cableOrg).toHaveLength(1);
    expect(cableOrg[0]).toMatchObject({
      item: 'Zippered tech/toiletry pouch',
      matchType: 'repurpose'
    });

    // Coffee machine urge with kettle + milk frother
    const coffeeCombo = findOwnedInventoryMatches('Espresso coffee machine', 'Kitchen & Home', [
      { name: 'Electric kettle', category: 'Kitchen & Home' },
      { name: 'Milk frother', category: 'Kitchen & Home' }
    ]);
    expect(coffeeCombo).toHaveLength(1);
    expect(coffeeCombo[0]).toMatchObject({
      item: 'Electric kettle + Milk frother',
      items: ['Electric kettle', 'Milk frother'],
      matchType: 'combo'
    });
    expect(coffeeCombo[0].howToUse.toLowerCase()).toContain('latte');

    // Full offline verdict weaves the combo into realityCheck and problem triggerAction
    const verdict = generateFallbackVerdict({
      item: 'Coffee machine',
      price: 180,
      category: 'Kitchen & Home',
      trigger: 'problem',
      hoursWorked: 9,
      currency: '£',
      bluntness: 'playful',
      inventory: [
        { name: 'Electric kettle', category: 'Kitchen & Home' },
        { name: 'Milk frother', category: 'Kitchen & Home' }
      ]
    });
    expect(verdict.ownedMatches[0].matchType).toBe('combo');
    expect(verdict.realityCheck).toContain('Electric kettle + Milk frother');
    expect(verdict.triggerAction).toContain('Electric kettle + Milk frother');

    // Additional everyday recipes (laptop stand, veggie chopper, mug warmer)
    expect(
      findOwnedInventoryMatches('Laptop stand', 'Tech & Desk', [
        { name: 'Unread books stack', category: 'Books & Media' }
      ])[0]
    ).toMatchObject({ item: 'Unread books stack', matchType: 'repurpose' });

    expect(
      findOwnedInventoryMatches('Electric veggie chopper', 'Kitchen & Home', [
        { name: "Chef's knife", category: 'Kitchen & Home' },
        { name: 'Wooden cutting board', category: 'Kitchen & Home' }
      ])[0]
    ).toMatchObject({
      item: "Chef's knife + Wooden cutting board",
      items: ["Chef's knife", 'Wooden cutting board'],
      matchType: 'combo'
    });

    expect(
      findOwnedInventoryMatches('Electric mug warmer', 'Kitchen & Home', [
        { name: 'Travel coffee mug', category: 'Everyday Carry' }
      ])[0]
    ).toMatchObject({ item: 'Travel coffee mug', matchType: 'repurpose' });

    expect(
      findOwnedInventoryMatches('Air fryer', 'Kitchen & Home', [
        { name: 'Baking sheet', category: 'Kitchen & Home' },
        { name: 'Wire rack', category: 'Kitchen & Home' }
      ])[0]
    ).toMatchObject({
      item: 'Baking sheet + Wire rack',
      items: ['Baking sheet', 'Wire rack'],
      matchType: 'combo'
    });

    expect(
      findOwnedInventoryMatches('Rice cooker', 'Kitchen & Home', [
        { name: 'Dutch oven', category: 'Kitchen & Home' }
      ])[0]
    ).toMatchObject({ item: 'Dutch oven', matchType: 'repurpose' });

    expect(
      findOwnedInventoryMatches('Sunset mood lamp', 'Home Decor', [
        { name: 'Desk lamp', category: 'Tech & Desk' },
        { name: 'Scented candles', category: 'Home Decor' }
      ])[0]
    ).toMatchObject({
      item: 'Desk lamp + Scented candles',
      items: ['Desk lamp', 'Scented candles'],
      matchType: 'combo'
    });

    expect(
      findOwnedInventoryMatches('Cashmere sweater', 'Wardrobe & Shoes', [
        { name: 'Fabric shaver', category: 'Wardrobe & Shoes' },
        { name: 'Lint roller', category: 'Wardrobe & Shoes' }
      ])[0]
    ).toMatchObject({
      item: 'Fabric shaver + Lint roller',
      items: ['Fabric shaver', 'Lint roller'],
      matchType: 'combo'
    });

    // Multi-word plural matching (Packing cubes + Mesh laundry bags, Resistance bands, Glass food containers)
    expect(
      findOwnedInventoryMatches('Packing cubes', 'Everyday Carry', [
        { name: 'Mesh laundry bags', category: 'Kitchen & Home' }
      ])[0]
    ).toMatchObject({ item: 'Mesh laundry bags', matchType: 'repurpose' });

    expect(
      findOwnedInventoryMatches('Home pilates kit', 'Hobbies & Fitness', [
        { name: 'Yoga mat', category: 'Hobbies & Fitness' },
        { name: 'Resistance bands', category: 'Hobbies & Fitness' }
      ])[0]
    ).toMatchObject({
      item: 'Yoga mat + Resistance bands',
      items: ['Yoga mat', 'Resistance bands'],
      matchType: 'combo'
    });

    expect(
      findOwnedInventoryMatches('Drawer dividers', 'Home Decor', [
        { name: 'Glass food containers', category: 'Kitchen & Home' }
      ])[0]
    ).toMatchObject({ item: 'Glass food containers', matchType: 'repurpose' });

    // Non-knit coats should not trigger fabric shaver recipe
    expect(
      findOwnedInventoryMatches('Trench coat', 'Wardrobe & Shoes', [
        { name: 'Fabric shaver', category: 'Wardrobe & Shoes' },
        { name: 'Lint roller', category: 'Wardrobe & Shoes' }
      ])
    ).toEqual([]);

    // Strong direct duplicates rank ahead of generic DIY repurpose recipes
    const exactAirFryer = findOwnedInventoryMatches('Air fryer', 'Kitchen & Home', [
      { name: 'Baking sheet', category: 'Kitchen & Home' },
      { name: 'Air fryer', category: 'Kitchen & Home' }
    ]);
    expect(exactAirFryer[0]).toMatchObject({ item: 'Air fryer', matchType: 'duplicate' });
    expect(exactAirFryer[1]).toMatchObject({ item: 'Baking sheet', matchType: 'repurpose' });

    // Bundled 2-slot item should not repeat its name awkwardly in howToUse
    const bundledAirFryer = findOwnedInventoryMatches('Air fryer', 'Kitchen & Home', [
      { name: 'Baking sheet & wire rack', category: 'Kitchen & Home' }
    ]);
    expect(bundledAirFryer[0].howToUse).not.toContain('on your Baking sheet & wire rack');

    // Broken replacement preserves DIY combo howToUse instead of telling user to repair their working kettle
    const brokenCoffeeVerdict = generateFallbackVerdict({
      item: 'Replacement coffee machine',
      price: 120,
      category: 'Kitchen & Home',
      trigger: 'problem',
      note: 'My old coffee machine broke',
      hoursWorked: 6,
      currency: '£',
      bluntness: 'playful',
      inventory: [
        { name: 'Electric kettle', category: 'Kitchen & Home' },
        { name: 'Milk frother', category: 'Kitchen & Home' }
      ]
    });
    expect(brokenCoffeeVerdict.ownedMatches[0].matchType).toBe('combo');
    expect(brokenCoffeeVerdict.ownedMatches[0].howToUse.toLowerCase()).toContain('latte');
    expect(brokenCoffeeVerdict.ownedMatches[0].howToUse.toLowerCase()).not.toContain('repaired');
  });

  it('handles singular/plural canonicalization, category decorators, deduplication, and rejects short-word hallucinations', () => {
    const inventory = [
      { name: 'Notebook & pens', category: 'Everyday Carry' },
      { name: 'Pot', category: 'Kitchen & Home' }
    ];

    const normalized = normalizeAiVerdict(
      {
        verdictTier: 'pause',
        recommendedPauseHours: 72,
        headline: 'Use what you have.',
        realityCheck: 'Try it first.',
        ownedMatches: [
          {
            // Singular "Pen" + trailing "(Everyday Carry)" decorator
            items: ['Notebook & pens (Everyday Carry)', 'Pen'],
            matchType: 'combo',
            howToUse: 'Draw weekly spreads first.'
          },
          {
            // Duplicate of the same canonical item set should be deduplicated
            items: ['your Notebook & pens'],
            matchType: 'repurpose',
            howToUse: 'Duplicate entry that should be dropped.'
          },
          {
            // Hallucinated "Instant Pot" must NOT falsely match owned "Pot"
            items: ['Instant Pot'],
            matchType: 'duplicate',
            howToUse: 'Should be rejected.'
          }
        ]
      },
      { category: 'Kitchen & Home', hoursWorked: 2, trigger: 'boredom' },
      inventory
    );

    expect(normalized.ownedMatches).toEqual([
      {
        item: 'Notebook & pens',
        items: ['Notebook & pens'],
        matchType: 'combo',
        howToUse: 'Draw weekly spreads first.'
      }
    ]);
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

describe('upgraded offline fallback excuse & sub-domain intelligence', () => {
  it('detects common impulse excuse patterns accurately', () => {
    expect(detectExcusePattern('Adding it to hit free shipping threshold', 'Scented Candle')).toBe('shipping');
    expect(detectExcusePattern('Saw it go viral on TikTok yesterday', 'LED Mirror')).toBe('social');
    expect(detectExcusePattern('It is 30% off until midnight!', 'Leather Bag')).toBe('sale');
    expect(detectExcusePattern('Had a rough week, I deserve to treat myself', 'Fancy Slippers')).toBe('comfort');
    expect(detectExcusePattern('Will help me finally start a better routine', 'Habit Planner')).toBe('aspiration');
    expect(detectExcusePattern('Birthday gift for my sister', 'Ceramic Vase')).toBe('gift');
    expect(detectExcusePattern('My old kettle stopped working', 'Electric Kettle')).toBe('broken');
  });

  it('produces excuse-aware reality checks, gift softening, and cross-category cooling-off pileup warnings', () => {
    const shippingVerdict = generateFallbackVerdict({
      item: 'Novelty Socks',
      price: 12,
      category: 'Wardrobe & Shoes',
      trigger: 'fomo',
      note: 'Need £10 more for free shipping',
      hoursWorked: 0.6,
      currency: '£',
      bluntness: 'playful'
    });
    expect(shippingVerdict.verdictTier).toBe('skip');
    expect(shippingVerdict.realityCheck).toContain('free shipping');

    const giftVerdict = generateFallbackVerdict({
      item: 'Silk Scarf',
      price: 25,
      category: 'Wardrobe & Shoes',
      trigger: 'fomo',
      note: 'Birthday gift for my mum',
      hoursWorked: 1.25,
      currency: '£',
      bluntness: 'playful'
    });
    expect(giftVerdict.verdictTier).toBe('pause');
    expect(giftVerdict.recommendedPauseHours).toBe(24);
    expect(giftVerdict.realityCheck.toLowerCase()).toContain('gift');

    const pileupVerdict = generateFallbackVerdict({
      item: 'Smart Plant Sensor',
      price: 35,
      category: 'Home Decor',
      trigger: 'boredom',
      hoursWorked: 1.75,
      currency: '£',
      bluntness: 'playful',
      coolingList: [
        { name: 'Mechanical Keyboard', price: 90, category: 'Tech & Desk' },
        { name: 'Running Shoes', price: 80, category: 'Hobbies & Fitness' },
        { name: 'Blender', price: 60, category: 'Kitchen & Home' }
      ]
    });
    expect(pileupVerdict.realityCheck).toContain('3 items (£230) waiting');
  });

  it('returns sub-domain tailored inventory prompts and free alternatives', () => {
    expect(getSmartInventoryPrompt('Espresso tamper', 'Kitchen & Home')).toContain('French press');
    expect(getSmartInventoryPrompt('Hair straightener', 'Beauty & Skincare')).toContain('haircare');
    expect(getSmartFreeAlternatives('Mechanical keyboard', 'Tech & Desk', '$')[0]).toContain('employer');
    expect(getSmartFreeAlternatives('Minimalist wall art', 'Home Decor', '$')[0]).toContain('$0');
  });
});

describe('Anthropic Claude provider & multi-provider failover', () => {
  it('migrates legacy Gemini single-key state cleanly into multi-provider format', () => {
    const migrated = migrateAppState(
      {
        apiKey: 'AIza-legacy-key',
        settings: { model: 'gemini-3.5-flash-lite', currency: '$' }
      },
      DEFAULT_STATE
    );
    expect(migrated.apiKeys.gemini).toBe('AIza-legacy-key');
    expect(migrated.apiKeys.anthropic).toBe('');
    expect(migrated.settings.aiProvider).toBe('gemini');
    expect(migrated.settings.models.gemini).toBe('gemini-3.5-flash-lite');
    expect(migrated.settings.models.anthropic).toBe(DEFAULT_STATE.settings.models.anthropic);
    expect(getConfiguredProviders(migrated.apiKeys)).toEqual(['gemini']);
    expect(resolvePrimaryProvider(migrated.settings, migrated.apiKeys)).toBe('gemini');
  });

  it('migrates settings.hourlyWageConfirmed and tolerates its absence in old backups', () => {
    expect(DEFAULT_STATE.settings.hourlyWageConfirmed).toBe(false);

    // Existing user with a custom wage is automatically confirmed so they are never asked
    const customWageMigrated = migrateAppState(
      { settings: { hourlyWage: 35, currency: '£' } },
      DEFAULT_STATE
    );
    expect(customWageMigrated.settings.hourlyWageConfirmed).toBe(true);
    expect(customWageMigrated.settings.hourlyWage).toBe(35);

    // Existing user still on default £20 with no flag remains unconfirmed
    const defaultWageMigrated = migrateAppState(
      { settings: { hourlyWage: 20, currency: '£' } },
      DEFAULT_STATE
    );
    expect(defaultWageMigrated.settings.hourlyWageConfirmed).toBe(false);

    // Explicit flag is respected even when wage is 20 (e.g. user skipped or confirmed £20)
    const explicitlyConfirmed = migrateAppState(
      { settings: { hourlyWage: 20, hourlyWageConfirmed: true } },
      DEFAULT_STATE
    );
    expect(explicitlyConfirmed.settings.hourlyWageConfirmed).toBe(true);

    // Old backup without hourlyWageConfirmed merges cleanly
    const mergedOldCustom = mergeBackupData(
      { ...DEFAULT_STATE },
      { settings: { hourlyWage: 42, currency: '$' } },
      'merge',
      DEFAULT_STATE.settings
    );
    expect(mergedOldCustom.settings.hourlyWage).toBe(42);
    expect(mergedOldCustom.settings.hourlyWageConfirmed).toBe(true);

    const mergedOldDefault = mergeBackupData(
      { ...DEFAULT_STATE, settings: { ...DEFAULT_STATE.settings, hourlyWageConfirmed: true } },
      { settings: { hourlyWage: 20, currency: '£' } },
      'replace',
      DEFAULT_STATE.settings
    );
    expect(mergedOldDefault.settings.hourlyWageConfirmed).toBe(true);
  });

  it('extracts Anthropic response text and maps provider-specific error hints', () => {
    const text = extractAnthropicResponseText({
      content: [
        { type: 'thinking', thinking: 'internal' },
        { type: 'text', text: '{"headline":"Pause first"}' }
      ]
    });
    expect(text).toBe('{"headline":"Pause first"}');

    const corsErr = extractAnthropicErrorInfo(
      403,
      JSON.stringify({ error: { type: 'permission_error', message: 'CORS requests are not allowed' } }),
      'claude-haiku-5-5'
    );
    expect(corsErr.hint).toContain('CORS');

    const overloadedErr = extractAnthropicErrorInfo(529, '{"error":{"message":"Overloaded"}}', 'claude-haiku-5-5');
    expect(overloadedErr.hint).toContain('overloaded');
  });

  it('sends required Anthropic direct-browser CORS headers for messages and models', async () => {
    const origFetch = globalThis.fetch;
    const captured = [];
    globalThis.fetch = async (url, init) => {
      captured.push({ url, init });
      if (url.includes('/v1/models')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [{ id: 'claude-haiku-5-5', display_name: 'Claude Haiku 5.5' }]
          })
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          model: 'claude-haiku-5-5',
          content: [{ type: 'text', text: '{"status":"ok"}' }]
        })
      };
    };

    try {
      const msgRes = await callAnthropicMessages({
        apiKey: 'sk-ant-test',
        model: 'claude-haiku-5-5',
        systemPrompt: 'Be concise',
        userPrompt: 'Check item'
      });
      expect(msgRes.model).toBe('claude-haiku-5-5');
      expect(captured[0].url).toBe('https://api.anthropic.com/v1/messages');
      expect(captured[0].init.headers['x-api-key']).toBe('sk-ant-test');
      expect(captured[0].init.headers['anthropic-dangerous-direct-browser-access']).toBe('true');
      expect(captured[0].init.headers['anthropic-version']).toBe('2023-06-01');
      const sentBody = JSON.parse(captured[0].init.body);
      expect(sentBody.system).toBe('Be concise');
      expect(sentBody.messages[0].content).toBe('Check item');

      const models = await fetchAvailableAnthropicModels('sk-ant-test');
      expect(models).toEqual([{ id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (claude-haiku-5-5)' }]);
      expect(captured[1].init.headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('auto-fails over from unavailable Gemini model to Claude when both keys are configured', async () => {
    const origFetch = globalThis.fetch;
    const calledUrls = [];
    const validVerdictJson = JSON.stringify({
      verdictTier: 'pause',
      recommendedPauseHours: 72,
      headline: 'Park it for 72h first.',
      realityCheck: 'Give the urge three days to fade.',
      ownedMatches: [],
      inventoryPrompt: 'Do you already own a spare mug?',
      freeAlternatives: ['Use what you have'],
      triggerAction: 'Close the tab for 10 minutes.',
      thirtyDayForecast: 'You will likely forget it.'
    });

    globalThis.fetch = async (url) => {
      calledUrls.push(url);
      if (url.includes('generativelanguage.googleapis.com')) {
        return {
          ok: false,
          status: 429,
          text: async () => JSON.stringify({ error: { message: 'Quota exceeded', status: 'RESOURCE_EXHAUSTED' } })
        };
      }
      if (url.includes('api.anthropic.com/v1/messages')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            model: 'claude-haiku-5-5',
            content: [{ type: 'text', text: validVerdictJson }]
          })
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    try {
      const snapshot = {
        name: 'Travel Mug',
        price: 30,
        category: 'Everyday Carry',
        trigger: 'boredom',
        note: '',
        estimatedUses: 0,
        hoursWorked: 1.5,
        currency: '£'
      };
      const promptMessages = buildRealityCheckMessages({
        snapshot,
        hourlyWage: 20,
        bluntness: 'playful'
      });

      const result = await runProviderRealityCheck({
        apiKeys: { gemini: 'AIza-test', anthropic: 'sk-ant-test' },
        settings: {
          aiProvider: 'gemini',
          models: { gemini: 'gemini-4-hydrogen', anthropic: 'claude-haiku-5-5' },
          autoFailover: true
        },
        promptMessages,
        snapshot,
        inventory: []
      });

      expect(result.ok).toBe(true);
      expect(result.providerUsed).toBe('anthropic');
      expect(result.modelUsed).toBe('claude-haiku-5-5');
      expect(result.failedOverFrom.provider).toBe('gemini');
      expect(result.attempts.length).toBe(2); // gemini primary + gemini backup before succeeding on claude
      expect(calledUrls.length).toBe(3);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('skips same-provider backup model on 401 auth error and immediately tries secondary provider', async () => {
    const origFetch = globalThis.fetch;
    const calledUrls = [];
    const validVerdictJson = JSON.stringify({
      verdictTier: 'skip',
      recommendedPauseHours: 72,
      headline: 'Skip it.',
      realityCheck: 'Boredom urge.',
      ownedMatches: [],
      inventoryPrompt: '',
      freeAlternatives: ['Wait'],
      triggerAction: 'Step away.',
      thirtyDayForecast: 'Forgotten.'
    });

    globalThis.fetch = async (url) => {
      calledUrls.push(url);
      if (url.includes('api.anthropic.com')) {
        return {
          ok: false,
          status: 401,
          text: async () => JSON.stringify({ error: { type: 'authentication_error', message: 'Invalid x-api-key' } })
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: validVerdictJson }] } }]
        })
      };
    };

    try {
      const snapshot = {
        name: 'Desk Lamp',
        price: 40,
        category: 'Home Decor',
        trigger: 'aesthetic',
        note: '',
        estimatedUses: 0,
        hoursWorked: 2,
        currency: '£'
      };
      const promptMessages = buildRealityCheckMessages({ snapshot, hourlyWage: 20, bluntness: 'playful' });

      const result = await runProviderRealityCheck({
        apiKeys: { anthropic: 'sk-ant-bad', gemini: 'AIza-good' },
        settings: {
          aiProvider: 'anthropic',
          models: { anthropic: 'claude-haiku-5-5', gemini: 'gemini-4-hydrogen' },
          autoFailover: true
        },
        promptMessages,
        snapshot,
        inventory: []
      });

      expect(result.ok).toBe(true);
      expect(result.providerUsed).toBe('gemini');
      // Only 1 call to Anthropic (did not retry backup Claude model on 401) + 1 call to Gemini
      expect(calledUrls.length).toBe(2);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

describe('Likely-Also-Owned suggestions (AI + offline fallback + dismissals)', () => {
  it('builds a grounded anti-upsell inventory suggestion prompt with dismissed and excluded lists', () => {
    const { systemPrompt, userPrompt } = buildInventorySuggestionMessages({
      inventory: [
        { name: 'Cast iron skillet', category: 'Kitchen & Home' },
        { name: 'Laptop', category: 'Tech & Desk' }
      ],
      dismissedNames: ['Milk frother'],
      excludeNames: ['Wooden cutting board'],
      count: 6
    });

    expect(systemPrompt).toContain('NEVER act like a shopping recommendation engine');
    expect(systemPrompt).toContain('Kitchen & Home');
    expect(userPrompt).toContain('Cast iron skillet (Kitchen & Home)');
    expect(userPrompt).toContain('DISMISSED');
    expect(userPrompt).toContain('Milk frother');
    expect(userPrompt).toContain('ALREADY SUGGESTED RECENTLY');
    expect(userPrompt).toContain('Wooden cutting board');
  });

  it('normalizes AI inventory suggestions and filters owned, dismissed, duplicate, and invalid categories', () => {
    const normalized = normalizeInventorySuggestions(
      {
        suggestions: [
          { name: 'Cast iron skillet', category: 'Kitchen & Home', reason: 'Already owned' },
          { name: 'Milk frother', category: 'Kitchen & Home', reason: 'User dismissed' },
          { name: 'Oven mitts', category: 'Kitchen & Home', reason: 'Pairs with skillet' },
          { name: 'oven mitts', category: 'Kitchen & Home', reason: 'Duplicate casing' },
          { name: 'Power strip', category: 'Invalid Category', reason: 'Common desk staple' }
        ]
      },
      {
        inventory: [{ name: 'Cast iron skillet', category: 'Kitchen & Home' }],
        dismissedNames: ['milk frother'],
        limit: 6
      }
    );

    expect(normalized).toEqual([
      { name: 'Oven mitts', category: 'Kitchen & Home', reason: 'Pairs with skillet' },
      { name: 'Power strip', category: 'Other', reason: 'Common desk staple' }
    ]);
  });

  it('generates offline suggestions, respects dismissals, and rotates to unseen items on refresh', () => {
    const inventory = [
      { name: 'Cast iron skillet', category: 'Kitchen & Home' },
      { name: 'Laptop', category: 'Tech & Desk' }
    ];

    const firstBatch = generateLocalInventorySuggestions({
      inventory,
      dismissedNames: ['Wooden cutting board'],
      limit: 6,
      seed: 0
    });

    expect(firstBatch.length).toBe(6);
    expect(firstBatch.some((s) => s.name === 'Wooden cutting board')).toBe(false);

    const secondBatch = generateLocalInventorySuggestions({
      inventory,
      dismissedNames: ['Wooden cutting board'],
      excludeNames: firstBatch.map((s) => s.name),
      limit: 6,
      seed: 1
    });

    expect(secondBatch.length).toBe(6);
    const firstNames = new Set(firstBatch.map((s) => s.name));
    // All items in the second batch should be fresh unseen items since the pool has plenty left
    expect(secondBatch.every((s) => !firstNames.has(s.name))).toBe(true);
    expect(secondBatch.some((s) => s.name === 'Wooden cutting board')).toBe(false);
    expect(generateLocalInventorySuggestions({ inventory: [] })).toEqual([]);
  });

  it('runs AI inventory suggestions with provider failover and filters dismissed items', async () => {
    const origFetch = globalThis.fetch;
    const validSuggestionsJson = JSON.stringify({
      suggestions: [
        { name: 'Oven mitts', category: 'Kitchen & Home', reason: 'Pairs with cast iron skillet' },
        { name: 'Milk frother', category: 'Kitchen & Home', reason: 'Should be filtered as dismissed' },
        { name: 'Power strip', category: 'Tech & Desk', reason: 'Standard desk staple' }
      ]
    });

    globalThis.fetch = async (url) => {
      if (url.includes('api.anthropic.com')) {
        return {
          ok: false,
          status: 401,
          text: async () => JSON.stringify({ error: { type: 'authentication_error', message: 'Bad key' } })
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: validSuggestionsJson }] } }]
        })
      };
    };

    try {
      const inventory = [{ name: 'Cast iron skillet', category: 'Kitchen & Home' }];
      const promptMessages = buildInventorySuggestionMessages({
        inventory,
        dismissedNames: ['Milk frother']
      });
      const result = await runProviderInventorySuggestions({
        apiKeys: { anthropic: 'sk-ant-bad', gemini: 'AIza-good' },
        settings: {
          aiProvider: 'anthropic',
          models: { anthropic: 'claude-haiku-5-5', gemini: 'gemini-4-hydrogen' },
          autoFailover: true
        },
        promptMessages,
        inventory,
        dismissedNames: ['Milk frother']
      });

      expect(result.ok).toBe(true);
      expect(result.providerUsed).toBe('gemini');
      expect(result.failedOverFrom.provider).toBe('anthropic');
      expect(result.suggestions.map((s) => s.name)).toEqual(['Oven mitts', 'Power strip']);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('starts with an empty default inventory while preserving existing users saved inventory on migration', () => {
    expect(DEFAULT_STATE.inventory).toEqual([]);
    expect(findOwnedInventoryMatches('Electric mug warmer', 'Kitchen & Home', DEFAULT_STATE.inventory)).toEqual([]);

    const existingSeeded = [
      { id: 'seed-1', name: 'Reusable water bottle', category: 'Everyday Carry', addedAt: 1000 },
      { id: 'seed-2', name: 'Notebook & pens', category: 'Everyday Carry', addedAt: 1000 }
    ];
    const migrated = migrateAppState({ inventory: existingSeeded }, DEFAULT_STATE);
    expect(migrated.inventory).toEqual(existingSeeded);
  });

  it('migrates and merges dismissedSuggestions cleanly across state versions and backups', () => {
    const migrated = migrateAppState({ apiKey: 'AIza-old', inventory: [] }, DEFAULT_STATE);
    expect(migrated.dismissedSuggestions).toEqual([]);

    const merged = mergeBackupData(
      { ...DEFAULT_STATE, dismissedSuggestions: ['Milk frother'] },
      { dismissedSuggestions: ['milk frother', 'Lint roller'] },
      'merge',
      DEFAULT_STATE.settings
    );
    expect(merged.dismissedSuggestions).toEqual(['Milk frother', 'Lint roller']);
  });
});

describe('Patterns profile, external AI handoff & baseline seed isolation', () => {
  it('parses fenced JSON from an external AI agent including baseline past purchases', () => {
    const pasted = `Here is your personalized baseline!
\`\`\`json
{
  "personalTriggers": ["Late-night scrolling", "Post-work stress"],
  "dangerZones": ["Amazon after 10pm", "TikTok Shop"],
  "regretPatterns": ["Novelty wore off within a week", "Too annoying to use or clean"],
  "worthItTraits": ["Used daily or weekly"],
  "personalRules": ["No clothes shopping after 9pm"],
  "aiBaselineSummary": "You impulse shop late at night to decompress after long workdays.",
  "pastPurchases": [
    {
      "name": "Electric juicer",
      "price": 85,
      "category": "Kitchen & Home",
      "trigger": "fomo",
      "regretRating": "regret",
      "usage": "rarely",
      "reasons": ["Too annoying to use/clean"],
      "note": "Used twice then shoved in a cupboard"
    }
  ]
}
\`\`\`
Hope this helps!`;

    const parsed = parseExternalProfileInput(pasted);
    expect(parsed.ok).toBe(true);
    expect(parsed.mode).toBe('json');
    expect(parsed.profile.personalTriggers).toEqual(['Late-night scrolling', 'Post-work stress']);
    expect(parsed.profile.dangerZones).toEqual(['Amazon after 10pm', 'TikTok Shop']);
    expect(parsed.profile.personalRules).toEqual(['No clothes shopping after 9pm']);
    expect(parsed.profile.aiBaselineSummary).toContain('impulse shop late at night');
    expect(parsed.pastPurchases).toHaveLength(1);
    expect(parsed.pastPurchases[0].isBaselineSeed).toBe(true);
    expect(parsed.pastPurchases[0].regretRating).toBe('regret');
    expect(parsed.pastPurchases[0].checkInUsage).toBe('rarely');
    expect(parsed.pastPurchases[0].checkInReasons).toEqual(['Too annoying to use/clean']);
  });

  it('gracefully imports plain-text external AI summaries without JSON', () => {
    const parsed = parseExternalProfileInput(
      'I usually buy hobby gear for a fantasy version of myself on Sunday nights.'
    );
    expect(parsed.ok).toBe(true);
    expect(parsed.mode).toBe('text');
    expect(parsed.profile.aiBaselineSummary).toContain('fantasy version of myself');
    expect(parsed.pastPurchases).toEqual([]);
  });

  it('generates tailored external AI prompts for both orders and interview modes', () => {
    const ordersPrompt = buildExternalAuditPrompt('orders', { currency: '$' });
    const interviewPrompt = buildExternalAuditPrompt('interview', { currency: '£' });
    expect(ordersPrompt).toContain('order lists');
    expect(ordersPrompt).toContain('prices in $');
    expect(interviewPrompt).toContain('6–8 questions');
    expect(interviewPrompt).toContain('"personalRules"');
  });

  it('merges and deduplicates profiles across backups and state migration', () => {
    const migrated = migrateAppState({ apiKey: 'AIza-old', inventory: [] }, DEFAULT_STATE);
    expect(migrated.profile.personalTriggers).toEqual([]);
    expect(migrated.profile.learnedTakeaways).toEqual([]);

    const mergedProfile = mergeProfiles(
      { personalTriggers: ['Late-night scrolling'], personalRules: ['Wait 7d on hobby gear'] },
      { personalTriggers: ['late-night scrolling', 'Payday splurge'], dangerZones: ['TikTok Shop'] },
      'merge'
    );
    expect(mergedProfile.personalTriggers).toEqual(['Late-night scrolling', 'Payday splurge']);
    expect(mergedProfile.dangerZones).toEqual(['TikTok Shop']);
    expect(mergedProfile.personalRules).toEqual(['Wait 7d on hobby gear']);

    const mergedBackup = mergeBackupData(
      { ...DEFAULT_STATE, profile: { ...DEFAULT_STATE.profile, personalTriggers: ['Late-night scrolling'] } },
      { profile: { personalTriggers: ['Payday splurge'], personalRules: ['No phone shopping in bed'] } },
      'merge',
      DEFAULT_STATE.settings
    );
    expect(mergedBackup.profile.personalTriggers).toEqual(['Late-night scrolling', 'Payday splurge']);
    expect(mergedBackup.profile.personalRules).toEqual(['No phone shopping in bed']);
  });

  it('isolates baseline seed purchases from monthly budget and skip streak while still feeding regret insights', () => {
    const now = new Date('2026-06-15T12:00:00Z').getTime();
    const history = [
      {
        id: 'live-skip-1',
        name: 'Fancy lamp',
        price: 50,
        category: 'Home Decor',
        trigger: 'aesthetic',
        outcome: 'skipped',
        resolvedAt: now - 1 * 86400 * 1000
      },
      {
        id: 'live-skip-2',
        name: 'Scented candle',
        price: 25,
        category: 'Home Decor',
        trigger: 'boredom',
        outcome: 'skipped',
        resolvedAt: now - 2 * 86400 * 1000
      },
      {
        id: 'base-regret-1',
        name: 'Electric juicer',
        price: 200,
        category: 'Kitchen & Home',
        trigger: 'fomo',
        outcome: 'bought',
        isBaselineSeed: true,
        regretRating: 'regret',
        checkInUsage: 'rarely',
        checkInReasons: ['Too annoying to use/clean'],
        checkInNote: 'Sat in the back of the cupboard',
        resolvedAt: now - 3 * 86400 * 1000
      }
    ];

    expect(computeMonthlySpend(history, now)).toBe(0);
    expect(computeSkipStreak(history)).toBe(2);
    expect(getPendingRegretCheckIns(history, now, 30)).toEqual([]);
    expect(getUpcomingRegretCheckIns(history, now, 30)).toEqual([]);

    const insights = computeHistoryInsights(history, 'Kitchen & Home', now, 'fomo');
    expect(insights.categoryRegrets).toEqual(['Electric juicer']);
    expect(insights.categoryRegretDetails[0].reasons).toEqual(['Too annoying to use/clean']);
    expect(insights.topRegretReasons).toEqual([{ reason: 'Too annoying to use/clean', count: 1 }]);
  });
});

describe('30-day accountability loop, soft gate snoozing, .ics reminders & AI debrief', () => {
  it('filters actionable vs snoozed overdue check-ins and computes upcoming check-ins', () => {
    const now = new Date('2026-06-15T12:00:00Z').getTime();
    const history = [
      {
        id: 'overdue-active',
        name: 'Bread maker',
        price: 110,
        category: 'Kitchen & Home',
        outcome: 'bought',
        resolvedAt: now - 35 * 86400 * 1000
      },
      {
        id: 'overdue-snoozed',
        name: 'Beige loafers',
        price: 75,
        category: 'Wardrobe & Shoes',
        outcome: 'bought',
        resolvedAt: now - 32 * 86400 * 1000,
        checkInSnoozedUntil: now + 12 * 3600 * 1000
      },
      {
        id: 'upcoming-item',
        name: 'Desk mat',
        price: 30,
        category: 'Tech & Desk',
        outcome: 'bought',
        resolvedAt: now - 10 * 86400 * 1000
      }
    ];

    expect(getPendingRegretCheckIns(history, now, 30).map((h) => h.id)).toEqual([
      'overdue-active',
      'overdue-snoozed'
    ]);
    expect(getActionableRegretCheckIns(history, now, 30).map((h) => h.id)).toEqual(['overdue-active']);
    // After snooze expires, both are actionable again
    expect(getActionableRegretCheckIns(history, now + 24 * 3600 * 1000, 30).map((h) => h.id)).toEqual([
      'overdue-active',
      'overdue-snoozed'
    ]);

    const upcoming = getUpcomingRegretCheckIns(history, now, 30);
    expect(upcoming).toHaveLength(1);
    expect(upcoming[0].id).toBe('upcoming-item');
    expect(upcoming[0].daysRemaining).toBe(20);
  });

  it('builds a valid Day-30 calendar reminder (.ics) with original excuse and forecast', () => {
    const ics = buildThirtyDayCheckInIcs(
      {
        id: 'hist-123',
        name: 'Electric mug warmer',
        price: 45,
        note: '20% off until midnight',
        estimatedUses: 100,
        thirtyDayForecast: 'Ends up unplugged behind your monitor.',
        resolvedAt: Date.now()
      },
      '£'
    );
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('Hold On. 30-Day Check-In: Electric mug warmer (£45)');
    expect(ics).toContain('20% off until midnight');
    expect(ics).toContain('Ends up unplugged behind your monitor.');
    expect(ics).toContain('END:VCALENDAR');
  });

  it('injects personal impulse profile and regret details into Live AI prompts and Offline fallback verdicts', () => {
    const profile = {
      personalTriggers: ['Late-night scrolling'],
      dangerZones: ['Amazon after 10pm'],
      regretPatterns: ['Bought for fantasy-self'],
      worthItTraits: ['Used daily'],
      personalRules: ['No kitchen gadgets over £40 without a 7-day wait'],
      aiBaselineSummary: 'Tends to buy aspirational kitchen gear when tired.',
      learnedTakeaways: [{ id: 'tk-1', text: 'Skip single-use kitchen appliances—cleanup kills the habit.' }]
    };

    const { userPrompt } = buildRealityCheckMessages({
      snapshot: {
        name: 'Pasta maker attachment',
        price: 75,
        category: 'Kitchen & Home',
        trigger: 'aesthetic',
        note: 'Found on Amazon late tonight',
        url: 'https://amazon.co.uk/pasta',
        estimatedUses: 4,
        hoursWorked: 3.75,
        currency: '£'
      },
      hourlyWage: 20,
      bluntness: 'playful',
      inventory: [],
      insights: {
        categoryRegretDetails: [
          { name: 'Electric juicer', price: 85, usage: '1–2 times', reasons: ['Too annoying to use/clean'], note: '' }
        ],
        topRegretReasons: [{ reason: 'Too annoying to use/clean', count: 2 }]
      },
      profile
    });

    expect(userPrompt).toContain("USER'S PERSONAL IMPULSE PROFILE & PATTERNS");
    expect(userPrompt).toContain('Amazon after 10pm');
    expect(userPrompt).toContain('No kitchen gadgets over £40 without a 7-day wait');
    expect(userPrompt).toContain('Skip single-use kitchen appliances');
    expect(userPrompt).toContain('Too annoying to use/clean');

    const offlineVerdict = generateFallbackVerdict({
      item: 'Kitchen pasta maker',
      price: 75,
      category: 'Kitchen & Home',
      trigger: 'aesthetic',
      note: 'Saw it on Amazon tonight',
      url: 'https://amazon.co.uk/pasta',
      hoursWorked: 3.75,
      currency: '£',
      bluntness: 'playful',
      inventory: [],
      profile
    });

    expect(offlineVerdict.verdictTier).toBe('skip');
    expect(offlineVerdict.realityCheck).toContain('No kitchen gadgets over £40 without a 7-day wait');
    expect(offlineVerdict.realityCheck).toContain('Amazon after 10pm');
  });

  it('runs multi-turn 30-day AI debriefs and normalizes takeaways & rules cleanly', async () => {
    const origFetch = globalThis.fetch;
    let capturedBody = null;
    globalThis.fetch = async (_url, init) => {
      capturedBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      reply: 'That makes sense—the sale countdown pushed you before testing the habit.',
                      suggestedTakeaway: 'Never buy aspirational hobby gear during a flash sale.',
                      suggestedRule: 'Wait 7 days on any hobby purchase',
                      suggestedRegretPattern: 'Sale countdown FOMO',
                      isReadyToWrap: true
                    })
                  }
                ]
              }
            }
          ]
        })
      };
    };

    try {
      const debriefMessages = buildDebriefMessages({
        entry: {
          name: 'Watercolor travel set',
          price: 48,
          category: 'Hobbies & Fitness',
          trigger: 'fomo',
          note: '30% off weekend sale',
          thirtyDayForecast: 'Sits unused once the weekend ends.',
          resolvedAt: Date.now() - 33 * 86400 * 1000
        },
        checkIn: {
          rating: 'regret',
          usageLabel: 'Never touched',
          reasons: ['Bought for fantasy-self'],
          note: 'Still sealed in box'
        },
        conversation: [
          { role: 'assistant', content: 'Was it the sale countdown or imagining weekend painting?' },
          { role: 'user', content: 'Mostly the 30% off timer—I felt like I had to grab it.' }
        ],
        currency: '£'
      });

      const result = await runProviderDebriefTurn({
        apiKeys: { gemini: 'AIza-test' },
        settings: { aiProvider: 'gemini', models: { gemini: 'gemini-4-hydrogen' }, autoFailover: false },
        debriefMessages
      });

      expect(result.ok).toBe(true);
      expect(result.debrief.suggestedTakeaway).toBe('Never buy aspirational hobby gear during a flash sale.');
      expect(result.debrief.suggestedRule).toBe('Wait 7 days on any hobby purchase');
      expect(result.debrief.suggestedRegretPattern).toBe('Sale countdown FOMO');
      // Gemini maps assistant role to 'model'
      expect(capturedBody.contents.some((c) => c.role === 'model')).toBe(true);
    } finally {
      globalThis.fetch = origFetch;
    }

    const fallbackNorm = normalizeDebriefResponse({});
    expect(fallbackNorm.reply.length).toBeGreaterThan(10);
    expect(fallbackNorm.suggestedTakeaway).toBe('');
  });

  it('synthesizes a personal coaching summary with runProviderProfileSummary', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              summary: 'You mostly regret late-night aesthetic gadgets, while daily essentials you research for weeks consistently pay off.'
            })
          }
        ]
      })
    });

    try {
      const summaryMessages = buildProfileSummaryMessages({
        profile: { personalTriggers: ['Late-night scrolling'], regretPatterns: ['Novelty wore off'] },
        ratedPurchases: [{ name: 'Mug warmer', price: 45, category: 'Kitchen & Home', regretRating: 'regret' }],
        currency: '£'
      });
      const result = await runProviderProfileSummary({
        apiKeys: { anthropic: 'sk-ant-test' },
        settings: { aiProvider: 'anthropic', models: { anthropic: 'claude-haiku-5-5' }, autoFailover: false },
        summaryMessages
      });
      expect(result.ok).toBe(true);
      expect(result.summary).toContain('late-night aesthetic gadgets');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('coalesces consecutive same-role messages in buildDebriefMessages after a retried turn', () => {
    const { messages } = buildDebriefMessages({
      entry: { name: 'Desk lamp', price: 40, category: 'Tech & Desk', trigger: 'aesthetic' },
      checkIn: { rating: 'regret', usageLabel: '1–2 times', reasons: ['Novelty wore off'] },
      conversation: [
        { role: 'assistant', content: 'What pulled you in?' },
        { role: 'user', content: 'First try that errored' },
        { role: 'user', content: 'Second retry reply' }
      ],
      currency: '£'
    });

    // Strict alternation: user -> assistant -> user
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(messages[2].content).toContain('First try that errored');
    expect(messages[2].content).toContain('Second retry reply');
  });

  it('avoids false-positive offline rule matches on generic stop-words like after or over', () => {
    const verdict = generateFallbackVerdict({
      item: 'Running socks',
      price: 18,
      category: 'Hobbies & Fitness',
      trigger: 'problem',
      note: 'Need fresh pairs after long runs over the weekend',
      hoursWorked: 0.9,
      currency: '£',
      bluntness: 'playful',
      inventory: [],
      profile: {
        personalRules: ['No clothes shopping after 9pm', 'Wait 7 days on gadgets over £40'],
        dangerZones: ['Phone in bed after 10pm']
      }
    });

    expect(verdict.realityCheck).not.toContain('No clothes shopping after 9pm');
    expect(verdict.realityCheck).not.toContain('Phone in bed after 10pm');
  });
});

describe('Alternatives deep-dive chat & external AI prompt handoff', () => {
  const sampleSnapshot = {
    name: 'Espresso machine',
    price: 220,
    category: 'Kitchen & Home',
    trigger: 'aesthetic',
    note: 'Want café lattes at home',
    currency: '£'
  };
  const sampleVerdict = {
    verdictTier: 'skip',
    headline: 'Skip the espresso machine—you already have brew gear.',
    realityCheck: 'Your kettle and French press already cover home coffee.',
    ownedMatches: [{ items: ['Electric kettle', 'French press'], matchType: 'combo', howToUse: 'Brew strong coffee and froth warm milk.' }],
    freeAlternatives: ['Borrow a Moka pot from a friend']
  };
  const sampleInventory = [
    { name: 'Electric kettle', category: 'Kitchen & Home' },
    { name: 'French press', category: 'Kitchen & Home' }
  ];

  it('builds strictly alternating multi-turn messages with de-influencing context and final-turn cap', () => {
    const { systemPrompt, messages } = buildAlternativesChatMessages({
      snapshot: sampleSnapshot,
      verdict: sampleVerdict,
      inventory: sampleInventory,
      profile: { personalRules: ['No kitchen appliances without a 7-day wait'] },
      conversation: [
        { role: 'user', content: 'Walk me through using my French press for milk foam.' },
        { role: 'assistant', content: 'Heat milk gently, pour into the press, and pump 15 times.' },
        { role: 'user', content: 'First constraint' },
        { role: 'user', content: 'Second constraint after retry' }
      ]
    });

    expect(systemPrompt).toContain('STRICT DE-INFLUENCING LADDER');
    expect(systemPrompt).toContain('No kitchen appliances without a 7-day wait');
    expect(systemPrompt).toContain('Electric kettle');
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(messages[2].content).toContain('First constraint');
    expect(messages[2].content).toContain('Second constraint after retry');

    // Final turn triggers wrap-up guidance
    const cappedConversation = [];
    for (let i = 0; i < MAX_ALTERNATIVES_CHAT_TURNS; i += 1) {
      cappedConversation.push({ role: 'user', content: `Turn ${i + 1}` });
      if (i < MAX_ALTERNATIVES_CHAT_TURNS - 1) {
        cappedConversation.push({ role: 'assistant', content: `Reply ${i + 1}` });
      }
    }
    const capped = buildAlternativesChatMessages({
      snapshot: sampleSnapshot,
      verdict: sampleVerdict,
      inventory: sampleInventory,
      conversation: cappedConversation
    });
    expect(capped.systemPrompt).toContain('ALWAYS TRUE on this final turn');
    expect(capped.messages[capped.messages.length - 1].content).toContain('Final follow-up turn');
  });

  it('filters already-owned items out of suggestedOwnedItems during response normalization', () => {
    const normalized = normalizeAlternativesChatResponse(
      {
        reply: 'Use your glass jar to shake warm milk for foam.',
        actionableStep: 'Try shaking warm milk in your mason jar tomorrow morning.',
        suggestedOwnedItems: ['French press', 'Mason jar', 'mason jar', 'Hand whisk'],
        nudgeBack: true
      },
      { inventory: sampleInventory }
    );

    expect(normalized.reply).toContain('glass jar');
    expect(normalized.actionableStep).toContain('mason jar');
    expect(normalized.suggestedOwnedItems).toEqual(['Mason jar', 'Hand whisk']);
    expect(normalized.nudgeBack).toBe(true);
  });

  it('does not prematurely trigger final-turn cap when retried user messages coalesce below the cap', () => {
    const conv = [
      { role: 'user', content: 'Turn 1' },
      { role: 'assistant', content: 'Reply 1' },
      { role: 'user', content: 'Turn 2' },
      { role: 'assistant', content: 'Reply 2' },
      { role: 'user', content: 'Turn 3' },
      { role: 'assistant', content: 'Reply 3' },
      { role: 'user', content: 'Turn 4 initial attempt' },
      { role: 'user', content: 'Turn 4 retry' }
    ];
    const { systemPrompt, messages } = buildAlternativesChatMessages({
      snapshot: sampleSnapshot,
      verdict: sampleVerdict,
      inventory: sampleInventory,
      conversation: conv
    });
    expect(messages.filter((m) => m.role === 'user')).toHaveLength(4);
    expect(systemPrompt).not.toContain('ALWAYS TRUE on this final turn');
  });

  it('coalesces before truncating so 4 completed replies plus multiple failed user submissions keep earlier constraints and still trigger final wrap-up', () => {
    const conv = [
      { role: 'user', content: 'Tiny kitchen constraint from turn 1' },
      { role: 'assistant', content: 'Reply 1' },
      { role: 'user', content: 'Turn 2' },
      { role: 'assistant', content: 'Reply 2' },
      { role: 'user', content: 'Turn 3' },
      { role: 'assistant', content: 'Reply 3' },
      { role: 'user', content: 'Turn 4' },
      { role: 'assistant', content: 'Reply 4' },
      { role: 'user', content: 'Turn 5 failed try 1' },
      { role: 'user', content: 'Turn 5 failed try 2' },
      { role: 'user', content: 'Turn 5 failed try 3' },
      { role: 'user', content: 'Turn 5 latest attempt' }
    ];
    const { systemPrompt, messages } = buildAlternativesChatMessages({
      snapshot: sampleSnapshot,
      verdict: sampleVerdict,
      inventory: sampleInventory,
      conversation: conv
    });

    expect(messages[0].content).toContain('Tiny kitchen constraint from turn 1');
    expect(messages.filter((m) => m.role === 'user')).toHaveLength(5);
    expect(systemPrompt).toContain('ALWAYS TRUE on this final turn');
    expect(messages[messages.length - 1].content).toContain('Final follow-up turn');
    expect(messages[messages.length - 1].content).toContain('Turn 5 latest attempt');
  });

  it('builds a tailored external AI alternatives prompt including focus, constraints, and prior workarounds', () => {
    const prompt = buildExternalAlternativesPrompt({
      snapshot: sampleSnapshot,
      verdict: sampleVerdict,
      inventory: sampleInventory,
      profile: { personalRules: ['No kitchen appliances without a 7-day wait'] },
      focus: 'Cheapest repairable or secondhand option',
      conversation: [
        { role: 'user', content: 'I only have a tiny counter and oat milk.' },
        {
          role: 'assistant',
          content: 'Shake warm oat milk in a jar.',
          actionableStep: 'Try shaking warm oat milk in a mason jar for 3 mornings.'
        }
      ]
    });

    expect(prompt).toContain('DO NOT act like a shopping assistant');
    expect(prompt).toContain('Cheapest repairable or secondhand option');
    expect(prompt).toContain('I only have a tiny counter and oat milk.');
    expect(prompt).toContain('WORKAROUNDS ALREADY DISCUSSED');
    expect(prompt).toContain('Try shaking warm oat milk in a mason jar for 3 mornings.');
    expect(prompt).toContain('Electric kettle');
    expect(prompt).toContain('No kitchen appliances without a 7-day wait');
  });

  it('runs alternatives deep-dive chat with multi-provider auto-failover', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      if (String(url).includes('anthropic.com')) {
        return {
          ok: false,
          status: 401,
          text: async () => JSON.stringify({ error: { type: 'authentication_error', message: 'Bad key' } })
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      reply: '1. Brew double-strength coffee in your French press. 2. Warm oat milk and shake in your mason jar.',
                      actionableStep: 'Test the French press + jar latte for 3 mornings.',
                      suggestedOwnedItems: ['Mason jar', 'Electric kettle'],
                      nudgeBack: false
                    })
                  }
                ]
              }
            }
          ]
        })
      };
    };

    try {
      const chatMessages = buildAlternativesChatMessages({
        snapshot: sampleSnapshot,
        verdict: sampleVerdict,
        inventory: sampleInventory,
        conversation: [{ role: 'user', content: 'I also have a mason jar—how do I make a latte?' }]
      });

      const result = await runProviderAlternativesChat({
        apiKeys: { anthropic: 'sk-ant-bad', gemini: 'AIza-good' },
        settings: {
          aiProvider: 'anthropic',
          models: { anthropic: 'claude-haiku-5-5', gemini: 'gemini-4-hydrogen' },
          autoFailover: true
        },
        chatMessages,
        inventory: sampleInventory
      });

      expect(result.ok).toBe(true);
      expect(result.providerUsed).toBe('gemini');
      expect(result.failedOverFrom.provider).toBe('anthropic');
      expect(result.response.actionableStep).toContain('3 mornings');
      expect(result.response.suggestedOwnedItems).toEqual(['Mason jar']);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});




