import { useMemo, useState } from 'react';
import { TRIGGERS } from '../data/catalog.js';
import { formatUsageLabel, REGRET_OPTIONS } from '../utils/analytics.js';
import { downloadThirtyDayCheckInIcs, formatMoney } from '../utils/format.js';
import { Icon } from './Icon.jsx';
import { RegretCheckInCard } from './RegretCheckInCard.jsx';

const TRIGGER_ICONS = {
  boredom: 'smartphone',
  stress: 'pulse',
  fomo: 'tag',
  aesthetic: 'star',
  problem: 'wrench'
};

export function StatsTab({
  history,
  allTimeSaved,
  currency,
  goalName,
  goalTarget,
  monthlyBudget,
  thisMonthSpent,
  skipStreak,
  pendingRegretCheckIns,
  upcomingRegretCheckIns = [],
  onOpenCheckIn,
  onDownloadThirtyDayReminder,
  onDeleteHistoryItem,
  onOpenPatterns
}) {
  const [range, setRange] = useState('all'); // 'all' | '30d' | '7d'

  const liveHistory = useMemo(
    () => (Array.isArray(history) ? history.filter((h) => !h.isBaselineSeed) : []),
    [history]
  );

  const filteredHistory = useMemo(() => {
    if (range === 'all') return liveHistory;
    const cutoff = Date.now() - (range === '7d' ? 7 : 30) * 86400 * 1000;
    return liveHistory.filter((h) => (h.resolvedAt || 0) >= cutoff);
  }, [liveHistory, range]);

  const topRegretReasons = useMemo(() => {
    const counts = new Map();
    for (const h of Array.isArray(history) ? history : []) {
      if (h.outcome !== 'bought') continue;
      if (h.regretRating !== 'regret' && h.regretRating !== 'meh') continue;
      for (const r of Array.isArray(h.checkInReasons) ? h.checkInReasons : []) {
        const cleaned = String(r || '').trim();
        if (!cleaned) continue;
        counts.set(cleaned, (counts.get(cleaned) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([reason, count]) => ({ reason, count }));
  }, [history]);

  const stats = useMemo(() => {
    const skipped = filteredHistory.filter((h) => h.outcome === 'skipped');
    const bought = filteredHistory.filter((h) => h.outcome === 'bought');
    const totalSaved = skipped.reduce((sum, h) => sum + (h.price || 0), 0);
    const totalSpent = bought.reduce((sum, h) => sum + (h.price || 0), 0);
    const hoursSaved = skipped.reduce((sum, h) => sum + (h.hoursWorked || 0), 0);
    const totalDecisions = skipped.length + bought.length;
    const winRate = totalDecisions > 0 ? Math.round((skipped.length / totalDecisions) * 100) : null;

    const byTrigger = TRIGGERS.map((t) => {
      const matching = filteredHistory.filter((h) => h.trigger === t.id);
      const skippedMatching = matching.filter((h) => h.outcome === 'skipped');
      const boughtMatching = matching.filter((h) => h.outcome === 'bought');
      const savedAmt = skippedMatching.reduce((s, h) => s + (h.price || 0), 0);
      const spentAmt = boughtMatching.reduce((s, h) => s + (h.price || 0), 0);
      const regretCount = boughtMatching.filter((h) => h.regretRating === 'regret').length;
      return {
        ...t,
        count: matching.length,
        savedAmt,
        spentAmt,
        regretCount
      };
    }).sort((a, b) => b.count - a.count);

    return {
      totalSaved,
      totalSpent,
      hoursSaved,
      defeatedCount: skipped.length,
      boughtCount: bought.length,
      totalDecisions,
      winRate,
      byTrigger
    };
  }, [filteredHistory]);

  const budgetPct = monthlyBudget > 0 ? Math.min(100, (thisMonthSpent / monthlyBudget) * 100) : 0;
  const budgetLeft = monthlyBudget > 0 ? monthlyBudget - thisMonthSpent : 0;

  return (
    <div className="space-y-5">
      {/* Header & Range Segmented Control */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h2 className="font-display text-[30px] sm:text-[34px] text-ink">Kept</h2>
          {skipStreak >= 2 && (
            <span
              style={{ backgroundColor: 'color-mix(in srgb, var(--leaf) 20%, var(--surface))' }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-leaf text-moss text-[14px] font-bold"
            >
              <Icon name="sprout" className="w-4 h-4" />
              <span>{skipStreak} streak</span>
            </span>
          )}
        </div>

        <div
          role="group"
          aria-label="Time range"
          className="inline-flex bg-surface p-1 rounded-[16px] border border-line-strong"
        >
          {[
            { id: '7d', label: '7 Days' },
            { id: '30d', label: '30 Days' },
            { id: 'all', label: 'All Time' }
          ].map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={range === r.id}
              onClick={() => setRange(r.id)}
              className={`min-h-[44px] px-3.5 py-2 rounded-[12px] text-[14px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                range === r.id
                  ? 'bg-moss text-moss-ink'
                  : 'text-soft hover:text-ink'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* 30-Day Accountability Check-In Banner (Overdue) */}
      <RegretCheckInCard items={pendingRegretCheckIns} currency={currency} onOpenCheckIn={onOpenCheckIn} />

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-moss text-moss-ink rounded-[20px] p-4 sm:p-5 space-y-1">
          <div className="text-[14px] font-bold opacity-90">Money kept</div>
          <div className="font-display text-[28px] sm:text-[32px] leading-none">
            {formatMoney(stats.totalSaved, currency)}
          </div>
          <div className="text-[13px] opacity-90 pt-0.5">{stats.defeatedCount} passed</div>
        </div>

        <div className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-1">
          <div className="text-[14px] font-bold text-soft">Spent anyway</div>
          <div className="font-display text-[28px] sm:text-[32px] leading-none text-ink">
            {formatMoney(stats.totalSpent, currency)}
          </div>
          <div className="text-[13px] text-soft pt-0.5">{stats.boughtCount} bought</div>
        </div>

        <div className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-1">
          <div className="text-[14px] font-bold text-soft">Life reclaimed</div>
          <div className="font-display text-[28px] sm:text-[32px] leading-none text-ink">
            {stats.hoursSaved.toFixed(1)}h
          </div>
          <div className="text-[13px] text-soft pt-0.5">hours not worked</div>
        </div>

        <div className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-1">
          <div className="text-[14px] font-bold text-soft">Win rate</div>
          <div className="font-display text-[28px] sm:text-[32px] leading-none text-ink">
            {stats.winRate === null ? '—' : `${stats.winRate}%`}
          </div>
          <div className="text-[13px] text-soft pt-0.5">
            {stats.totalDecisions} decision{stats.totalDecisions === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* Savings Goal Progress Card */}
      {goalName && goalTarget > 0 && (
        <div className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Icon name="target" className="w-5 h-5 text-moss shrink-0" />
              <span className="text-[16px] font-bold text-ink">Goal: {goalName}</span>
            </div>
            <span className="text-[14px] font-bold text-moss">
              {formatMoney(allTimeSaved, currency)} / {formatMoney(goalTarget, currency)} (
              {Math.min(100, Math.round((allTimeSaved / goalTarget) * 100))}%)
            </span>
          </div>
          <div className="w-full h-3 bg-line rounded-full overflow-hidden">
            <div
              className="h-full bg-leaf rounded-full transition-all"
              style={{ width: `${Math.min(100, (allTimeSaved / goalTarget) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Monthly Fun Money Budget Card */}
      {monthlyBudget > 0 && (
        <div
          className={`bg-surface rounded-[20px] border p-4 sm:p-5 space-y-2.5 ${
            budgetLeft < 0 ? 'border-clay' : 'border-line'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Icon
                name="piggy"
                className={`w-5 h-5 shrink-0 ${budgetLeft < 0 ? 'text-clay' : 'text-moss'}`}
              />
              <span className="text-[16px] font-bold text-ink">Monthly fun budget</span>
            </div>
            <span className={`text-[14px] font-bold ${budgetLeft < 0 ? 'text-clay' : 'text-soft'}`}>
              {formatMoney(thisMonthSpent, currency)} / {formatMoney(monthlyBudget, currency)} spent ·{' '}
              {budgetLeft < 0
                ? `${formatMoney(Math.abs(budgetLeft), currency)} over`
                : `${formatMoney(budgetLeft, currency)} left`}
            </span>
          </div>
          <div className="w-full h-3 bg-line rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                budgetLeft < 0 ? 'bg-clay' : 'bg-apricot'
              }`}
              style={{ width: `${budgetPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Upcoming 30-Day Check-Ins Queue */}
      {upcomingRegretCheckIns.length > 0 && (
        <div className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-3">
          <div>
            <h3 className="text-[16px] font-bold text-ink">
              Upcoming 30-day check-ins ({upcomingRegretCheckIns.length})
            </h3>
            <p className="text-[14px] text-soft mt-0.5">
              Purchases you’ll account for once 30 days pass — download a calendar nudge or check in early.
            </p>
          </div>
          <div className="space-y-2.5">
            {upcomingRegretCheckIns.slice(0, 5).map((entry) => (
              <div
                key={entry.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3.5 rounded-[16px] bg-ground/45 border border-line"
              >
                <div className="min-w-0">
                  <div className="text-[15px] font-bold text-ink truncate">{entry.name}</div>
                  <div className="text-[14px] text-soft">
                    {formatMoney(entry.price, currency)} · {entry.category} ·{' '}
                    <span className="font-bold text-ink">Check-in in {entry.daysRemaining}d</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      downloadThirtyDayCheckInIcs(entry, currency);
                      onDownloadThirtyDayReminder?.();
                    }}
                    title="Download Day-30 calendar reminder (.ics)"
                    className="min-h-[44px] px-3.5 py-2 rounded-[14px] bg-surface border border-line-strong text-ink hover:border-moss text-[14px] font-bold inline-flex items-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
                  >
                    <Icon name="calendar" className="w-4 h-4" />
                    <span>Remind</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenCheckIn(entry)}
                    className="min-h-[44px] px-3.5 py-2 rounded-[14px] bg-moss text-moss-ink text-[14px] font-bold hover:opacity-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
                  >
                    Account for it
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Top Regret Reasons */}
      {topRegretReasons.length > 0 && (
        <div className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[16px] font-bold text-ink">Recurring regret reasons</h3>
            {onOpenPatterns && (
              <button
                type="button"
                onClick={onOpenPatterns}
                className="min-h-[44px] inline-flex items-center text-[14px] font-bold text-moss underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-lg px-1"
              >
                Edit Patterns
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {topRegretReasons.map((item) => (
              <span
                key={item.reason}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-ground/50 border border-line text-ink text-[14px] font-semibold"
              >
                <span>{item.reason}</span>
                <span className="px-2 py-0.5 rounded-full bg-surface border border-line text-soft text-[13px] font-bold">
                  {item.count}×
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Trigger Breakdown */}
      <div className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[16px] font-bold text-ink">What triggers your spending most?</h3>
          {onOpenPatterns && (
            <button
              type="button"
              onClick={onOpenPatterns}
              className="min-h-[44px] inline-flex items-center text-[14px] font-bold text-moss underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-lg px-1"
            >
              Open Patterns
            </button>
          )}
        </div>
        {filteredHistory.length === 0 ? (
          <p className="text-[15px] text-soft">
            Complete your first Check decision to see your trigger patterns here.
          </p>
        ) : (
          <div className="space-y-3.5">
            {stats.byTrigger.map((t) => {
              const pct = filteredHistory.length > 0 ? Math.round((t.count / filteredHistory.length) * 100) : 0;
              return (
                <div key={t.id} className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[14px]">
                    <span className="inline-flex items-center gap-2 font-bold text-ink">
                      <Icon name={TRIGGER_ICONS[t.id] || 'drop'} className="w-4 h-4 text-moss shrink-0" />
                      <span>
                        {t.label} ({t.count})
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-2.5">
                      <span className="text-moss font-bold">
                        Kept {formatMoney(t.savedAmt, currency)}
                      </span>
                      {t.spentAmt > 0 && (
                        <span className="text-soft font-semibold">
                          · Spent {formatMoney(t.spentAmt, currency)}
                        </span>
                      )}
                      {t.regretCount > 0 && (
                        <span className="text-clay font-bold">
                          · {t.regretCount} regret{t.regretCount === 1 ? '' : 's'}
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-line rounded-full overflow-hidden">
                    <div className="h-full bg-leaf rounded-full transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Decision Log */}
      <div className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-3">
        <h3 className="text-[16px] font-bold text-ink">Decision log</h3>
        {filteredHistory.length === 0 ? (
          <p className="text-[15px] text-soft">No decisions logged in this timeframe.</p>
        ) : (
          <div className="divide-y divide-line">
            {filteredHistory.map((h) => {
              const ratingOpt = REGRET_OPTIONS.find((r) => r.id === h.regretRating);
              const usageLabel = formatUsageLabel(h.checkInUsage);
              return (
                <div key={h.id} className="py-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[16px] font-bold text-ink truncate">{h.name}</div>
                      <div className="text-[14px] text-soft">
                        {h.category} · {new Date(h.resolvedAt).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        style={
                          h.outcome === 'skipped'
                            ? { backgroundColor: 'color-mix(in srgb, var(--leaf) 20%, var(--surface))' }
                            : undefined
                        }
                        className={`inline-flex px-3 py-1 rounded-full text-[13px] font-bold ${
                          h.outcome === 'skipped'
                            ? 'text-moss border border-leaf'
                            : 'bg-ground/60 border border-line text-ink'
                        }`}
                      >
                        {h.outcome === 'skipped'
                          ? `Kept ${formatMoney(h.price, currency)}`
                          : `Bought (${formatMoney(h.price, currency)})`}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteHistoryItem(h)}
                        title="Delete entry (can undo)"
                        aria-label={`Delete ${h.name} from decision log`}
                        className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-soft hover:text-clay rounded-xl transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay"
                      >
                        <Icon name="trash" className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Structured Check-In Status & Action for Bought Items */}
                  {h.outcome === 'bought' && (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {ratingOpt ? (
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[13px] font-bold border ${
                              h.regretRating === 'regret'
                                ? 'bg-surface border-clay text-clay'
                                : h.regretRating === 'worth_it'
                                  ? 'bg-moss text-moss-ink border-moss'
                                  : 'bg-ground/60 border-line text-ink'
                            }`}
                          >
                            {ratingOpt.label}
                          </span>
                        ) : (
                          <span className="text-[13px] font-semibold text-soft">Not checked in yet</span>
                        )}
                        {usageLabel && (
                          <span className="px-2.5 py-0.5 rounded-full bg-ground/50 border border-line text-soft text-[13px] font-semibold">
                            Used: {usageLabel}
                          </span>
                        )}
                        {Array.isArray(h.checkInReasons) &&
                          h.checkInReasons.map((reason) => (
                            <span
                              key={reason}
                              className="px-2.5 py-0.5 rounded-full bg-ground/50 border border-line text-soft text-[13px] font-medium"
                            >
                              {reason}
                            </span>
                          ))}
                        <button
                          type="button"
                          onClick={() => onOpenCheckIn(h)}
                          className="ml-auto min-h-[44px] inline-flex items-center text-[14px] font-bold text-moss underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-lg px-1"
                        >
                          {ratingOpt ? 'Edit check-in / debrief' : 'Account for it'}
                        </button>
                      </div>
                      {h.checkInNote && (
                        <p className="text-[14px] text-soft italic">“{h.checkInNote}”</p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
