import { useEffect, useRef, useState } from 'react';
import {
  CHECK_IN_REGRET_REASONS,
  CHECK_IN_USAGE_OPTIONS,
  CHECK_IN_WORTH_IT_REASONS
} from '../data/catalog.js';
import { runProviderDebriefTurn } from '../api/aiClient.js';
import { buildDebriefMessages } from '../api/prompt.js';
import { formatUsageLabel, REGRET_OPTIONS } from '../utils/analytics.js';
import { formatMoney } from '../utils/format.js';
import { Icon } from './Icon.jsx';

export function RegretCheckInModal({
  entry,
  queueInfo = null,
  currency,
  profile,
  hasAnyApiKey,
  activeProviderName,
  apiKeys,
  settings,
  onSaveCheckIn,
  onSaveDebriefTakeaway,
  onSnoozeGate,
  onClose,
  onOpenSettings,
  showToast
}) {
  const [rating, setRating] = useState(entry?.regretRating || '');
  const [usage, setUsage] = useState(entry?.checkInUsage || '');
  const [reasons, setReasons] = useState(Array.isArray(entry?.checkInReasons) ? entry.checkInReasons : []);
  const [note, setNote] = useState(entry?.checkInNote || '');

  // Step 2: Optional Conversational AI Debrief
  const [step, setStep] = useState('structured'); // 'structured' | 'debrief'
  const [messages, setMessages] = useState(() =>
    Array.isArray(entry?.checkInDebrief?.messages) ? entry.checkInDebrief.messages : []
  );
  const [replyDraft, setReplyDraft] = useState('');
  const [isAiThinking, setIsAiThinking] = useState(false);
  const [debriefError, setDebriefError] = useState('');
  const [takeawayDraft, setTakeawayDraft] = useState(entry?.checkInDebrief?.takeaway || '');
  const [suggestedRule, setSuggestedRule] = useState('');
  const [includeSuggestedRule, setIncludeSuggestedRule] = useState(true);
  const [suggestedPattern, setSuggestedPattern] = useState('');
  const [includeSuggestedPattern, setIncludeSuggestedPattern] = useState(true);
  const [savedTakeaway, setSavedTakeaway] = useState(false);

  const abortRef = useRef(null);
  const chatEndRef = useRef(null);

  // Reset form if entry changes (e.g. advancing from 1 of 2 to 2 of 2 in soft-gate queue)
  useEffect(() => {
    setRating(entry?.regretRating || '');
    setUsage(entry?.checkInUsage || '');
    setReasons(Array.isArray(entry?.checkInReasons) ? entry.checkInReasons : []);
    setNote(entry?.checkInNote || '');
    setStep('structured');
    setMessages(Array.isArray(entry?.checkInDebrief?.messages) ? entry.checkInDebrief.messages : []);
    setReplyDraft('');
    setIsAiThinking(false);
    setDebriefError('');
    setTakeawayDraft(entry?.checkInDebrief?.takeaway || '');
    setSuggestedRule('');
    setSuggestedPattern('');
    setSavedTakeaway(false);
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, [entry?.id]);

  useEffect(() => {
    if (step === 'debrief') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages, step, isAiThinking]);

  useEffect(() => {
    if (!entry) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [entry, onClose]);

  if (!entry) return null;

  const daysAgo = entry.resolvedAt
    ? Math.max(0, Math.floor((Date.now() - entry.resolvedAt) / 86400000))
    : 30;
  const hasMirrorContext = Boolean(entry.note || entry.estimatedUses > 0 || entry.thirtyDayForecast);
  const reasonOptions = rating === 'worth_it' ? CHECK_IN_WORTH_IT_REASONS : CHECK_IN_REGRET_REASONS;

  const toggleReason = (reason) => {
    setReasons((prev) => (prev.includes(reason) ? prev.filter((r) => r !== reason) : [...prev, reason]));
  };

  const buildCheckInPayload = (overrideMessages = messages, overrideTakeaway = takeawayDraft) => ({
    regretRating: rating,
    checkInUsage: usage,
    checkInReasons: reasons,
    checkInNote: note.trim(),
    checkInDebrief:
      overrideMessages.length > 0 || overrideTakeaway.trim()
        ? {
            messages: overrideMessages,
            takeaway: overrideTakeaway.trim()
          }
        : entry.checkInDebrief || null
  });

  const runDebriefTurn = async (nextConversation, requestWrapUp = false) => {
    if (!hasAnyApiKey) return;
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsAiThinking(true);
    setDebriefError('');

    const debriefMessages = buildDebriefMessages({
      entry,
      checkIn: {
        rating,
        usageLabel: formatUsageLabel(usage),
        reasons,
        note: note.trim()
      },
      profile,
      currency,
      bluntness: settings?.bluntness || 'playful',
      conversation: nextConversation,
      requestWrapUp
    });

    try {
      const result = await runProviderDebriefTurn({
        apiKeys,
        settings,
        debriefMessages,
        signal: controller.signal
      });

      if (result.ok && result.debrief) {
        const updatedMsgs = [...nextConversation, { role: 'assistant', content: result.debrief.reply }];
        setMessages(updatedMsgs);
        if (result.debrief.suggestedTakeaway) {
          setTakeawayDraft(result.debrief.suggestedTakeaway);
        }
        if (result.debrief.suggestedRule) {
          setSuggestedRule(result.debrief.suggestedRule);
          setIncludeSuggestedRule(true);
        }
        if (result.debrief.suggestedRegretPattern) {
          setSuggestedPattern(result.debrief.suggestedRegretPattern);
          setIncludeSuggestedPattern(true);
        }
      } else {
        setDebriefError(result.error?.message || 'AI debrief failed — you can still write your own takeaway below.');
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setDebriefError(err?.message || 'AI debrief failed — you can still write your own takeaway below.');
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setIsAiThinking(false);
    }
  };

  const handleOpenDebrief = () => {
    if (!rating) {
      showToast('Pick Worth it, Meh, or Regret first.', 'rose');
      return;
    }
    setStep('debrief');
    if (hasAnyApiKey && messages.length === 0) {
      runDebriefTurn([], false);
    }
  };

  const handleSendReply = (e) => {
    e.preventDefault();
    const cleaned = replyDraft.trim();
    if (!cleaned || isAiThinking) return;
    const nextConversation = [...messages, { role: 'user', content: cleaned }];
    setMessages(nextConversation);
    setReplyDraft('');
    runDebriefTurn(nextConversation, false);
  };

  const handleWrapUp = () => {
    if (isAiThinking) return;
    runDebriefTurn(messages, true);
  };

  const handleSaveStructuredOnly = () => {
    if (!rating) {
      showToast('Pick Worth it, Meh, or Regret first.', 'rose');
      return;
    }
    onSaveCheckIn(entry.id, buildCheckInPayload());
  };

  const handleFinishDebrief = (shouldSaveTakeaway) => {
    if (shouldSaveTakeaway && takeawayDraft.trim() && !savedTakeaway) {
      onSaveDebriefTakeaway({
        takeaway: takeawayDraft.trim(),
        rule: includeSuggestedRule ? suggestedRule.trim() : '',
        regretPattern: includeSuggestedPattern ? suggestedPattern.trim() : '',
        sourceItemName: entry.name
      });
      setSavedTakeaway(true);
    }
    onSaveCheckIn(entry.id, buildCheckInPayload(messages, shouldSaveTakeaway ? takeawayDraft : ''));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkin-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/60 backdrop-blur-sm p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-white dark:bg-zinc-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-zinc-800 shadow-2xl p-5 sm:p-6 space-y-4">
        {/* Top Bar */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-200 text-[10px] font-extrabold uppercase tracking-wider">
                <Icon name="clock" className="w-3 h-3" />
                <span>{queueInfo?.isGate ? 'Accountability Check-In' : '30-Day Check-In'}</span>
              </span>
              {queueInfo && queueInfo.total > 1 && (
                <span className="text-[11px] font-bold text-stone-500 dark:text-zinc-400">
                  {queueInfo.currentIndex + 1} of {queueInfo.total}
                </span>
              )}
            </div>
            <h2 id="checkin-modal-title" className="text-lg font-extrabold text-zinc-900 dark:text-white leading-snug">
              {queueInfo?.isGate
                ? `Before your next check, how’s “${entry.name}” going?`
                : `How’s “${entry.name}” going?`}
            </h2>
            <p className="text-xs text-stone-600 dark:text-zinc-400 mt-0.5">
              {formatMoney(entry.price, currency)} • {entry.category} •{' '}
              {daysAgo === 0 ? 'Bought today' : `Bought ${daysAgo} day${daysAgo === 1 ? '' : 's'} ago`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close check-in"
            className="p-1.5 rounded-xl text-stone-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-zinc-800 transition"
          >
            <Icon name="x" className="w-4 h-4" />
          </button>
        </div>

        {/* Mirror Card: Original Excuse, Estimate & 30-Day Forecast */}
        {hasMirrorContext && (
          <div className="bg-stone-50 dark:bg-zinc-800/60 border border-stone-200/80 dark:border-zinc-700 rounded-2xl p-3.5 text-xs space-y-1.5">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-stone-500 dark:text-zinc-400">
              What you expected when buying
            </div>
            {entry.note && (
              <p className="text-stone-700 dark:text-zinc-200">
                <strong className="text-zinc-900 dark:text-white">Your excuse: </strong>“{entry.note}”
              </p>
            )}
            {entry.estimatedUses > 0 && (
              <p className="text-stone-700 dark:text-zinc-200">
                <strong className="text-zinc-900 dark:text-white">Claimed usage: </strong>
                {entry.estimatedUses}x / year
              </p>
            )}
            {entry.thirtyDayForecast && (
              <p className="text-amber-900 dark:text-amber-200/90">
                <strong>Original 30-day forecast: </strong>
                {entry.thirtyDayForecast}
              </p>
            )}
          </div>
        )}

        {/* STEP 1: STRUCTURED CHECK-IN */}
        {step === 'structured' && (
          <div className="space-y-4">
            {/* Verdict */}
            <div>
              <span className="block text-xs font-bold text-stone-700 dark:text-zinc-300 mb-1.5">
                Honest verdict now:
              </span>
              <div className="grid grid-cols-3 gap-2">
                {REGRET_OPTIONS.map((opt) => {
                  const active = rating === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setRating(opt.id);
                        setReasons([]);
                      }}
                      className={`py-2.5 px-2 rounded-2xl text-xs font-extrabold border transition ${
                        active
                          ? opt.id === 'regret'
                            ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                            : opt.id === 'worth_it'
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                              : 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100 shadow-sm'
                          : 'bg-stone-50 dark:bg-zinc-800/70 border-stone-200 dark:border-zinc-700 text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {opt.emoji} {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Actual Usage */}
            <div>
              <span className="block text-xs font-bold text-stone-700 dark:text-zinc-300 mb-1.5">
                How much have you actually used it?
              </span>
              <div className="flex flex-wrap gap-1.5">
                {CHECK_IN_USAGE_OPTIONS.map((opt) => {
                  const active = usage === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setUsage(active ? '' : opt.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                        active
                          ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                          : 'bg-stone-50 dark:bg-zinc-800/70 border-stone-200 dark:border-zinc-700 text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Context-Aware Why Chips */}
            {rating && (
              <div>
                <span className="block text-xs font-bold text-stone-700 dark:text-zinc-300 mb-1.5">
                  {rating === 'worth_it' ? 'What made it worth it?' : 'Why did it disappoint or feel meh?'}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {reasonOptions.map((reason) => {
                    const active = reasons.includes(reason);
                    return (
                      <button
                        key={reason}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleReason(reason)}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition ${
                          active
                            ? rating === 'worth_it'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-rose-600 text-white border-rose-600'
                            : 'bg-stone-50 dark:bg-zinc-800/70 border-stone-200 dark:border-zinc-700 text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800'
                        }`}
                      >
                        {reason}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Reflection Note */}
            <div>
              <label htmlFor="checkin-note" className="block text-xs font-bold text-stone-700 dark:text-zinc-300 mb-1">
                Quick reflection (optional)
              </label>
              <input
                id="checkin-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Anything to remember next time you're tempted?"
                className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
              />
            </div>

            {/* Actions */}
            <div className="space-y-2 pt-1">
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={!rating}
                  onClick={handleSaveStructuredOnly}
                  className="flex-1 py-3 px-4 rounded-2xl bg-zinc-900 dark:bg-zinc-100 hover:opacity-90 disabled:opacity-40 text-white dark:text-zinc-900 font-extrabold text-xs transition"
                >
                  {queueInfo?.isGate
                    ? queueInfo.currentIndex + 1 < queueInfo.total
                      ? 'Save & Next Overdue Item'
                      : 'Save & Run Reality Check'
                    : 'Save Check-In'}
                </button>
                <button
                  type="button"
                  disabled={!rating}
                  onClick={handleOpenDebrief}
                  className="py-3 px-4 rounded-2xl bg-amber-100 dark:bg-amber-950/70 hover:bg-amber-200/80 dark:hover:bg-amber-900/70 disabled:opacity-40 text-amber-950 dark:text-amber-200 border border-amber-200 dark:border-amber-800 font-extrabold text-xs transition flex items-center justify-center gap-1.5"
                >
                  <Icon name="message" className="w-3.5 h-3.5" />
                  <span>Go Deeper (Debrief)</span>
                </button>
              </div>

              {queueInfo?.isGate && onSnoozeGate && (
                <button
                  type="button"
                  onClick={onSnoozeGate}
                  className="w-full py-2 text-xs font-semibold text-stone-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition"
                >
                  Snooze 24h &amp; run my Reality Check now
                </button>
              )}
            </div>
          </div>
        )}

        {/* STEP 2: OPTIONAL CONVERSATIONAL AI DEBRIEF */}
        {step === 'debrief' && (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep('structured')}
                className="text-xs font-bold text-stone-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white underline"
              >
                ← Back to check-in
              </button>
              <span className="text-[11px] font-bold text-stone-500 dark:text-zinc-400">
                {hasAnyApiKey ? `Debrief with ${activeProviderName}` : 'Guided Self-Debrief (Offline)'}
              </span>
            </div>

            {hasAnyApiKey ? (
              <>
                <div className="bg-stone-50 dark:bg-zinc-950/60 border border-stone-200 dark:border-zinc-800 rounded-2xl p-3.5 space-y-2.5 max-h-60 overflow-y-auto">
                  {messages.map((m, idx) => (
                    <div
                      key={idx}
                      className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[88%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed ${
                          m.role === 'user'
                            ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-medium'
                            : 'bg-white dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-stone-800 dark:text-zinc-200'
                        }`}
                      >
                        {m.content}
                      </div>
                    </div>
                  ))}
                  {isAiThinking && (
                    <div className="text-xs text-stone-500 dark:text-zinc-400 italic px-1">
                      Thinking about your pattern...
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                {debriefError && (
                  <p className="text-xs text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl px-3 py-2">
                    {debriefError}
                  </p>
                )}

                <form onSubmit={handleSendReply} className="flex gap-2">
                  <input
                    type="text"
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    disabled={isAiThinking}
                    placeholder="Reply honestly..."
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
                  />
                  <button
                    type="submit"
                    disabled={!replyDraft.trim() || isAiThinking}
                    className="px-3.5 py-2.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 disabled:opacity-40 text-white dark:text-zinc-900 text-xs font-bold flex items-center gap-1"
                  >
                    <Icon name="send" className="w-3.5 h-3.5" />
                    <span>Send</span>
                  </button>
                </form>

                {messages.length >= 1 && !takeawayDraft && (
                  <button
                    type="button"
                    disabled={isAiThinking}
                    onClick={handleWrapUp}
                    className="text-xs font-bold text-amber-800 dark:text-amber-300 hover:underline"
                  >
                    Wrap up now &amp; distill a takeaway →
                  </button>
                )}
              </>
            ) : (
              <div className="bg-stone-50 dark:bg-zinc-800/60 border border-stone-200 dark:border-zinc-700 rounded-2xl p-4 space-y-2 text-xs text-stone-700 dark:text-zinc-300">
                <div className="font-extrabold text-zinc-900 dark:text-white">Quick Reflection Prompts</div>
                <ul className="list-disc pl-4 space-y-1">
                  <li>What mood or situation right before buying made this feel more urgent than it was?</li>
                  <li>What one short rule would have helped you make the better call?</li>
                </ul>
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSettings();
                    }}
                    className="text-[11px] font-bold underline text-zinc-800 dark:text-zinc-200 pt-1"
                  >
                    Add a Claude or Gemini key in Settings for live conversational AI debriefs
                  </button>
                )}
              </div>
            )}

            {/* Editable Takeaway Saver */}
            <div className="bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/70 rounded-2xl p-3.5 space-y-2.5">
              <label
                htmlFor="debrief-takeaway"
                className="block text-xs font-extrabold text-amber-950 dark:text-amber-200"
              >
                Lesson to save to My Patterns (editable)
              </label>
              <input
                id="debrief-takeaway"
                type="text"
                value={takeawayDraft}
                onChange={(e) => setTakeawayDraft(e.target.value)}
                placeholder="e.g., Skip sale clothes I wouldn't pay full price for on a calm Tuesday."
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-amber-200 dark:border-amber-800 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />

              {suggestedRule && (
                <label className="flex items-start gap-2 text-[11px] text-amber-950 dark:text-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSuggestedRule}
                    onChange={(e) => setIncludeSuggestedRule(e.target.checked)}
                    className="mt-0.5 rounded"
                  />
                  <span>
                    Also add guardrail rule: <strong>“{suggestedRule}”</strong>
                  </span>
                </label>
              )}

              {suggestedPattern && (
                <label className="flex items-start gap-2 text-[11px] text-amber-950 dark:text-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSuggestedPattern}
                    onChange={(e) => setIncludeSuggestedPattern(e.target.checked)}
                    className="mt-0.5 rounded"
                  />
                  <span>
                    Also tag regret pattern: <strong>{suggestedPattern}</strong>
                  </span>
                </label>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              {takeawayDraft.trim() ? (
                <button
                  type="button"
                  onClick={() => handleFinishDebrief(true)}
                  className="flex-1 py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs transition"
                >
                  Save Lesson &amp; Complete Check-In
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleFinishDebrief(false)}
                  className="flex-1 py-3 px-4 rounded-2xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-extrabold text-xs transition"
                >
                  Complete Check-In
                </button>
              )}
              {takeawayDraft.trim() && (
                <button
                  type="button"
                  onClick={() => handleFinishDebrief(false)}
                  className="py-3 px-4 rounded-2xl border border-stone-200 dark:border-zinc-700 text-stone-700 dark:text-zinc-300 font-bold text-xs"
                >
                  Save Without Lesson
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
