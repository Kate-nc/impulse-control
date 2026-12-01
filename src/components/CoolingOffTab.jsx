import { useState } from 'react';
import { downloadCoolingReminderIcs, formatCountdown, formatHours, formatMoney } from '../utils/format.js';
import { Icon } from './Icon.jsx';

export function CoolingOffTab({
  items,
  readyCount,
  now,
  currency,
  onLogDecision,
  onExtend,
  onDiscard,
  onDownloadReminder,
  onGoToCheck
}) {
  const [expandedIds, setExpandedIds] = useState({});

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-extrabold text-zinc-900 dark:text-white">Cooling-Off List</h2>
          <p className="text-xs text-stone-600 dark:text-zinc-400">
            Let the dopamine fade before you spend a penny.
            {readyCount > 0 ? ` ${readyCount} ready to decide!` : ''}
          </p>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-400 flex items-center justify-center mx-auto">
            <Icon name="clock" className="w-6 h-6" />
          </div>
          <h3 className="font-bold text-zinc-900 dark:text-white">No items in cooldown</h3>
          <p className="text-xs text-stone-600 dark:text-zinc-400 max-w-xs mx-auto">
            Next time you’re tempted to impulse buy, run a Reality Check or use Quick 72h Pause to park it here.
          </p>
          <button
            type="button"
            onClick={onGoToCheck}
            className="px-4 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-bold"
          >
            Check an Impulse Buy
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const remaining = item.endsAt - now;
            const isDone = remaining <= 0;
            const isExpanded = !!expandedIds[item.id];
            const hasSavedContext = Boolean(item.note || item.verdictSummary);

            return (
              <div
                key={item.id}
                className={`bg-white dark:bg-zinc-900 rounded-3xl border p-5 shadow-sm space-y-3.5 transition ${
                  isDone
                    ? 'border-emerald-400 dark:border-emerald-600 ring-1 ring-emerald-200 dark:ring-emerald-900'
                    : 'border-stone-200 dark:border-zinc-800'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                      <span className="inline-block px-2.5 py-0.5 rounded-full bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300 text-[11px] font-semibold">
                        {item.category} • {formatHours(item.hoursWorked)} work
                      </span>
                      {isDone && (
                        <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-[10px] font-extrabold uppercase tracking-wider">
                          Ready
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-extrabold text-base text-zinc-900 dark:text-white break-words">
                        {item.name}
                      </h3>
                      {item.url && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white underline"
                        >
                          <span>Link</span>
                          <Icon name="externalLink" className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-lg font-extrabold text-zinc-900 dark:text-white">
                      {formatMoney(item.price, currency)}
                    </div>
                    <div
                      className={`text-xs font-mono font-bold mt-0.5 ${
                        isDone ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatCountdown(remaining)}
                    </div>
                  </div>
                </div>

                {hasSavedContext && (
                  <div className="bg-stone-50 dark:bg-zinc-800/60 border border-stone-200/80 dark:border-zinc-700/80 rounded-2xl p-3 text-xs space-y-2">
                    {item.note && (
                      <p className="text-stone-700 dark:text-zinc-300">
                        <strong className="text-zinc-900 dark:text-white">Original excuse: </strong>“{item.note}”
                      </p>
                    )}
                    {item.verdictSummary && (
                      <>
                        <p className="font-semibold text-zinc-800 dark:text-zinc-200">
                          {item.verdictSummary.headline}
                        </p>
                        {isExpanded && (
                          <div className="space-y-1.5 pt-1 text-stone-700 dark:text-zinc-300 border-t border-stone-200 dark:border-zinc-700">
                            {item.verdictSummary.realityCheck && <p>{item.verdictSummary.realityCheck}</p>}
                            {item.verdictSummary.diyWorkaround && (
                              <p className="text-emerald-800 dark:text-emerald-300">
                                <strong>DIY: </strong>
                                {item.verdictSummary.diyWorkaround}
                              </p>
                            )}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpandedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
                          className="text-[11px] font-bold text-stone-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white underline"
                        >
                          {isExpanded ? 'Hide reality check' : 'Re-read saved reality check'}
                        </button>
                      </>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onLogDecision('skipped', item)}
                    className="flex-1 min-w-[170px] py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition flex items-center justify-center gap-1.5"
                  >
                    <Icon name="check" className="w-3.5 h-3.5" />
                    <span>Urge Gone — Mark Skipped!</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onExtend(item.id, 24)}
                    className="py-2.5 px-3 rounded-xl bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-bold transition"
                  >
                    +24h
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadCoolingReminderIcs(item, currency);
                      onDownloadReminder();
                    }}
                    title="Download a .ics calendar reminder for when this timer ends"
                    aria-label={`Download calendar reminder for ${item.name}`}
                    className="py-2.5 px-3 rounded-xl bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-bold transition flex items-center gap-1"
                  >
                    <Icon name="calendar" className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Remind</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onLogDecision('bought', item)}
                    className="py-2.5 px-3 rounded-xl border border-stone-200 dark:border-zinc-700 text-stone-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white text-xs font-semibold transition"
                  >
                    Bought
                  </button>
                  <button
                    type="button"
                    onClick={() => onDiscard(item)}
                    title="Discard without logging to Stats"
                    aria-label={`Discard ${item.name} without logging`}
                    className="p-2.5 rounded-xl border border-stone-200 dark:border-zinc-700 text-stone-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition"
                  >
                    <Icon name="trash" className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
