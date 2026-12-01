import { describe, expect, it } from 'vitest';
import {
  extractGeminiErrorInfo,
  extractGeminiResponseText,
  generateFallbackVerdict,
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

  it('includes budget, streak, and regret context in offline fallback verdict', () => {
    const verdict = generateFallbackVerdict({
      item: 'Luxury Mug',
      price: 50,
      category: 'Kitchen & Home',
      trigger: 'fomo',
      hoursWorked: 2.5,
      currency: '£',
      bluntness: 'playful',
      inventory: [],
      goalName: 'Japan Trip',
      goalTarget: 1000,
      estimatedUses: 10,
      monthlyBudget: 100,
      thisMonthSpent: 70,
      skipStreak: 3,
      categoryRegrets: ['Waffle Maker']
    });
    expect(verdict.realityCheck).toContain('5.0%');
    expect(verdict.realityCheck).toContain('£20 over');
    expect(verdict.realityCheck).toContain('3-impulse skip streak');
    expect(verdict.realityCheck).toContain('Waffle Maker');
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

  it('surfaces category regrets and top trigger in history insights', () => {
    const history = [
      { id: '1', name: 'Gadget A', category: 'Tech & Desk', trigger: 'fomo', outcome: 'bought', regretRating: 'regret', price: 80, resolvedAt: now - 32 * day },
      { id: '2', name: 'Gadget B', category: 'Tech & Desk', trigger: 'fomo', outcome: 'skipped', price: 50, resolvedAt: now - 1 * day }
    ];
    const insights = computeHistoryInsights(history, 'Tech & Desk', now);
    expect(insights.skipStreak).toBe(1);
    expect(insights.categoryRegrets).toEqual(['Gadget A']);
    expect(insights.topTrigger?.id).toBe('fomo');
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
