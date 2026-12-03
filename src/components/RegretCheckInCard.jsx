import { formatMoney } from '../utils/format.js';
import { Icon } from './Icon.jsx';

export function RegretCheckInCard({ items, currency, onOpenCheckIn, onRate }) {
  if (!items || items.length === 0) return null;

  return (
    <div className="bg-surface border border-line rounded-[20px] p-4 sm:p-5 space-y-3">
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 inline-flex items-center justify-center w-7 h-7 rounded-full bg-apricot text-apricot-ink shrink-0">
          <Icon name="clock" className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <h3 className="text-[15px] font-bold text-ink leading-snug">
            30-day check-in ({items.length})
          </h3>
          <p className="text-[14px] text-soft leading-snug mt-0.5">
            How {items.length === 1 ? 'is this purchase' : 'are these purchases'} holding up? Honest check-ins sharpen future checks.
          </p>
        </div>
      </div>

      <div className="space-y-2.5">
        {items.slice(0, 3).map((entry) => {
          const daysAgo = Math.max(1, Math.floor((Date.now() - (entry.resolvedAt || 0)) / 86400000));
          return (
            <div
              key={entry.id}
              className="bg-ground/55 border border-line rounded-[16px] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <div className="min-w-0">
                <div className="text-[15px] font-bold text-ink truncate">{entry.name}</div>
                <div className="text-[14px] text-soft">
                  {formatMoney(entry.price, currency)} · {entry.category} · {daysAgo}d ago
                </div>
                {entry.note && (
                  <div className="text-[14px] text-soft italic truncate mt-0.5">
                    Excuse: “{entry.note}”
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onOpenCheckIn ? (
                  <button
                    type="button"
                    onClick={() => onOpenCheckIn(entry)}
                    className="min-h-[44px] px-4 py-2 rounded-[16px] bg-moss text-moss-ink hover:opacity-95 text-[14px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                  >
                    Account for it
                  </button>
                ) : (
                  onRate && (
                    <button
                      type="button"
                      onClick={() => onRate(entry.id, 'regret')}
                      className="min-h-[44px] px-4 py-2 rounded-[16px] text-[14px] font-bold border border-clay text-clay hover:bg-clay/10 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay"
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
