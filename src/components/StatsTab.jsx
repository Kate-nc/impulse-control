import { useMemo, useState } from 'react';
import { TRIGGERS } from '../data/catalog.js';
import { REGRET_OPTIONS } from '../utils/analytics.js';
import { formatMoney } from '../utils/format.js';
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
  onRateRegret,
  onDeleteHistoryItem
}) {
  const [range, setRange] = useState('all'); // 'all' | '30d' | '7d'

  const filteredHistory = useMemo(() => {
    if (range === 'all') return history;
    const cutoff = Date.now() - (range === '7d' ? 7 : 30) * 86400 * 1000;
    return history.filter((h) => (h.resolvedAt || 0) >= cutoff);
  }, [history, range]);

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

      {/* 30-Day Regret Check-In Banner */}
      <RegretCheckInCard items={pendingRegretCheckIns} currency={currency} onRate={onRateRegret} />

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
            {filteredHistory.map((h) => (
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

                {/* Inline Regret Check-In rating pills for bought items */}
                {h.outcome === 'bought' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-stone-500 dark:text-zinc-400 mr-1">
                      Worth it?
                    </span>
                    {REGRET_OPTIONS.map((opt) => {
                      const active = h.regretRating === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onRateRegret(h.id, active ? null : opt.id)}
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border transition ${
                            active
                              ? opt.id === 'regret'
                                ? 'bg-rose-600 text-white border-rose-600'
                                : opt.id === 'worth_it'
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-zinc-800 dark:bg-zinc-200 text-white dark:text-zinc-900 border-zinc-800 dark:border-zinc-200'
                              : 'bg-stone-50 dark:bg-zinc-800/70 border-stone-200 dark:border-zinc-700 text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
                          }`}
                        >
                          {opt.emoji} {opt.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
