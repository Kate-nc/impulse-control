import { REGRET_OPTIONS } from '../utils/analytics.js';
import { formatMoney } from '../utils/format.js';
import { Icon } from './Icon.jsx';

export function RegretCheckInCard({ items, currency, onRate }) {
  if (!items || items.length === 0) return null;

  return (
    <div className="bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/70 rounded-3xl p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Icon name="clock" className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-950 dark:text-amber-200">
              30-Day Regret Check-In ({items.length})
            </h3>
            <p className="text-[11px] text-amber-900/80 dark:text-amber-200/70">
              Still glad you bought {items.length === 1 ? 'this' : 'these'}? Honest feedback sharpens future reality
              checks.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        {items.slice(0, 3).map((entry) => {
          const daysAgo = Math.max(1, Math.floor((Date.now() - (entry.resolvedAt || 0)) / 86400000));
          return (
            <div
              key={entry.id}
              className="bg-white dark:bg-zinc-900 border border-amber-200/80 dark:border-amber-900/60 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-zinc-900 dark:text-white truncate">{entry.name}</div>
                <div className="text-[11px] text-stone-600 dark:text-zinc-400">
                  {formatMoney(entry.price, currency)} • {entry.category} • {daysAgo}d ago
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {REGRET_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onRate(entry.id, opt.id)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition ${
                      opt.id === 'regret'
                        ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60'
                        : opt.id === 'worth_it'
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                        : 'bg-stone-50 dark:bg-zinc-800 border-stone-200 dark:border-zinc-700 text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {opt.emoji} {opt.label}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
