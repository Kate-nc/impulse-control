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
    <div className="bg-stone-50/90 dark:bg-zinc-800/40 rounded-2xl border border-stone-200/90 dark:border-zinc-700/80 p-4 space-y-3">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Icon name="message" className="w-4 h-4 text-zinc-700 dark:text-zinc-300 shrink-0" />
          <div>
            <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-800 dark:text-zinc-200">
              Deep-Dive Into Alternatives
            </div>
            <p className="text-[11px] text-stone-600 dark:text-zinc-400">
              {hasAnyApiKey
                ? `Tap a prompt or push back with constraints (${activeProviderName}) — or copy to an external AI.`
                : 'Tap any prompt to copy a de-influencing brief for Claude, ChatGPT, or Gemini.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => handleCopyExternal(null)}
            title="Copy a tailored de-influencing alternatives prompt for Claude, ChatGPT, or Gemini"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-[11px] font-bold transition"
          >
            <Icon name="copy" className="w-3 h-3" />
            <span>Copy for External AI</span>
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              aria-expanded={isExpanded}
              className="p-1.5 rounded-xl border border-stone-200 dark:border-zinc-700 text-stone-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition"
              title={isExpanded ? 'Collapse chat' : 'Expand chat'}
            >
              <Icon
                name="chevronDown"
                className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
              />
            </button>
          )}
        </div>
      </div>

      {/* Quick-Prompt Chips */}
      <div className="flex flex-wrap gap-1.5">
        {quickPrompts.map((chip) => (
          <button
            key={chip.id}
            type="button"
            disabled={hasAnyApiKey && (isLoading || reachedCap)}
            onClick={() => handleChipClick(chip)}
            className="px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-45 border border-stone-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200 transition text-left"
          >
            {hasAnyApiKey ? '→ ' : '📋 '}
            {chip.label}
          </button>
        ))}

        {hasAnyApiKey && !reachedCap && (
          <button
            type="button"
            disabled={isLoading}
            onClick={handleOpenConstraintInput}
            className="px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 disabled:opacity-45 border border-stone-200 dark:border-zinc-700 text-xs font-semibold text-stone-700 dark:text-zinc-300 transition"
          >
            + Add constraint / push back
          </button>
        )}

        {!hasAnyApiKey && (
          <button
            type="button"
            onClick={() => setShowExternalPreview(!showExternalPreview)}
            className="px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 border border-stone-200 dark:border-zinc-700 text-xs font-semibold text-stone-700 dark:text-zinc-300 transition"
          >
            {showExternalPreview ? 'Hide prompt preview' : 'Preview prompt'}
          </button>
        )}
      </div>

      {/* External AI Prompt Preview (available offline or as clipboard-copy fallback) */}
      {showExternalPreview && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-stone-600 dark:text-zinc-400">
            <span>External AI Prompt Preview</span>
            <button
              type="button"
              onClick={() => setShowExternalPreview(false)}
              className="underline hover:text-zinc-900 dark:hover:text-white"
            >
              Hide
            </button>
          </div>
          <pre className="p-3 rounded-xl bg-white dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 text-[11px] font-mono text-stone-700 dark:text-zinc-300 whitespace-pre-wrap max-h-52 overflow-y-auto leading-relaxed">
            {externalPromptText}
          </pre>
          {!hasAnyApiKey && onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="text-[11px] font-bold underline text-stone-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
            >
              Add a Claude or Gemini key in Settings to chat right inside Hold On.
            </button>
          )}
        </div>
      )}

      {/* Expandable In-App Alternatives Chat */}
      {hasAnyApiKey && isExpanded && (
        <div className="space-y-2.5 pt-1 border-t border-stone-200/80 dark:border-zinc-700/80">
          {messages.length > 0 && (
            <div className="bg-white dark:bg-zinc-900/90 border border-stone-200/80 dark:border-zinc-800 rounded-2xl p-3 space-y-2.5 max-h-72 overflow-y-auto">
              {messages.map((msg, idx) => (
                <div key={idx} className="space-y-1.5">
                  <div className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[90%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed whitespace-pre-line ${
                        msg.role === 'user'
                          ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-medium'
                          : 'bg-stone-50 dark:bg-zinc-800 border border-stone-200/80 dark:border-zinc-700 text-stone-800 dark:text-zinc-200'
                      }`}
                    >
                      {msg.content}
                    </div>
                  </div>

                  {msg.role === 'assistant' && msg.actionableStep && (
                    <div className="ml-1 inline-flex items-start gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900 text-[11px] text-emerald-900 dark:text-emerald-200">
                      <Icon name="wrench" className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>
                        <strong>Try first:</strong> {msg.actionableStep}
                      </span>
                    </div>
                  )}

                  {msg.role === 'assistant' &&
                    Array.isArray(msg.suggestedOwnedItems) &&
                    msg.suggestedOwnedItems.length > 0 && (
                      <div className="ml-1 flex flex-wrap gap-1.5">
                        {msg.suggestedOwnedItems.map((name) => {
                          const alreadyOwned = ownedLowerSet.has(name.toLowerCase());
                          return (
                            <button
                              key={name}
                              type="button"
                              disabled={alreadyOwned}
                              onClick={() => onAddOwnedItem?.(name, snapshot.category)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                                alreadyOwned
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-white dark:bg-zinc-900 border-stone-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 hover:bg-stone-100 dark:hover:bg-zinc-800'
                              }`}
                            >
                              <Icon name={alreadyOwned ? 'check' : 'plus'} className="w-3 h-3" />
                              <span>{alreadyOwned ? `In Owned: ${name}` : `Add "${name}" to Owned`}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                </div>
              ))}

              {isLoading && (
                <div className="flex items-center justify-between gap-2 px-1 text-xs text-stone-500 dark:text-zinc-400">
                  <span className="italic">Finding practical alternatives…</span>
                  {onCancel && (
                    <button
                      type="button"
                      onClick={onCancel}
                      className="text-[11px] font-bold underline hover:text-zinc-900 dark:hover:text-white"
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
            <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 px-3 py-2 text-[11px] text-amber-950 dark:text-amber-200">
              Looks like you have a solid test or answer—ready to <strong>Let it pass</strong> or <strong>Wait</strong> below?
            </div>
          )}

          {error && (
            <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
              <span>{error}</span>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => onSendMessage?.('', { isRetry: true })}
                  className="font-extrabold underline"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyExternal(null)}
                  className="font-bold underline"
                >
                  Copy for External AI
                </button>
              </div>
            </div>
          )}

          {reachedCap ? (
            <div className="rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/70 px-3 py-2.5 text-[11px] text-amber-950 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>5-turn de-influencing cap reached</strong> so this doesn’t turn into a shopping rabbit hole.
                Ready to Let it pass or Wait?
              </span>
              <button
                type="button"
                onClick={() => handleCopyExternal(null)}
                className="font-extrabold underline shrink-0"
              >
                Continue in External AI →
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
                  placeholder="Push back or add constraints (e.g., tiny kitchen, need it for travel, I own X)..."
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || isLoading}
                  className="px-3.5 py-2.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 hover:opacity-90 disabled:opacity-40 text-white dark:text-zinc-900 text-xs font-bold transition flex items-center gap-1 shrink-0"
                >
                  <Icon name="send" className="w-3.5 h-3.5" />
                  <span>Ask</span>
                </button>
              </div>
              {completedTurns >= 2 && (
                <div className="flex items-center justify-between text-[10px] text-stone-500 dark:text-zinc-400 px-1">
                  <span>
                    Turn {completedTurns} of {MAX_ALTERNATIVES_CHAT_TURNS} (kept focused to prevent shopping rabbit holes)
                  </span>
                </div>
              )}
            </form>
          )}
        </div>
      )}
    </div>
  );
}
