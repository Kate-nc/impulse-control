import { useMemo, useState } from 'react';
import { CATEGORIES } from '../data/catalog.js';
import {
  downloadCoolingReminderIcs,
  formatCountdown,
  formatHours,
  formatMoney,
  formatReadyTime,
  normalizeSafeUrl
} from '../utils/format.js';
import { Icon } from './Icon.jsx';

const RING_RADIUS = 34;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS; // ~213.63

function formatWaitedLength(item) {
  const hrs = Number(item.durationHours) || Math.round(((item.endsAt || 0) - (item.addedAt || 0)) / 3600000);
  if (hrs >= 168) return '7 days';
  if (hrs >= 72) return '3 days';
  if (hrs >= 24) return `${Math.round(hrs / 24)} day${Math.round(hrs / 24) === 1 ? '' : 's'}`;
  return `${Math.max(1, hrs)}h`;
}

function PlantProgressRing({ progress, isDone, ariaLabel }) {
  const clamped = isDone ? 1 : Math.min(1, Math.max(0.05, progress));
  const dashOffset = RING_CIRCUMFERENCE * (1 - clamped);

  return (
    <svg
      viewBox="0 0 80 80"
      role="img"
      aria-label={ariaLabel}
      className="w-[76px] h-[76px] shrink-0"
    >
      <circle
        cx="40"
        cy="40"
        r={RING_RADIUS}
        fill="none"
        stroke="var(--line)"
        strokeWidth="6"
      />
      <circle
        cx="40"
        cy="40"
        r={RING_RADIUS}
        fill="none"
        stroke="var(--leaf)"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={RING_CIRCUMFERENCE.toFixed(1)}
        strokeDashoffset={dashOffset.toFixed(1)}
        transform="rotate(-90 40 40)"
      />
      {isDone ? (
        <>
          <path d="M40 58V36" stroke="var(--moss)" strokeWidth="3" strokeLinecap="round" />
          <path d="M40 40c0-8 6-12 13-12 0 8-6 12-13 12z" fill="var(--leaf)" />
          <path d="M40 44c0-6-5-10-11-10 0 6 5 10 11 10z" fill="var(--leaf)" />
          <circle cx="40" cy="24" r="4" fill="var(--apricot)" />
        </>
      ) : clamped >= 0.45 ? (
        <>
          <path d="M40 58V38" stroke="var(--moss)" strokeWidth="3" strokeLinecap="round" />
          <path d="M40 42c0-7 5-10 11-10 0 7-5 10-11 10z" fill="var(--leaf)" />
          <path d="M40 46c0-5-4-8-9-8 0 5 4 8 9 8z" fill="var(--leaf)" />
        </>
      ) : (
        <>
          <path d="M40 58V44" stroke="var(--moss)" strokeWidth="3" strokeLinecap="round" />
          <path d="M40 46c0-5 4-8 8-8 0 5-4 8-8 8z" fill="var(--leaf)" />
        </>
      )}
    </svg>
  );
}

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

  const waitingTotal = useMemo(
    () => items.reduce((sum, item) => sum + (Number(item.price) || 0), 0),
    [items]
  );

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
    <div className="space-y-5">
      <div className="space-y-1.5">
        <h2 className="font-display text-[30px] sm:text-[34px] text-ink">Waiting</h2>
        <p className="text-[16px] text-soft">
          Most urges fade within three days.
          {readyCount > 0 ? ` ${readyCount} ready to decide.` : ''}
        </p>
      </div>

      {items.length === 0 ? (
        <div className="bg-surface rounded-[20px] border border-line p-8 sm:p-10 text-center space-y-4">
          <div className="w-14 h-14 rounded-full bg-ground border border-line text-moss flex items-center justify-center mx-auto">
            <Icon name="sprout" className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-[24px] text-ink">Nothing waiting right now</h3>
            <p className="text-[15px] text-soft max-w-sm mx-auto">
              Next time an urge hits, run a Check or tap Quick 3-day wait to let it settle here.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToCheck}
            className="min-h-[48px] px-6 py-3 rounded-[16px] bg-moss text-moss-ink text-[15px] font-bold hover:opacity-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            Go to Check
          </button>
        </div>
      ) : (
        <>
          <div className="space-y-3.5">
            {items.map((item) => {
              const remaining = (item.endsAt || 0) - now;
              const isDone = remaining <= 0;
              const fallbackDurationMs = Math.max(1, (Number(item.durationHours) || 72) * 3600 * 1000);
              const addedAt = Number(item.addedAt) || (item.endsAt || now) - fallbackDurationMs;
              const totalMs = Math.max(1, (item.endsAt || now) - addedAt);
              const progress = isDone ? 1 : Math.min(1, Math.max(0, (now - addedAt) / totalMs));
              const isExpanded = !!expandedIds[item.id];
              const isEditing = editingId === item.id;
              const hasSavedContext = Boolean(item.note || item.verdictSummary);
              const readyLine = isDone
                ? `ready to decide · waited ${formatWaitedLength(item)}`
                : formatReadyTime(item.endsAt, now);
              const ringAriaLabel = isDone
                ? `${item.name}: wait complete, ready to decide`
                : `${item.name}: ${Math.round(progress * 100)}% through wait, ${formatCountdown(remaining)} remaining`;

              return (
                <article
                  key={item.id}
                  className={`bg-surface rounded-[20px] p-4 sm:p-5 space-y-3.5 transition ${
                    isDone ? 'border-[1.5px] border-leaf' : 'border border-line'
                  }`}
                >
                  {isEditing ? (
                    <form onSubmit={(e) => handleSaveEdit(e, item.id)} className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2">
                          <label
                            htmlFor={`edit-cool-name-${item.id}`}
                            className="block text-[14px] font-bold text-soft mb-1"
                          >
                            Item name
                          </label>
                          <input
                            id={`edit-cool-name-${item.id}`}
                            type="text"
                            required
                            value={draft.name}
                            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                            className="w-full min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line text-[15px] font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`edit-cool-price-${item.id}`}
                            className="block text-[14px] font-bold text-soft mb-1"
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
                            className="w-full min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line text-[15px] font-bold text-ink focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor={`edit-cool-cat-${item.id}`}
                            className="block text-[14px] font-bold text-soft mb-1"
                          >
                            Category
                          </label>
                          <select
                            id={`edit-cool-cat-${item.id}`}
                            value={draft.category}
                            onChange={(e) => setDraft((d) => ({ ...d, category: e.target.value }))}
                            className="w-full min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line text-[15px] font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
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
                            className="block text-[14px] font-bold text-soft mb-1"
                          >
                            Product link (optional)
                          </label>
                          <input
                            id={`edit-cool-url-${item.id}`}
                            type="url"
                            value={draft.url}
                            onChange={(e) => setDraft((d) => ({ ...d, url: e.target.value }))}
                            placeholder="https://..."
                            className="w-full min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line text-[15px] text-ink focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-cool-note-${item.id}`}
                          className="block text-[14px] font-bold text-soft mb-1"
                        >
                          Note / excuse
                        </label>
                        <input
                          id={`edit-cool-note-${item.id}`}
                          type="text"
                          value={draft.note}
                          onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
                          className="w-full min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line text-[15px] text-ink focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
                        />
                      </div>

                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="min-h-[44px] px-4 py-2 rounded-[16px] border border-line text-[14px] font-semibold text-soft hover:text-ink transition"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="min-h-[44px] px-4 py-2 rounded-[16px] bg-moss text-moss-ink text-[14px] font-bold hover:opacity-95 transition"
                        >
                          Save changes
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      {/* Plant Ring + Title & Ready Time */}
                      <div className="flex items-center gap-3.5">
                        <PlantProgressRing
                          progress={progress}
                          isDone={isDone}
                          ariaLabel={ringAriaLabel}
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-display text-[20px] sm:text-[22px] text-ink break-words leading-snug">
                              {item.name}
                            </h3>
                            {isDone && (
                              <span
                                style={{ backgroundColor: 'color-mix(in srgb, var(--leaf) 20%, var(--surface))' }}
                                className="inline-flex px-2.5 py-0.5 rounded-full border border-leaf text-moss text-[13px] font-bold"
                              >
                                Ready
                              </span>
                            )}
                          </div>
                          <p className="text-[14px] text-soft leading-snug">
                            <span className="font-bold text-ink">{formatMoney(item.price, currency)}</span> ·{' '}
                            {readyLine}
                          </p>
                          <p className="text-[13px] text-soft">
                            {item.category} · {formatHours(item.hoursWorked)} of work
                          </p>
                        </div>
                      </div>

                      {/* Saved Check Context (Excuse & Re-read Saved Check) */}
                      {hasSavedContext && (
                        <div className="bg-ground/45 border border-line rounded-[16px] p-3.5 text-[14px] space-y-2">
                          {item.note && (
                            <p className="text-soft">
                              <strong className="text-ink">Original excuse: </strong>“{item.note}”
                            </p>
                          )}
                          {item.verdictSummary && (
                            <>
                              <div className="flex flex-wrap items-center gap-2">
                                {item.verdictSummary.verdictTier && (
                                  <span
                                    className={`inline-flex px-2.5 py-0.5 rounded-full text-[13px] font-bold ${
                                      item.verdictSummary.verdictTier === 'skip'
                                        ? 'bg-moss text-moss-ink'
                                        : item.verdictSummary.verdictTier === 'reasonable'
                                          ? 'bg-surface border border-line text-ink'
                                          : 'bg-apricot text-apricot-ink'
                                    }`}
                                  >
                                    {item.verdictSummary.verdictTier === 'skip'
                                      ? 'Let it pass'
                                      : item.verdictSummary.verdictTier === 'reasonable'
                                        ? 'Fair buy'
                                        : 'Wait first'}
                                  </span>
                                )}
                                <p className="font-semibold text-ink">{item.verdictSummary.headline}</p>
                              </div>

                              {isExpanded && (
                                <div className="space-y-2 pt-2 text-soft border-t border-line">
                                  {item.verdictSummary.realityCheck && (
                                    <p className="leading-relaxed">{item.verdictSummary.realityCheck}</p>
                                  )}
                                  {Array.isArray(item.verdictSummary.ownedMatches) &&
                                    item.verdictSummary.ownedMatches.length > 0 && (
                                      <div className="space-y-1">
                                        <strong className="text-ink">Use what you own:</strong>
                                        <ul className="space-y-1 pl-4 list-disc">
                                          {item.verdictSummary.ownedMatches.map((m, idx) => {
                                            const label =
                                              Array.isArray(m?.items) && m.items.length > 0
                                                ? m.items.join(' + ')
                                                : m?.item || '';
                                            if (!label) return null;
                                            return (
                                              <li key={`${label}-${idx}`}>
                                                <span className="font-bold text-ink">{label}</span>
                                                {m?.howToUse ? ` — ${m.howToUse}` : ''}
                                              </li>
                                            );
                                          })}
                                        </ul>
                                      </div>
                                    )}
                                  {(item.verdictSummary.triggerAction || item.verdictSummary.diyWorkaround) && (
                                    <p className="text-moss font-medium">
                                      <strong>Next step: </strong>
                                      {item.verdictSummary.triggerAction || item.verdictSummary.diyWorkaround}
                                    </p>
                                  )}
                                  {item.verdictSummary.deepDiveNote && (
                                    <p className="text-soft">
                                      <strong className="text-ink">Deep-dive workaround: </strong>
                                      {item.verdictSummary.deepDiveNote}
                                    </p>
                                  )}
                                </div>
                              )}

                              <button
                                type="button"
                                aria-expanded={isExpanded}
                                onClick={() => setExpandedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
                                className="min-h-[44px] inline-flex items-center text-[14px] font-bold text-moss underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-lg"
                              >
                                {isExpanded ? 'Hide saved check' : 'Re-read saved check'}
                              </button>
                            </>
                          )}
                        </div>
                      )}

                      {/* Primary Decisions */}
                      {isDone ? (
                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => onLogDecision('skipped', item)}
                            className="min-h-[48px] px-4 py-2.5 rounded-[16px] bg-moss text-moss-ink hover:opacity-95 text-[15px] font-extrabold transition flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apricot"
                          >
                            <Icon name="check" className="w-4 h-4 shrink-0" />
                            <span>Let it pass</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onLogDecision('bought', item)}
                            className="min-h-[48px] px-4 py-2.5 rounded-[16px] bg-surface border-[1.5px] border-line text-ink hover:border-moss text-[15px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
                          >
                            I bought it
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onLogDecision('skipped', item)}
                            className="flex-1 min-w-[180px] min-h-[46px] px-4 py-2.5 rounded-[16px] bg-moss text-moss-ink hover:opacity-95 text-[15px] font-bold transition flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apricot"
                          >
                            <Icon name="check" className="w-4 h-4 shrink-0" />
                            <span>Let it pass · keep {formatMoney(item.price, currency)}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onLogDecision('bought', item)}
                            className="min-h-[44px] px-3 py-2 text-[14px] font-semibold text-soft hover:text-ink underline underline-offset-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-xl"
                          >
                            I bought it
                          </button>
                        </div>
                      )}

                      {/* Secondary Controls Row (+24h, Remind, Link, Edit, Discard) */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-line">
                        <button
                          type="button"
                          onClick={() => onExtend(item.id, 24)}
                          className="min-h-[44px] px-2.5 py-2 rounded-[14px] bg-ground/50 border border-line hover:border-moss text-ink text-[13px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
                        >
                          +24h
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            downloadCoolingReminderIcs(item, currency);
                            onDownloadReminder();
                          }}
                          title="Download a .ics calendar reminder for when this wait ends"
                          aria-label={`Download calendar reminder for ${item.name}`}
                          className="min-h-[44px] px-2.5 py-2 rounded-[14px] bg-ground/50 border border-line hover:border-moss text-ink text-[13px] font-bold transition inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
                        >
                          <Icon name="calendar" className="w-4 h-4 shrink-0" />
                          <span>Remind</span>
                        </button>
                        {item.url && (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[44px] px-2.5 py-2 rounded-[14px] bg-ground/50 border border-line hover:border-moss text-moss text-[13px] font-bold transition inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
                          >
                            <span>Link</span>
                            <Icon name="externalLink" className="w-4 h-4 shrink-0" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => startEdit(item)}
                          title="Edit item details"
                          aria-label={`Edit ${item.name}`}
                          className="min-h-[44px] px-2.5 py-2 rounded-[14px] bg-ground/50 border border-line hover:border-moss text-soft hover:text-ink text-[13px] font-semibold transition inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
                        >
                          <Icon name="edit" className="w-4 h-4 shrink-0" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDiscard(item)}
                          title="Discard without logging to Kept"
                          aria-label={`Discard ${item.name} without logging`}
                          className="min-h-[44px] px-2.5 py-2 rounded-[14px] bg-ground/50 border border-line hover:border-clay text-soft hover:text-clay text-[13px] font-semibold transition inline-flex items-center gap-1 ml-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay"
                        >
                          <Icon name="trash" className="w-4 h-4 shrink-0" />
                          <span>Discard</span>
                        </button>
                      </div>
                    </>
                  )}
                </article>
              );
            })}
          </div>

          {/* Derived Money Waiting Total */}
          <div className="flex items-baseline justify-between gap-2 px-1 pt-1">
            <span className="text-[15px] font-semibold text-soft">Waiting right now</span>
            <strong className="font-display text-[28px] text-moss">
              {formatMoney(waitingTotal, currency)}
            </strong>
          </div>
        </>
      )}
    </div>
  );
}
