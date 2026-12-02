import { useState } from 'react';
import { CATEGORIES } from '../data/catalog.js';
import {
  downloadCoolingReminderIcs,
  formatCountdown,
  formatHours,
  formatMoney,
  normalizeSafeUrl
} from '../utils/format.js';
import { Icon } from './Icon.jsx';

export function CoolingOffTab({
  items,
  readyCount,
  now,
  currency,
  onLogDecision,
  onExtend,
  onEditItem,
  onDiscard,
  onDownloadReminder,
  onGoToCheck
}) {
  const [expandedIds, setExpandedIds] = useState({});
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState({ name: '', price: '', category: 'Other', note: '', url: '' });

  const startEdit = (item) => {
    setEditingId(item.id);
    setDraft({
      name: item.name || '',
      price: String(item.price ?? ''),
      category: item.category || 'Other',
      note: item.note || '',
      url: item.url || ''
    });
  };

  const handleSaveEdit = (e, id) => {
    e.preventDefault();
    const cleanedName = draft.name.trim();
    const parsedPrice = parseFloat(draft.price);
    if (!cleanedName || !Number.isFinite(parsedPrice) || parsedPrice <= 0) return;
    onEditItem(id, {
      name: cleanedName,
      price: parsedPrice,
      category: draft.category,
      note: draft.note.trim(),
      url: normalizeSafeUrl(draft.url)
    });
    setEditingId(null);
  };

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
            const isEditing = editingId === item.id;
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
                {isEditing ? (
                  <form onSubmit={(e) => handleSaveEdit(e, item.id)} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`edit-cool-name-${item.id}`}
                          className="block text-[11px] font-bold text-stone-700 dark:text-zinc-300 mb-1"
                        >
                          Item Name
                        </label>
                        <input
                          id={`edit-cool-name-${item.id}`}
                          type="text"
                          required
                          value={draft.name}
                          onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                          className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-cool-price-${item.id}`}
                          className="block text-[11px] font-bold text-stone-700 dark:text-zinc-300 mb-1"
                        >
                          Price ({currency})
                        </label>
                        <input
                          id={`edit-cool-price-${item.id}`}
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="0.01"
                          required
                          value={draft.price}
                          onChange={(e) => setDraft((d) => ({ ...d, price: e.target.value }))}
                          className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-xs font-bold text-zinc-900 dark:text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor={`edit-cool-cat-${item.id}`}
                          className="block text-[11px] font-bold text-stone-700 dark:text-zinc-300 mb-1"
                        >
                          Category
                        </label>
                        <select
                          id={`edit-cool-cat-${item.id}`}
                          value={draft.category}
                          onChange={(e) => setDraft((d) => ({ ...d, category: e.target.value }))}
                          className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-white"
                        >
                          {CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-cool-url-${item.id}`}
                          className="block text-[11px] font-bold text-stone-700 dark:text-zinc-300 mb-1"
                        >
                          Product Link (optional)
                        </label>
                        <input
                          id={`edit-cool-url-${item.id}`}
                          type="url"
                          value={draft.url}
                          onChange={(e) => setDraft((d) => ({ ...d, url: e.target.value }))}
                          placeholder="https://..."
                          className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor={`edit-cool-note-${item.id}`}
                        className="block text-[11px] font-bold text-stone-700 dark:text-zinc-300 mb-1"
                      >
                        Note / Excuse
                      </label>
                      <input
                        id={`edit-cool-note-${item.id}`}
                        type="text"
                        value={draft.note}
                        onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white"
                      />
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-3.5 py-2 rounded-xl border border-stone-200 dark:border-zinc-700 text-xs font-semibold text-stone-700 dark:text-zinc-300"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-bold"
                      >
                        Save Changes
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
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
                            <div className="flex flex-wrap items-center gap-1.5">
                              {item.verdictSummary.verdictTier && (
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                                    item.verdictSummary.verdictTier === 'skip'
                                      ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200'
                                      : item.verdictSummary.verdictTier === 'reasonable'
                                        ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200'
                                        : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-200'
                                  }`}
                                >
                                  {item.verdictSummary.verdictTier === 'skip'
                                    ? 'Strong Skip'
                                    : item.verdictSummary.verdictTier === 'reasonable'
                                      ? 'Urgent Need'
                                      : 'Pause & Test'}
                                </span>
                              )}
                              <p className="font-semibold text-zinc-800 dark:text-zinc-200">
                                {item.verdictSummary.headline}
                              </p>
                            </div>
                            {isExpanded && (
                              <div className="space-y-1.5 pt-1 text-stone-700 dark:text-zinc-300 border-t border-stone-200 dark:border-zinc-700">
                                {item.verdictSummary.realityCheck && <p>{item.verdictSummary.realityCheck}</p>}
                                {Array.isArray(item.verdictSummary.ownedMatches) &&
                                  item.verdictSummary.ownedMatches.length > 0 && (
                                    <div className="space-y-1">
                                      <strong className="text-zinc-900 dark:text-white">Use what you own:</strong>
                                      <ul className="space-y-1 pl-3 list-disc">
                                        {item.verdictSummary.ownedMatches.map((m, idx) => {
                                          const label =
                                            Array.isArray(m?.items) && m.items.length > 0
                                              ? m.items.join(' + ')
                                              : m?.item || '';
                                          if (!label) return null;
                                          return (
                                            <li key={`${label}-${idx}`}>
                                              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                                                {label}
                                              </span>
                                              {m?.howToUse ? ` — ${m.howToUse}` : ''}
                                            </li>
                                          );
                                        })}
                                      </ul>
                                    </div>
                                  )}
                                {(item.verdictSummary.triggerAction || item.verdictSummary.diyWorkaround) && (
                                  <p className="text-emerald-800 dark:text-emerald-300">
                                    <strong>Next step: </strong>
                                    {item.verdictSummary.triggerAction || item.verdictSummary.diyWorkaround}
                                  </p>
                                )}
                                {item.verdictSummary.deepDiveNote && (
                                  <p className="text-stone-700 dark:text-zinc-300">
                                    <strong className="text-zinc-900 dark:text-white">Deep-dive workaround: </strong>
                                    {item.verdictSummary.deepDiveNote}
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
                        onClick={() => startEdit(item)}
                        title="Edit item details"
                        aria-label={`Edit ${item.name}`}
                        className="p-2.5 rounded-xl border border-stone-200 dark:border-zinc-700 text-stone-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition"
                      >
                        <Icon name="edit" className="w-3.5 h-3.5" />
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
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
