import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildExternalAlternativesPrompt,
  MAX_ALTERNATIVES_CHAT_TURNS
} from '../api/prompt.js';
import { Icon } from './Icon.jsx';

export function AlternativesDeepDive({
  verdict,
  inventory = [],
  profile = null,
  hasAnyApiKey = false,
  activeProviderName = 'AI',
  messages = [],
  isLoading = false,
  error = '',
  onSendMessage,
  onCancel,
  onAddOwnedItem,
  onOpenSettings,
  showToast
}) {
  const [isExpanded, setIsExpanded] = useState(messages.length > 0);
  const [draft, setDraft] = useState('');
  const [showExternalPreview, setShowExternalPreview] = useState(false);
  const [externalFocus, setExternalFocus] = useState('');

  const inputRef = useRef(null);
  const chatEndRef = useRef(null);

  const snapshot = verdict?.snapshot;
  const currency = snapshot?.currency || '£';
  const itemName = snapshot?.name || 'this item';

  const ownedLowerSet = useMemo(
    () =>
      new Set(
        (Array.isArray(inventory) ? inventory : [])
          .map((i) => String(i?.name || '').trim().toLowerCase())
          .filter(Boolean)
      ),
    [inventory]
  );

  const completedTurns = useMemo(
    () => messages.filter((m) => m.role === 'assistant').length,
    [messages]
  );
  const reachedCap = completedTurns >= MAX_ALTERNATIVES_CHAT_TURNS;

  useEffect(() => {
    setDraft('');
    setExternalFocus('');
    setShowExternalPreview(false);
    setIsExpanded(messages.length > 0);
  }, [verdict]);

  useEffect(() => {
    if (messages.length > 0) {
      setIsExpanded(true);
    }
  }, [messages.length]);

  useEffect(() => {
    if (isExpanded && (messages.length > 0 || isLoading)) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages, isLoading, isExpanded]);

  const firstOwnedMatchLabel = useMemo(() => {
    const first = Array.isArray(verdict?.ownedMatches) ? verdict.ownedMatches[0] : null;
    if (!first) return '';
    if (Array.isArray(first.items) && first.items.length > 0) {
      return first.items.join(' + ');
    }
    return first.item || '';
  }, [verdict?.ownedMatches]);

  const quickPrompts = useMemo(() => {
    const shortMatch =
      firstOwnedMatchLabel.length > 28
        ? `${firstOwnedMatchLabel.slice(0, 26)}…`
        : firstOwnedMatchLabel;

    return [
      firstOwnedMatchLabel
        ? {
            id: 'diy',
            label: `Step-by-step with my ${shortMatch}`,
            prompt: `Walk me through step-by-step how to cover "${itemName}" using my ${firstOwnedMatchLabel}. Keep it practical and realistic.`
          }
        : {
            id: 'diy',
            label: 'What might I already own?',
            prompt: `What common everyday items or DIY combos might I already have at home that could cover "${itemName}" without buying anything?`
          },
      {
        id: 'zero',
        label: `Solve root problem (${currency}0)`,
        prompt: `What is the underlying problem I'm trying to solve with "${itemName}", and how can I test or fix it for ${currency}0 (habit tweak, borrowing, library, or free tool)?`
      },
      {
        id: 'minimal',
        label: 'Cheapest / secondhand / repair',
        prompt: `If I genuinely still need the function of "${itemName}" after waiting, what is the simplest bare-bones, repairable, or secondhand option and what specs actually matter (no hype or upsells)?`
      }
    ];
  }, [firstOwnedMatchLabel, itemName, currency]);

  const externalPromptText = useMemo(
    () =>
      buildExternalAlternativesPrompt({
        snapshot,
        verdict,
        inventory,
        profile,
        focus: externalFocus,
        conversation: messages
      }),
    [snapshot, verdict, inventory, profile, externalFocus, messages]
  );

  const copyTextToClipboard = async (text, toastMsg) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        try {
          ta.select();
          const copied = typeof document.execCommand === 'function' && document.execCommand('copy');
          if (!copied) {
            throw new Error('Clipboard copy unsupported or denied');
          }
        } finally {
          document.body.removeChild(ta);
        }
      }
      showToast?.(toastMsg, 'emerald');
    } catch {
      setShowExternalPreview(true);
      showToast?.('Could not auto-copy — copy the prompt preview below.', 'dark');
    }
  };

  const handleCopyExternal = (overrideFocus = null) => {
    const hasExplicitFocus = typeof overrideFocus === 'string';
    const focusToUse = hasExplicitFocus ? overrideFocus : externalFocus;
    if (hasExplicitFocus) setExternalFocus(overrideFocus);
    const promptToCopy = buildExternalAlternativesPrompt({
      snapshot,
      verdict,
      inventory,
      profile,
      focus: focusToUse,
      conversation: messages
    });
    copyTextToClipboard(
      promptToCopy,
      hasExplicitFocus && overrideFocus
        ? 'Tailored alternatives prompt copied! Paste into Claude, ChatGPT, or Gemini.'
        : 'Deep-dive alternatives prompt copied! Paste into Claude, ChatGPT, or Gemini.'
    );
  };

  const handleChipClick = (chip) => {
    if (!hasAnyApiKey) {
      handleCopyExternal(chip.prompt);
      return;
    }
    if (isLoading || reachedCap) return;
    setIsExpanded(true);
    onSendMessage?.(chip.prompt);
  };

  const handleOpenConstraintInput = () => {
    setIsExpanded(true);
    setTimeout(() => {
      inputRef.current?.focus();
    }, 40);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || isLoading || reachedCap || !hasAnyApiKey) return;
    setDraft('');
    setIsExpanded(true);
    onSendMessage?.(cleaned);
  };

  if (!verdict || !snapshot) return null;

  const latestMessage = messages.length > 0 ? messages[messages.length - 1] : null;
  const showNudgeBack =
    !reachedCap && !isLoading && latestMessage?.role === 'assistant' && Boolean(latestMessage.nudgeBack);

  return (
    <div className="bg-surface rounded-[20px] border border-line p-4 space-y-3.5">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="flex items-start gap-2 min-w-0">
          <Icon name="message" className="w-5 h-5 text-moss shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h4 className="text-[15px] font-bold text-ink">Alternatives deep-dive</h4>
            <p className="text-[14px] text-soft mt-0.5">
              {hasAnyApiKey
                ? `Tap a prompt or push back with constraints (${activeProviderName}) — or copy to an external AI.`
                : 'Tap any prompt to copy a brief for Claude, ChatGPT, or Gemini.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => handleCopyExternal(null)}
            title="Copy a tailored de-influencing alternatives prompt for Claude, ChatGPT, or Gemini"
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[16px] bg-surface border border-line-strong hover:border-moss text-ink text-[14px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
          >
            <Icon name="copy" className="w-4 h-4" />
            <span>Copy for External AI</span>
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              aria-expanded={isExpanded}
              aria-label={isExpanded ? 'Collapse chat' : 'Expand chat'}
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-[16px] border border-line-strong text-soft hover:text-ink hover:border-moss transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
              title={isExpanded ? 'Collapse chat' : 'Expand chat'}
            >
              <Icon
                name="chevronDown"
                className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
              />
            </button>
          )}
        </div>
      </div>

      {/* Quick-Prompt Chips */}
      <div className="flex flex-wrap gap-2">
        {quickPrompts.map((chip) => (
          <button
            key={chip.id}
            type="button"
            disabled={hasAnyApiKey && (isLoading || reachedCap)}
            onClick={() => handleChipClick(chip)}
            className="min-h-[44px] px-3.5 py-2 rounded-[16px] bg-ground/45 hover:border-moss disabled:opacity-45 border border-line-strong text-[14px] font-semibold text-ink transition text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
          >
            {chip.label}
          </button>
        ))}

        {hasAnyApiKey && !reachedCap && (
          <button
            type="button"
            disabled={isLoading}
            onClick={handleOpenConstraintInput}
            className="min-h-[44px] px-3.5 py-2 rounded-[16px] bg-surface hover:border-moss disabled:opacity-45 border border-line-strong text-[14px] font-bold text-moss transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
          >
            + Add constraint / push back
          </button>
        )}

        {!hasAnyApiKey && (
          <button
            type="button"
            onClick={() => setShowExternalPreview(!showExternalPreview)}
            className="min-h-[44px] px-3.5 py-2 rounded-[16px] bg-surface hover:border-moss border border-line-strong text-[14px] font-bold text-soft hover:text-ink transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
          >
            {showExternalPreview ? 'Hide prompt preview' : 'Preview prompt'}
          </button>
        )}
      </div>

      {/* External AI Prompt Preview (available offline or as clipboard-copy fallback) */}
      {showExternalPreview && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between gap-2 text-[14px] font-bold text-soft">
            <span>External AI prompt preview</span>
            <button
              type="button"
              onClick={() => setShowExternalPreview(false)}
              className="min-h-[44px] px-2 underline text-moss focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-lg"
            >
              Hide
            </button>
          </div>
          <pre className="p-3.5 rounded-[16px] bg-ground/60 border border-line text-[13px] font-mono text-ink whitespace-pre-wrap max-h-56 overflow-y-auto leading-relaxed">
            {externalPromptText}
          </pre>
          {!hasAnyApiKey && onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="min-h-[44px] inline-flex items-center text-[14px] font-bold underline text-moss focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-lg"
            >
              Add a Claude or Gemini key in Settings to chat inside Hold On.
            </button>
          )}
        </div>
      )}

      {/* Expandable In-App Alternatives Chat */}
      {hasAnyApiKey && isExpanded && (
        <div className="space-y-3 pt-2 border-t border-line">
          {messages.length > 0 && (
            <div className="bg-ground/45 border border-line rounded-[16px] p-3.5 space-y-3 max-h-80 overflow-y-auto">
              {messages.map((msg, idx) => (
                <div key={idx} className="space-y-2">
                  <div className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[90%] px-3.5 py-2.5 rounded-[16px] text-[14px] leading-relaxed whitespace-pre-line ${
                        msg.role === 'user'
                          ? 'bg-moss text-moss-ink font-semibold'
                          : 'bg-surface border border-line text-ink'
                      }`}
                    >
                      {msg.content}
                    </div>
                  </div>

                  {msg.role === 'assistant' && msg.actionableStep && (
                    <div
                      style={{ backgroundColor: 'color-mix(in srgb, var(--leaf) 14%, var(--surface))' }}
                      className="inline-flex items-start gap-2 px-3.5 py-2 rounded-[14px] border border-leaf/50 text-[14px] text-ink"
                    >
                      <Icon name="wrench" className="w-4 h-4 text-moss shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-moss">Try first:</strong> {msg.actionableStep}
                      </span>
                    </div>
                  )}

                  {msg.role === 'assistant' &&
                    Array.isArray(msg.suggestedOwnedItems) &&
                    msg.suggestedOwnedItems.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {msg.suggestedOwnedItems.map((name) => {
                          const alreadyOwned = ownedLowerSet.has(name.toLowerCase());
                          return (
                            <button
                              key={name}
                              type="button"
                              disabled={alreadyOwned}
                              onClick={() => onAddOwnedItem?.(name, snapshot.category)}
                              className={`min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-[14px] text-[14px] font-bold border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                                alreadyOwned
                                  ? 'bg-surface border-leaf text-moss cursor-default'
                                  : 'bg-surface border-line-strong text-ink hover:border-moss'
                              }`}
                            >
                              <Icon name={alreadyOwned ? 'check' : 'plus'} className="w-4 h-4" />
                              <span>{alreadyOwned ? `In Owned: ${name}` : `Add "${name}" to Owned`}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                </div>
              ))}

              {isLoading && (
                <div className="flex items-center justify-between gap-2 px-1 text-[14px] text-soft">
                  <span className="italic">Finding practical alternatives…</span>
                  {onCancel && (
                    <button
                      type="button"
                      onClick={onCancel}
                      className="min-h-[44px] px-2 font-bold underline text-moss"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              )}
              <div ref={chatEndRef} />
            </div>
          )}

          {showNudgeBack && (
            <div className="rounded-[16px] bg-ground/60 border border-line px-3.5 py-2.5 text-[14px] text-ink">
              Looks like you have a solid test or answer — ready to <strong>Let it pass</strong> or <strong>Wait</strong>?
            </div>
          )}

          {error && (
            <div className="text-[14px] text-clay bg-surface border border-clay rounded-[16px] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{error}</span>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => onSendMessage?.('', { isRetry: true })}
                  className="min-h-[44px] px-2 font-extrabold underline text-clay"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyExternal(null)}
                  className="min-h-[44px] px-2 font-bold underline text-ink"
                >
                  Copy for External AI
                </button>
              </div>
            </div>
          )}

          {reachedCap ? (
            <div className="rounded-[16px] bg-ground/60 border border-line px-3.5 py-3 text-[14px] text-ink flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>5-turn cap reached</strong> so this doesn’t turn into a shopping rabbit hole. Ready to Let it pass or Wait?
              </span>
              <button
                type="button"
                onClick={() => handleCopyExternal(null)}
                className="min-h-[44px] px-2 font-extrabold underline text-moss shrink-0"
              >
                Continue in External AI
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-1.5">
              <div className="flex gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  disabled={isLoading}
                  placeholder="Push back or add constraints..."
                  className="flex-1 min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || isLoading}
                  className="min-h-[46px] px-4 py-2.5 rounded-[16px] bg-moss text-moss-ink hover:opacity-95 disabled:opacity-40 text-[14px] font-bold transition flex items-center gap-1.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
                >
                  <Icon name="send" className="w-4 h-4" />
                  <span>Ask</span>
                </button>
              </div>
              {completedTurns >= 2 && (
                <div className="text-[13px] text-soft px-1">
                  Turn {completedTurns} of {MAX_ALTERNATIVES_CHAT_TURNS} (kept focused to prevent shopping rabbit holes)
                </div>
              )}
            </form>
          )}
        </div>
      )}
    </div>
  );
}
