import { useMemo, useState } from 'react';
import { TRIGGERS } from '../data/catalog.js';
import { formatUsageLabel, REGRET_OPTIONS } from '../utils/analytics.js';
import { downloadThirtyDayCheckInIcs, formatMoney } from '../utils/format.js';
import { Icon } from './Icon.jsx';
import { RegretCheckInCard } from './RegretCheckInCard.jsx';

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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h2 className="text-xl font-extrabold text-zinc-900 dark:text-white">Saved &amp; Stats</h2>
          {skipStreak >= 2 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300 text-xs font-extrabold">
              🔥 {skipStreak} streak
            </span>
          )}
        </div>
        <div className="inline-flex bg-stone-200/70 dark:bg-zinc-900 p-1 rounded-xl border border-transparent dark:border-zinc-800">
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
              className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                range === r.id
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                  : 'text-stone-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* 30-Day Accountability Check-In Banner (Overdue) */}
      <RegretCheckInCard items={pendingRegretCheckIns} currency={currency} onOpenCheckIn={onOpenCheckIn} />

      {/* Upcoming 30-Day Check-Ins Queue */}
      {upcomingRegretCheckIns.length > 0 && (
        <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-zinc-900 dark:text-white">
                Upcoming 30-Day Accountability Check-Ins ({upcomingRegretCheckIns.length})
              </h3>
              <p className="text-[11px] text-stone-600 dark:text-zinc-400">
                Purchases you’ll account for once 30 days pass—download a calendar nudge or check in early.
              </p>
            </div>
          </div>
          <div className="space-y-2">
            {upcomingRegretCheckIns.slice(0, 5).map((entry) => (
              <div
                key={entry.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-2xl bg-stone-50 dark:bg-zinc-800/60 border border-stone-200/70 dark:border-zinc-700/70"
              >
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-zinc-900 dark:text-white truncate">{entry.name}</div>
                  <div className="text-[11px] text-stone-600 dark:text-zinc-400">
                    {formatMoney(entry.price, currency)} • {entry.category} •{' '}
                    <span className="font-bold text-amber-800 dark:text-amber-300">
                      Check-in in {entry.daysRemaining}d
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      downloadThirtyDayCheckInIcs(entry, currency);
                      onDownloadThirtyDayReminder?.();
                    }}
                    title="Download Day-30 calendar reminder (.ics)"
                    className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 text-stone-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white text-[11px] font-bold flex items-center gap-1 transition"
                  >
                    <Icon name="calendar" className="w-3 h-3" />
                    <span>Remind</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenCheckIn(entry)}
                    className="px-2.5 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[11px] font-bold hover:opacity-90 transition"
                  >
                    Check In Early
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Monthly Fun Money Budget Card */}
      {monthlyBudget > 0 && (
        <div
          className={`bg-white dark:bg-zinc-900 rounded-3xl border p-5 space-y-2.5 ${
            budgetLeft < 0
              ? 'border-rose-300 dark:border-rose-800'
              : 'border-stone-200 dark:border-zinc-800'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Icon
                name="piggy"
                className={`w-4 h-4 ${
                  budgetLeft < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-zinc-700 dark:text-zinc-300'
                }`}
              />
              <span className="text-sm font-extrabold text-zinc-900 dark:text-white">
                Monthly Fun Budget
              </span>
            </div>
            <span
              className={`text-xs font-extrabold ${
                budgetLeft < 0
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-stone-700 dark:text-zinc-300'
              }`}
            >
              {formatMoney(thisMonthSpent, currency)} / {formatMoney(monthlyBudget, currency)} spent •{' '}
              {budgetLeft < 0
                ? `${formatMoney(Math.abs(budgetLeft), currency)} over`
                : `${formatMoney(budgetLeft, currency)} left`}
            </span>
          </div>
          <div className="w-full h-3 bg-stone-100 dark:bg-zinc-800 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                budgetLeft < 0 ? 'bg-rose-600' : budgetPct >= 80 ? 'bg-amber-500' : 'bg-zinc-900 dark:bg-zinc-200'
              }`}
              style={{ width: `${budgetPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Savings Goal Progress Card */}
      {goalName && goalTarget > 0 && (
        <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-emerald-200 dark:border-emerald-900 p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Icon name="target" className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span className="text-sm font-extrabold text-zinc-900 dark:text-white">Goal: {goalName}</span>
            </div>
            <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
              {formatMoney(allTimeSaved, currency)} / {formatMoney(goalTarget, currency)} (
              {Math.min(100, Math.round((allTimeSaved / goalTarget) * 100))}%)
            </span>
          </div>
          <div className="w-full h-3 bg-stone-100 dark:bg-zinc-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-600 rounded-full transition-all"
              style={{ width: `${Math.min(100, (allTimeSaved / goalTarget) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-emerald-600 text-white rounded-3xl p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-100">Money Saved</div>
          <div className="text-2xl font-extrabold mt-1">{formatMoney(stats.totalSaved, currency)}</div>
          <div className="text-[11px] text-emerald-100 mt-0.5">{stats.defeatedCount} skipped</div>
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-stone-600 dark:text-zinc-400">
            Spent Anyway
          </div>
          <div className="text-2xl font-extrabold text-zinc-900 dark:text-white mt-1">
            {formatMoney(stats.totalSpent, currency)}
          </div>
          <div className="text-[11px] text-stone-600 dark:text-zinc-400 mt-0.5">{stats.boughtCount} bought</div>
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-stone-600 dark:text-zinc-400">
            Life Reclaimed
          </div>
          <div className="text-2xl font-extrabold text-zinc-900 dark:text-white mt-1">
            {stats.hoursSaved.toFixed(1)}h
          </div>
          <div className="text-[11px] text-stone-600 dark:text-zinc-400 mt-0.5">hours not worked</div>
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-stone-600 dark:text-zinc-400">
            Win Rate
          </div>
          <div className="text-2xl font-extrabold text-zinc-900 dark:text-white mt-1">
            {stats.winRate === null ? '—' : `${stats.winRate}%`}
          </div>
          <div className="text-[11px] text-stone-600 dark:text-zinc-400 mt-0.5">
            {stats.totalDecisions} decision{stats.totalDecisions === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* Top Regret Reasons (Combined from 30-day check-ins + baseline seeds) */}
      {topRegretReasons.length > 0 && (
        <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-zinc-900 dark:text-white">
              Why You Most Often Regret Purchases
            </h3>
            {onOpenPatterns && (
              <button
                type="button"
                onClick={onOpenPatterns}
                className="text-[11px] font-bold text-stone-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white underline"
              >
                Edit Patterns
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {topRegretReasons.map((item) => (
              <span
                key={item.reason}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200 text-xs font-bold"
              >
                <span>{item.reason}</span>
                <span className="px-1.5 py-0.5 rounded-md bg-rose-200/70 dark:bg-rose-900/70 text-[10px]">
                  {item.count}x
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Trigger Breakdown */}
      <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-5 space-y-4">
        <h3 className="text-sm font-extrabold text-zinc-900 dark:text-white">What Triggers Your Spending Most?</h3>
        {filteredHistory.length === 0 ? (
          <p className="text-xs text-stone-600 dark:text-zinc-400">
            Complete your first Reality Check decision to see your trigger patterns here.
          </p>
        ) : (
          <div className="space-y-3">
            {stats.byTrigger.map((t) => {
              const pct = filteredHistory.length > 0 ? Math.round((t.count / filteredHistory.length) * 100) : 0;
              return (
                <div key={t.id} className="space-y-1">
                  <div className="flex flex-wrap justify-between gap-1 text-xs font-semibold">
                    <span className="text-zinc-900 dark:text-zinc-100">
                      {t.emoji} {t.label} ({t.count})
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                        Saved {formatMoney(t.savedAmt, currency)}
                      </span>
                      {t.spentAmt > 0 && (
                        <span className="text-rose-700 dark:text-rose-400 font-bold">
                          • Spent {formatMoney(t.spentAmt, currency)}
                        </span>
                      )}
                      {t.regretCount > 0 && (
                        <span className="text-amber-700 dark:text-amber-400 font-bold">
                          • 😬 {t.regretCount} regret{t.regretCount === 1 ? '' : 's'}
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-stone-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                    <div className="h-full bg-rose-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Decision Log */}
      <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-5 space-y-3">
        <h3 className="text-sm font-extrabold text-zinc-900 dark:text-white">Decision Log</h3>
        {filteredHistory.length === 0 ? (
          <p className="text-xs text-stone-600 dark:text-zinc-400">No decisions logged in this timeframe.</p>
        ) : (
          <div className="divide-y divide-stone-100 dark:divide-zinc-800">
            {filteredHistory.map((h) => {
              const ratingOpt = REGRET_OPTIONS.find((r) => r.id === h.regretRating);
              const usageLabel = formatUsageLabel(h.checkInUsage);
              return (
                <div key={h.id} className="py-3 space-y-2 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-zinc-900 dark:text-white truncate">{h.name}</div>
                      <div className="text-[11px] text-stone-600 dark:text-zinc-400">
                        {h.category} • {new Date(h.resolvedAt).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          h.outcome === 'skipped'
                            ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                            : 'bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300'
                        }`}
                      >
                        {h.outcome === 'skipped'
                          ? `Saved ${formatMoney(h.price, currency)}`
                          : `Bought (${formatMoney(h.price, currency)})`}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteHistoryItem(h)}
                        title="Delete entry (can undo)"
                        aria-label={`Delete ${h.name} from decision log`}
                        className="p-1.5 text-stone-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg transition"
                      >
                        <Icon name="trash" className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Structured Check-In Status & Action for Bought Items */}
                  {h.outcome === 'bought' && (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ratingOpt ? (
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-bold ${
                              h.regretRating === 'regret'
                                ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200'
                                : h.regretRating === 'worth_it'
                                  ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200'
                                  : 'bg-stone-200/80 dark:bg-zinc-700 text-stone-800 dark:text-zinc-200'
                            }`}
                          >
                            {ratingOpt.emoji} {ratingOpt.label}
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
                            Not checked in yet
                          </span>
                        )}
                        {usageLabel && (
                          <span className="px-2 py-0.5 rounded-lg bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300 text-[10px] font-semibold">
                            Used: {usageLabel}
                          </span>
                        )}
                        {Array.isArray(h.checkInReasons) &&
                          h.checkInReasons.map((reason) => (
                            <span
                              key={reason}
                              className="px-2 py-0.5 rounded-lg bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-300 text-[10px] font-medium"
                            >
                              {reason}
                            </span>
                          ))}
                        <button
                          type="button"
                          onClick={() => onOpenCheckIn(h)}
                          className="ml-auto text-[11px] font-bold text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white underline"
                        >
                          {ratingOpt ? 'Edit Check-In / Debrief' : 'Check In Now'}
                        </button>
                      </div>
                      {h.checkInNote && (
                        <p className="text-xs text-stone-600 dark:text-zinc-400 italic">“{h.checkInNote}”</p>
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
