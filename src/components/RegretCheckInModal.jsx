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

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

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
  const [ratingError, setRatingError] = useState('');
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
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // Reset form if entry changes (e.g. advancing from 1 of 2 to 2 of 2 in soft-gate queue)
  useEffect(() => {
    setRating(entry?.regretRating || '');
    setRatingError('');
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

  // Save & restore opener focus on modal mount/unmount, and attach keyboard trap + Escape once
  useEffect(() => {
    previousFocusRef.current = document.activeElement;

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current?.();
        return;
      }
      const dialogEl = dialogRef.current;
      if (e.key === 'Tab' && dialogEl) {
        const focusables = Array.from(dialogEl.querySelectorAll(FOCUSABLE_SELECTOR));
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !dialogEl.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !dialogEl.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, []);

  // Move focus into the dialog when opening or advancing to the next queued entry
  useEffect(() => {
    if (!entry?.id) return;
    const dialogEl = dialogRef.current;
    if (!dialogEl) return;
    const focusables = dialogEl.querySelectorAll(FOCUSABLE_SELECTOR);
    if (focusables.length > 0) {
      focusables[0].focus();
    } else {
      dialogEl.focus();
    }
  }, [entry?.id]);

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
      setRatingError('Pick Worth it, Meh, or Regret first.');
      showToast('Pick Worth it, Meh, or Regret first.', 'rose');
      return;
    }
    setRatingError('');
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
      setRatingError('Pick Worth it, Meh, or Regret first.');
      showToast('Pick Worth it, Meh, or Regret first.', 'rose');
      return;
    }
    setRatingError('');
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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-surface rounded-t-[24px] sm:rounded-[24px] border border-line p-5 sm:p-6 space-y-4 outline-none"
      >
        {/* Top Bar */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-apricot text-apricot-ink text-[13px] font-bold">
                <Icon name="clock" className="w-3.5 h-3.5" />
                <span>{queueInfo?.isGate ? 'Accountability check-in' : '30-day check-in'}</span>
              </span>
              {queueInfo && queueInfo.total > 1 && (
                <span className="text-[13px] font-bold text-soft">
                  {queueInfo.currentIndex + 1} of {queueInfo.total}
                </span>
              )}
            </div>
            <h2
              id="checkin-modal-title"
              className="font-display text-[24px] sm:text-[28px] text-ink leading-snug"
            >
              {queueInfo?.isGate
                ? `Before your next check, how’s “${entry.name}” going?`
                : `How’s “${entry.name}” going?`}
            </h2>
            <p className="text-[14px] text-soft">
              {formatMoney(entry.price, currency)} · {entry.category} ·{' '}
              {daysAgo === 0 ? 'Bought today' : `Bought ${daysAgo} day${daysAgo === 1 ? '' : 's'} ago`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close check-in"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full text-soft hover:text-ink border border-transparent hover:border-line-strong transition shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
          >
            <Icon name="x" className="w-5 h-5" />
          </button>
        </div>

        {/* Mirror Card: Original Excuse, Estimate & 30-Day Forecast */}
        {hasMirrorContext && (
          <div className="bg-ground/50 border border-line rounded-[16px] p-4 text-[14px] space-y-1.5">
            <div className="text-[13px] font-bold text-soft">What you expected when buying</div>
            {entry.note && (
              <p className="text-ink">
                <strong>Your excuse: </strong>“{entry.note}”
              </p>
            )}
            {entry.estimatedUses > 0 && (
              <p className="text-ink">
                <strong>Claimed usage: </strong>
                {entry.estimatedUses}× / year
              </p>
            )}
            {entry.thirtyDayForecast && (
              <p className="text-soft">
                <strong className="text-ink">Original 30-day forecast: </strong>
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
              <span className="block text-[14px] font-bold text-soft mb-2">Honest verdict now</span>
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
                        setRatingError('');
                        setReasons([]);
                      }}
                      className={`min-h-[52px] py-3 px-2 rounded-[16px] text-[15px] font-extrabold border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                        active
                          ? opt.id === 'regret'
                            ? 'bg-surface border-2 border-clay text-clay'
                            : opt.id === 'worth_it'
                              ? 'bg-moss text-moss-ink border-moss'
                              : 'bg-ground border-[1.5px] border-ink text-ink'
                          : 'bg-ground/40 border-line-strong text-ink hover:border-moss'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {ratingError && (
                <p role="alert" className="text-[14px] font-semibold text-clay mt-2">
                  {ratingError}
                </p>
              )}
            </div>

            {/* Actual Usage */}
            <div>
              <span className="block text-[14px] font-bold text-soft mb-2">
                How much have you actually used it?
              </span>
              <div className="flex flex-wrap gap-2">
                {CHECK_IN_USAGE_OPTIONS.map((opt) => {
                  const active = usage === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setUsage(active ? '' : opt.id)}
                      className={`min-h-[44px] px-3.5 py-2 rounded-full text-[14px] font-semibold border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                        active
                          ? 'bg-moss text-moss-ink border-moss'
                          : 'bg-surface border-line-strong text-ink hover:border-moss'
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
                <span className="block text-[14px] font-bold text-soft mb-2">
                  {rating === 'worth_it' ? 'What made it worth it?' : 'Why did it disappoint or feel meh?'}
                </span>
                <div className="flex flex-wrap gap-2">
                  {reasonOptions.map((reason) => {
                    const active = reasons.includes(reason);
                    return (
                      <button
                        key={reason}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleReason(reason)}
                        className={`min-h-[44px] px-3.5 py-2 rounded-full text-[14px] font-semibold border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                          active
                            ? rating === 'worth_it'
                              ? 'bg-moss text-moss-ink border-moss'
                              : 'bg-surface border-2 border-clay text-clay font-bold'
                            : 'bg-surface border-line-strong text-ink hover:border-moss'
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
              <label htmlFor="checkin-note" className="block text-[14px] font-bold text-soft mb-1.5">
                Quick reflection (optional)
              </label>
              <input
                id="checkin-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Anything to remember next time you're tempted?"
                className="w-full min-h-[46px] px-4 py-2.5 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
              />
            </div>

            {/* Actions */}
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  disabled={!rating}
                  onClick={handleSaveStructuredOnly}
                  className="flex-1 min-h-[52px] py-3 px-4 rounded-[16px] bg-moss text-moss-ink hover:opacity-95 disabled:opacity-45 font-extrabold text-[15px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apricot"
                >
                  {queueInfo?.isGate
                    ? queueInfo.currentIndex + 1 < queueInfo.total
                      ? 'Save & next overdue item'
                      : 'Save & run Check'
                    : 'Save check-in'}
                </button>
                <button
                  type="button"
                  onClick={handleOpenDebrief}
                  className="min-h-[52px] py-3 px-4 rounded-[16px] bg-surface hover:bg-ground/60 text-moss border-[1.5px] border-moss font-bold text-[15px] transition inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
                >
                  <Icon name="message" className="w-4 h-4 shrink-0" />
                  <span>Go deeper (debrief)</span>
                </button>
              </div>

              {queueInfo?.isGate && onSnoozeGate && (
                <button
                  type="button"
                  onClick={onSnoozeGate}
                  className="w-full min-h-[48px] py-2.5 px-4 rounded-[16px] bg-surface border-[1.5px] border-line-strong text-ink hover:border-moss text-[15px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
                >
                  Snooze 24h &amp; run my check now
                </button>
              )}
            </div>
          </div>
        )}

        {/* STEP 2: OPTIONAL CONVERSATIONAL AI DEBRIEF */}
        {step === 'debrief' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep('structured')}
                className="min-h-[44px] inline-flex items-center gap-1.5 text-[14px] font-bold text-moss underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-lg px-1"
              >
                <Icon name="arrowLeft" className="w-4 h-4" />
                <span>Back to check-in</span>
              </button>
              <span className="text-[13px] font-bold text-soft">
                {hasAnyApiKey ? `Debrief with ${activeProviderName}` : 'Guided self-debrief'}
              </span>
            </div>

            {hasAnyApiKey ? (
              <>
                <div className="bg-ground/45 border border-line rounded-[16px] p-3.5 space-y-2.5 max-h-60 overflow-y-auto">
                  {messages.map((m, idx) => (
                    <div
                      key={idx}
                      className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[88%] px-3.5 py-2.5 rounded-[16px] text-[14px] leading-relaxed ${
                          m.role === 'user'
                            ? 'bg-moss text-moss-ink font-semibold'
                            : 'bg-surface border border-line text-ink'
                        }`}
                      >
                        {m.content}
                      </div>
                    </div>
                  ))}
                  {isAiThinking && (
                    <div className="text-[14px] text-soft italic px-1">
                      Thinking about your pattern…
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                {debriefError && (
                  <p role="alert" className="text-[14px] text-clay bg-surface border border-clay rounded-[14px] px-3.5 py-2.5 font-semibold">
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
                    className="flex-1 min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] text-ink focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
                  />
                  <button
                    type="submit"
                    disabled={!replyDraft.trim() || isAiThinking}
                    className="min-h-[46px] px-4 py-2.5 rounded-[16px] bg-moss text-moss-ink disabled:opacity-40 text-[14px] font-bold inline-flex items-center gap-1.5"
                  >
                    <Icon name="send" className="w-4 h-4" />
                    <span>Send</span>
                  </button>
                </form>

                {messages.length >= 1 && !takeawayDraft && (
                  <button
                    type="button"
                    disabled={isAiThinking}
                    onClick={handleWrapUp}
                    className="min-h-[44px] inline-flex items-center text-[14px] font-bold text-moss underline underline-offset-2"
                  >
                    Wrap up now &amp; distil a takeaway →
                  </button>
                )}
              </>
            ) : (
              <div className="bg-ground/50 border border-line rounded-[16px] p-4 space-y-2 text-[14px] text-soft">
                <div className="font-bold text-ink">Quick reflection prompts</div>
                <ul className="list-disc pl-5 space-y-1">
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
                    className="min-h-[44px] inline-flex items-center text-[14px] font-bold underline text-moss pt-1"
                  >
                    Add a Claude or Gemini key in Settings for live AI debriefs
                  </button>
                )}
              </div>
            )}

            {/* Editable Takeaway Saver */}
            <div className="bg-ground/50 border border-line rounded-[16px] p-4 space-y-2.5">
              <label htmlFor="debrief-takeaway" className="block text-[14px] font-bold text-ink">
                Lesson to save to Patterns (editable)
              </label>
              <input
                id="debrief-takeaway"
                type="text"
                value={takeawayDraft}
                onChange={(e) => setTakeawayDraft(e.target.value)}
                placeholder="e.g., Skip sale clothes I wouldn't pay full price for on a calm Tuesday."
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-[14px] bg-surface border border-line-strong text-[14px] text-ink focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
              />

              {suggestedRule && (
                <label className="flex items-start gap-2.5 text-[14px] text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSuggestedRule}
                    onChange={(e) => setIncludeSuggestedRule(e.target.checked)}
                    className="mt-1 w-4 h-4 rounded accent-moss"
                  />
                  <span>
                    Also add guardrail rule: <strong>“{suggestedRule}”</strong>
                  </span>
                </label>
              )}

              {suggestedPattern && (
                <label className="flex items-start gap-2.5 text-[14px] text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSuggestedPattern}
                    onChange={(e) => setIncludeSuggestedPattern(e.target.checked)}
                    className="mt-1 w-4 h-4 rounded accent-moss"
                  />
                  <span>
                    Also tag regret pattern: <strong>{suggestedPattern}</strong>
                  </span>
                </label>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              {takeawayDraft.trim() ? (
                <button
                  type="button"
                  onClick={() => handleFinishDebrief(true)}
                  className="flex-1 min-h-[52px] py-3 px-4 rounded-[16px] bg-moss text-moss-ink hover:opacity-95 font-extrabold text-[15px] transition"
                >
                  Save lesson &amp; complete check-in
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleFinishDebrief(false)}
                  className="flex-1 min-h-[52px] py-3 px-4 rounded-[16px] bg-moss text-moss-ink hover:opacity-95 font-extrabold text-[15px] transition"
                >
                  Complete check-in
                </button>
              )}
              {takeawayDraft.trim() && (
                <button
                  type="button"
                  onClick={() => handleFinishDebrief(false)}
                  className="min-h-[52px] py-3 px-4 rounded-[16px] border border-line-strong text-ink hover:border-moss font-bold text-[15px] transition"
                >
                  Save without lesson
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
