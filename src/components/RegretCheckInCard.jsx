import { formatMoney } from '../utils/format.js';
import { Icon } from './Icon.jsx';

export function RegretCheckInCard({ items, currency, onOpenCheckIn, onRate }) {
  if (!items || items.length === 0) return null;

  return (
    <div className="bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/70 rounded-3xl p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Icon name="clock" className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-950 dark:text-amber-200">
              30-Day Accountability Check-In ({items.length})
            </h3>
            <p className="text-[11px] text-amber-900/80 dark:text-amber-200/70">
              Time to account for how {items.length === 1 ? 'this purchase is' : 'these purchases are'} actually going.
              Honest check-ins sharpen future reality checks.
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
                {entry.note && (
                  <div className="text-[11px] text-stone-500 dark:text-zinc-400 italic truncate mt-0.5">
                    Excuse: “{entry.note}”
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {onOpenCheckIn ? (
                  <button
                    type="button"
                    onClick={() => onOpenCheckIn(entry)}
                    className="px-3.5 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 hover:opacity-90 text-white dark:text-zinc-900 text-[11px] font-extrabold transition"
                  >
                    Account for It →
                  </button>
                ) : (
                  onRate && (
                    <button
                      type="button"
                      onClick={() => onRate(entry.id, 'regret')}
                      className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold border bg-rose-50 text-rose-800"
                    >
                      Rate
                    </button>
                  )
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
