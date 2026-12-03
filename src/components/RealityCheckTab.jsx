import { useEffect, useRef, useState } from 'react';
import { AI_PROVIDERS, CATEGORIES, QUICK_ADD_PACKS, TRIGGERS } from '../data/catalog.js';
import { downloadThirtyDayCheckInIcs, formatHours, formatMoney } from '../utils/format.js';
import { hasAnyProfileData } from '../utils/profileImport.js';
import { Icon } from './Icon.jsx';
import { RegretCheckInCard } from './RegretCheckInCard.jsx';
import { AlternativesDeepDive } from './AlternativesDeepDive.jsx';

const TRIGGER_CARD_META = {
  boredom: { icon: 'smartphone', desc: 'Bored, phone in hand' },
  stress: { icon: 'pulse', desc: 'Want to feel better' },
  fomo: { icon: 'tag', desc: 'Discount or someone I follow has it' },
  aesthetic: { icon: 'star', desc: 'I want the vibe' },
  problem: { icon: 'wrench', desc: "Something's broken or missing" }
};

const VERDICT_TIER_STYLES = {
  skip: {
    label: 'Let it pass',
    badgeClass: 'bg-moss text-moss-ink border border-moss',
    icon: 'drop'
  },
  pause: {
    label: 'Wait first',
    badgeClass: 'bg-apricot text-apricot-ink border border-apricot',
    icon: 'sprout'
  },
  reasonable: {
    label: 'Fair buy',
    badgeClass: 'bg-surface text-ink border border-line-strong',
    icon: 'check'
  }
};

const MATCH_TYPE_LABELS = {
  combo: 'DIY Combo',
  repurpose: 'Repurpose',
  duplicate: 'Already Own'
};

const WAIT_LENGTH_OPTIONS = [
  { label: '24h', hrs: 24 },
  { label: '3 days', hrs: 72 },
  { label: '7 days', hrs: 168 }
];

function formatWaitDuration(hrs) {
  if (hrs === 168) return '7 days';
  if (hrs === 72) return '3 days';
  return `${hrs}h`;
}

function getTriggerActionHeading(verdictTier, trigger, currency) {
  if (verdictTier === 'reasonable') return 'Checkout Guardrail';
  if (trigger === 'fomo') return 'FOMO Gut-Check';
  if (trigger === 'problem') return 'Prove-It Test';
  return `Urge Redirect (${currency}0)`;
}

export function RealityCheckTab({
  state,
  hasAnyApiKey,
  hourlyWage,
  activeModel,
  activeProviderName,
  goalName,
  goalTarget,
  monthlyBudget,
  thisMonthSpent,
  skipStreak,
  pendingRegretCheckIns,
  recentPurchaseBanner,
  form,
  isAnalyzing,
  verdict,
  verdictRef,
  hasStashedVerdict = false,
  keptMoment,
  onDismissKeptMoment,
  onEditVerdictForm,
  onRestoreVerdict,
  alternativesChat,
  onSendAlternativesMessage,
  onCancelAlternativesChat,
  onSubmit,
  onRecheckVerdict,
  onCancelAnalysis,
  onQuickPause,
  onAddInventoryItem,
  onLogDecision,
  onParkVerdict,
  onOpenCheckIn,
  onDismissRecentPurchase,
  onDownloadThirtyDayReminder,
  onConfirmHourlyWage,
  onOpenPatterns,
  onOpenSettings,
  showToast
}) {
  const [quickOwnedDraft, setQuickOwnedDraft] = useState('');
  const [addedOwnedNames, setAddedOwnedNames] = useState([]);
  const [wagePromptDraft, setWagePromptDraft] = useState(String(hourlyWage));
  const [editingInlineWage, setEditingInlineWage] = useState(false);
  const [step1Error, setStep1Error] = useState('');
  const [talkItThroughOpen, setTalkItThroughOpen] = useState(false);

  const step = form.checkStep || 1;
  const setStep = form.setCheckStep || (() => {});
  const stepHeadingRef = useRef(null);
  const keptButtonRef = useRef(null);
  const stickyBarRef = useRef(null);
  const triggerRefs = useRef([]);
  const hasMountedStepRef = useRef(false);
  const wasKeptMomentRef = useRef(false);

  const chatMessagesCount = alternativesChat?.messages?.length || 0;

  useEffect(() => {
    setQuickOwnedDraft('');
    setAddedOwnedNames([]);
    setTalkItThroughOpen(chatMessagesCount > 0);
  }, [verdict]);

  useEffect(() => {
    if (chatMessagesCount > 0) {
      setTalkItThroughOpen(true);
    }
  }, [chatMessagesCount]);

  useEffect(() => {
    setWagePromptDraft(String(hourlyWage));
  }, [hourlyWage]);

  // Focus step heading when navigating between steps
  useEffect(() => {
    if (!hasMountedStepRef.current) {
      hasMountedStepRef.current = true;
      return;
    }
    if (!verdict && !isAnalyzing && !keptMoment) {
      stepHeadingRef.current?.focus();
    }
  }, [step]);

  // Move focus to the Verdict headline when a verdict arrives
  useEffect(() => {
    if (verdict && verdict.snapshot) {
      const id = requestAnimationFrame(() => {
        verdictRef?.current?.focus({ preventScroll: true });
      });
      return () => cancelAnimationFrame(id);
    }
    return undefined;
  }, [verdict, verdictRef]);

  // Focus kept celebration when shown, and restore focus to step-1 heading when dismissed
  useEffect(() => {
    if (keptMoment) {
      wasKeptMomentRef.current = true;
      const id = requestAnimationFrame(() => {
        keptButtonRef.current?.focus();
      });
      return () => cancelAnimationFrame(id);
    }
    if (wasKeptMomentRef.current && !verdict && !isAnalyzing) {
      wasKeptMomentRef.current = false;
      const id = requestAnimationFrame(() => {
        stepHeadingRef.current?.focus();
      });
      return () => cancelAnimationFrame(id);
    }
    return undefined;
  }, [keptMoment, verdict, isAnalyzing]);

  // Reserve scroll-padding-bottom & snackbar offset for the sticky mobile verdict bar (WCAG 2.4.11)
  useEffect(() => {
    const root = document.documentElement;
    if (!verdict || !verdict.snapshot) {
      root.style.removeProperty('--sticky-bar-offset');
      root.style.removeProperty('scroll-padding-bottom');
      return undefined;
    }

    const updateOffsets = () => {
      const isMobile = window.innerWidth < 768;
      const barEl = stickyBarRef.current;
      if (!isMobile || !barEl) {
        root.style.setProperty('--sticky-bar-offset', '0px');
        root.style.removeProperty('scroll-padding-bottom');
        return;
      }
      const barHeight = Math.ceil(barEl.getBoundingClientRect().height);
      const navHeight = 76;
      root.style.setProperty('--sticky-bar-offset', `${barHeight + 8}px`);
      root.style.scrollPaddingBottom = `${barHeight + navHeight + 16}px`;
    };

    updateOffsets();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateOffsets) : null;
    if (ro && stickyBarRef.current) ro.observe(stickyBarRef.current);
    window.addEventListener('resize', updateOffsets);

    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', updateOffsets);
      root.style.removeProperty('--sticky-bar-offset');
      root.style.removeProperty('scroll-padding-bottom');
    };
  }, [verdict]);

  const numericPrice = Math.max(0, parseFloat(form.itemPrice) || 0);
  const hoursWorked = numericPrice / hourlyWage;
  const estimatedUses = Math.max(0, parseInt(form.itemUsesPerYear, 10) || 0);
  const costPerUse = estimatedUses > 0 && numericPrice > 0 ? numericPrice / estimatedUses : 0;
  const goalImpactPct = goalName && goalTarget > 0 && numericPrice > 0 ? (numericPrice / goalTarget) * 100 : 0;
  const budgetAfter = monthlyBudget > 0 ? monthlyBudget - thisMonthSpent - numericPrice : null;
  const hasProfile = hasAnyProfileData(state.profile);

  const tierMeta = verdict ? VERDICT_TIER_STYLES[verdict.verdictTier] || VERDICT_TIER_STYLES.pause : null;
  const recommendedWaitHours =
    verdict?.recommendedPauseHours && [24, 72, 168].includes(verdict.recommendedPauseHours)
      ? verdict.recommendedPauseHours
      : 72;
  const recommendedWaitLabel = formatWaitDuration(recommendedWaitHours);

  const handleQuickAddOwned = (e) => {
    e.preventDefault();
    const cleaned = quickOwnedDraft.trim();
    if (!cleaned || !verdict?.snapshot) return;
    const added = onAddInventoryItem(cleaned, verdict.snapshot.category);
    if (added) {
      setAddedOwnedNames((prev) => [...prev, cleaned]);
      setQuickOwnedDraft('');
    }
  };

  const handleQuickAddStarterChip = (chipName) => {
    if (!chipName || !verdict?.snapshot) return;
    const added = onAddInventoryItem(chipName, verdict.snapshot.category);
    if (added) {
      setAddedOwnedNames((prev) => [...prev, chipName]);
    }
  };

  const handleSaveWagePrompt = (e) => {
    e.preventDefault();
    const parsed = parseFloat(wagePromptDraft);
    const valid = Number.isFinite(parsed) && parsed >= 1 ? parsed : 20;
    setWagePromptDraft(String(valid));
    onConfirmHourlyWage?.(valid, { skipped: false });
    setEditingInlineWage(false);
  };

  const handleAdvanceToStep2 = () => {
    if (!form.itemName.trim()) {
      setStep1Error('Tell us what caught your eye first.');
      return;
    }
    if (numericPrice <= 0) {
      setStep1Error('Enter a price above 0.');
      return;
    }
    setStep1Error('');
    setStep(2);
  };

  const handleStepperFormSubmit = (e) => {
    if (step === 1) {
      e.preventDefault();
      handleAdvanceToStep2();
      return;
    }
    onSubmit(e);
  };

  const handleTriggerKeyDown = (e, idx) => {
    let nextIdx = -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % TRIGGERS.length;
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + TRIGGERS.length) % TRIGGERS.length;
    }
    if (nextIdx >= 0) {
      e.preventDefault();
      form.setItemTrigger(TRIGGERS[nextIdx].id);
      triggerRefs.current[nextIdx]?.focus();
    }
  };

  const verdictStarterChips = (() => {
    const category = verdict?.snapshot?.category;
    const pack = category ? QUICK_ADD_PACKS[category] : null;
    if (!Array.isArray(pack) || pack.length === 0) return [];
    const ownedSet = new Set(state.inventory.map((i) => i.name.toLowerCase()));
    const justAddedSet = new Set(addedOwnedNames.map((n) => n.toLowerCase()));
    return pack
      .filter((name) => !ownedSet.has(name.toLowerCase()) || justAddedSet.has(name.toLowerCase()))
      .slice(0, 4)
      .map((name) => ({ name, alreadyOwned: ownedSet.has(name.toLowerCase()) }));
  })();

  const ownedMatches = Array.isArray(verdict?.ownedMatches) ? verdict.ownedMatches : [];
  const firstOwnedMatch = ownedMatches[0] || null;
  const remainingOwnedMatches = ownedMatches.slice(1);
  const verdictBudgetAfter =
    verdict?.snapshot && monthlyBudget > 0
      ? monthlyBudget - thisMonthSpent - (verdict.snapshot.price || 0)
      : null;
  const verdictBudgetUsedPct =
    monthlyBudget > 0 ? Math.min(100, (thisMonthSpent / monthlyBudget) * 100) : 0;

  // Kept Moment Celebration (brief, non-blocking, tap to skip; status announced via App live region)
  if (keptMoment) {
    return (
      <button
        ref={keptButtonRef}
        type="button"
        onClick={onDismissKeptMoment}
        aria-label={`Kept ${formatMoney(keptMoment.price, keptMoment.currency)}, ${formatHours(keptMoment.hoursWorked)} of your life. Tap to continue.`}
        className="w-full min-h-[62vh] bg-surface border border-line rounded-[20px] p-8 flex flex-col items-center justify-center text-center space-y-5 animate-fadeIn cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
      >
        <div className="relative w-32 h-32 grid place-items-center">
          <svg viewBox="0 0 112 112" className="w-32 h-32" aria-hidden="true">
            <circle cx="56" cy="56" r="46" fill="none" stroke="var(--line)" strokeWidth="6" />
            <circle
              cx="56"
              cy="56"
              r="46"
              fill="none"
              stroke="var(--leaf)"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray="289"
              style={{ '--ring-circumference': 289 }}
              transform="rotate(-90 56 56)"
              className="animate-kept-ring"
            />
            <g className="animate-kept-sprout">
              <path d="M56 76V48" stroke="var(--moss)" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M56 52c0-10 8-15 16-15 0 10-8 15-16 15z" fill="var(--leaf)" />
              <path d="M56 57c0-8-6-13-14-13 0 8 6 13 14 13z" fill="var(--leaf)" />
              <circle cx="56" cy="34" r="4.5" fill="var(--apricot)" />
            </g>
          </svg>
        </div>

        <div className="space-y-1.5">
          <h2 className="font-display text-[34px] sm:text-[40px] text-ink">
            Kept {formatMoney(keptMoment.price, keptMoment.currency)}
          </h2>
          <p className="text-[16px] font-semibold text-soft">
            {formatHours(keptMoment.hoursWorked)} of your life
          </p>
        </div>

        <span className="text-[13px] font-semibold text-soft">Tap anywhere to continue</span>
      </button>
    );
  }

  // Verdict View (one-screen top + slim sticky decision bar + "Talk it through" disclosure)
  if (verdict && verdict.snapshot) {
    const firstMatchItems = firstOwnedMatch
      ? Array.isArray(firstOwnedMatch.items) && firstOwnedMatch.items.length > 0
        ? firstOwnedMatch.items
        : firstOwnedMatch.item
          ? [firstOwnedMatch.item]
          : []
      : [];
    const firstMatchTypeLabel = firstOwnedMatch ? MATCH_TYPE_LABELS[firstOwnedMatch.matchType] || null : null;

    return (
      <div className="space-y-4 animate-fadeIn scroll-mt-20">
        {/* API Error Notice stays outside the disclosure */}
        {verdict.apiError && (
          <div
            role="alert"
            className="bg-surface border border-clay rounded-[20px] p-4 text-[14px] space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-clay">
                <Icon name="alert" className="w-5 h-5 shrink-0" />
                <span>
                  {verdict.apiError.providerName || 'AI'} API error
                  {verdict.apiError.status ? ` (HTTP ${verdict.apiError.status})` : ''}
                  {verdict.apiError.model ? ` · ${verdict.apiError.model}` : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenSettings}
                className="min-h-[44px] px-3.5 py-2 rounded-[14px] bg-clay text-clay-ink text-[14px] font-bold hover:opacity-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay"
              >
                Open Settings
              </button>
            </div>
            <p className="font-mono text-[13px] text-ink break-words">{verdict.apiError.message}</p>
            {verdict.apiError.hint && <p className="text-[14px] text-soft">{verdict.apiError.hint}</p>}
          </div>
        )}

        {/* Top Item Chip + Verdict Tier + Edit Link */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            {tierMeta ? (
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-bold ${tierMeta.badgeClass}`}
              >
                <Icon name={tierMeta.icon} className="w-3.5 h-3.5 shrink-0" />
                <span>{tierMeta.label}</span>
              </span>
            ) : (
              <span />
            )}

            <button
              type="button"
              onClick={onEditVerdictForm}
              className="min-h-[44px] inline-flex items-center gap-1 px-2 text-[14px] font-bold text-soft hover:text-ink underline underline-offset-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-lg"
            >
              <Icon name="arrowLeft" className="w-4 h-4" />
              <span>Edit</span>
            </button>
          </div>

          <span className="inline-flex items-center px-3.5 py-1.5 rounded-full bg-surface border border-line text-[14px] font-bold text-ink max-w-full">
            <span className="truncate">
              {verdict.snapshot.name} · {formatMoney(verdict.snapshot.price, verdict.snapshot.currency)} ·{' '}
              {formatHours(verdict.snapshot.hoursWorked)}
            </span>
          </span>
        </div>

        {/* Verdict Headline (receives programmatic focus when verdict arrives) + Quiet Provider Line */}
        <div className="space-y-1.5">
          <h2
            ref={verdictRef}
            tabIndex={-1}
            className="font-display text-[32px] sm:text-[38px] text-ink leading-[1.08] outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-lg"
          >
            {verdict.headline}
          </h2>
          <div className="text-[13px] font-semibold text-soft">
            {verdict.isOfflineFallback ? (
              <span>{verdict.apiError ? 'AI unavailable · used built-in coach' : 'Built-in coach'}</span>
            ) : (
              <span>
                {AI_PROVIDERS[verdict.providerUsed]?.shortName || activeProviderName} ·{' '}
                {verdict.modelUsed || activeModel}
                {verdict.failedOverFrom ? ' (auto-failover)' : ''}
              </span>
            )}
          </div>
        </div>

        {/* Reality Check Reason */}
        {verdict.realityCheck && (
          <p className="text-[16px] text-soft leading-relaxed">{verdict.realityCheck}</p>
        )}

        {/* First Owned Match Card */}
        {firstOwnedMatch && (
          <div className="bg-surface border border-line rounded-[20px] p-4 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {firstMatchItems.map((ownedName, itemIdx) => (
                <span key={`${ownedName}-${itemIdx}`} className="inline-flex items-center gap-1.5">
                  {itemIdx > 0 && <span className="text-[14px] font-bold text-soft">+</span>}
                  <span
                    style={{ backgroundColor: 'color-mix(in srgb, var(--leaf) 20%, var(--surface))' }}
                    className="inline-flex px-2.5 py-1 rounded-[10px] text-moss text-[14px] font-extrabold"
                  >
                    {ownedName}
                  </span>
                </span>
              ))}
              {firstMatchTypeLabel && (
                <span className="ml-auto text-[13px] font-bold text-soft">{firstMatchTypeLabel}</span>
              )}
            </div>
            {firstOwnedMatch.howToUse && (
              <p className="text-[15px] text-soft leading-snug">{firstOwnedMatch.howToUse}</p>
            )}
          </div>
        )}

        {/* Monthly Budget Bar (when budget is set) */}
        {monthlyBudget > 0 && verdictBudgetAfter !== null && (
          <div className="bg-surface border border-line rounded-[20px] p-4 space-y-2">
            <div className="text-[15px] font-bold text-ink">Fun money this month</div>
            <div className="w-full h-2.5 rounded-full bg-line overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  verdictBudgetAfter < 0 ? 'bg-clay' : 'bg-apricot'
                }`}
                style={{ width: `${verdictBudgetUsedPct}%` }}
              />
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-[14px] text-soft">
              <span>
                {formatMoney(thisMonthSpent, verdict.snapshot.currency)} of{' '}
                {formatMoney(monthlyBudget, verdict.snapshot.currency)} used
              </span>
              <span className={verdictBudgetAfter < 0 ? 'font-bold text-clay' : 'font-semibold text-ink'}>
                {verdictBudgetAfter < 0
                  ? `this puts you ${formatMoney(Math.abs(verdictBudgetAfter), verdict.snapshot.currency)} over`
                  : `leaves ${formatMoney(verdictBudgetAfter, verdict.snapshot.currency)}`}
              </span>
            </div>
          </div>
        )}

        {/* "Talk it through" Disclosure */}
        <div className="space-y-3">
          <button
            type="button"
            aria-expanded={talkItThroughOpen}
            onClick={() => setTalkItThroughOpen((prev) => !prev)}
            className="min-h-[44px] inline-flex items-center gap-1.5 text-[15px] font-bold text-moss underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-lg px-1 -ml-1"
          >
            <span>Talk it through · alternatives, forecast &amp; chat</span>
            <Icon
              name="chevronDown"
              className={`w-4 h-4 transition-transform ${talkItThroughOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {talkItThroughOpen && (
            <div className="space-y-3.5 animate-fadeIn">
              {/* Remaining Owned Matches */}
              {remainingOwnedMatches.length > 0 && (
                <div className="bg-surface border border-line rounded-[20px] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-[15px] font-bold text-ink">
                    <Icon name="box" className="w-5 h-5 text-moss shrink-0" />
                    <span>More from Owned</span>
                  </div>
                  <ul className="space-y-2.5">
                    {remainingOwnedMatches.map((match, idx) => {
                      const matchItems =
                        Array.isArray(match.items) && match.items.length > 0
                          ? match.items
                          : match.item
                            ? [match.item]
                            : [];
                      const typeLabel = MATCH_TYPE_LABELS[match.matchType] || null;
                      return (
                        <li
                          key={`${match.item || idx}-${idx}`}
                          className="rounded-[16px] bg-ground/45 border border-line p-3 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            {matchItems.map((ownedName, itemIdx) => (
                              <span key={`${ownedName}-${itemIdx}`} className="inline-flex items-center gap-1.5">
                                {itemIdx > 0 && <span className="text-[14px] font-bold text-soft">+</span>}
                                <span
                                  style={{ backgroundColor: 'color-mix(in srgb, var(--leaf) 20%, var(--surface))' }}
                                  className="inline-flex px-2.5 py-0.5 rounded-[10px] text-moss text-[14px] font-extrabold"
                                >
                                  {ownedName}
                                </span>
                              </span>
                            ))}
                            {typeLabel && (
                              <span className="ml-auto text-[13px] font-bold text-soft">{typeLabel}</span>
                            )}
                          </div>
                          {match.howToUse && (
                            <p className="text-[14px] text-soft leading-snug">{match.howToUse}</p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {/* Check what you already own (Quick-add + starter chips + re-check) */}
              {ownedMatches.length === 0 && verdict.inventoryPrompt && (
                <div className="bg-surface border border-dashed border-line-strong rounded-[20px] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-[15px] font-bold text-ink">
                    <Icon name="box" className="w-5 h-5 text-moss shrink-0" />
                    <span>Check what you already own</span>
                  </div>
                  <p className="text-[14px] text-soft leading-snug">{verdict.inventoryPrompt}</p>

                  {verdictStarterChips.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {verdictStarterChips.map((chip) => (
                        <button
                          key={chip.name}
                          type="button"
                          disabled={chip.alreadyOwned}
                          onClick={() => handleQuickAddStarterChip(chip.name)}
                          className={`min-h-[44px] px-3.5 py-2 rounded-full text-[14px] font-semibold border transition inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                            chip.alreadyOwned
                              ? 'bg-ground/40 text-moss border-leaf cursor-default'
                              : 'bg-surface text-ink border-line-strong hover:border-moss'
                          }`}
                        >
                          <Icon name={chip.alreadyOwned ? 'check' : 'plus'} className="w-4 h-4" />
                          <span>{chip.name}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  <form onSubmit={handleQuickAddOwned} className="flex flex-col sm:flex-row gap-2">
                    <label htmlFor="verdict-quick-owned" className="sr-only">
                      Add a similar item you already own
                    </label>
                    <input
                      id="verdict-quick-owned"
                      type="text"
                      value={quickOwnedDraft}
                      onChange={(e) => setQuickOwnedDraft(e.target.value)}
                      placeholder={`Add something you own to ${verdict.snapshot.category}...`}
                      className="flex-1 min-h-[46px] px-3.5 py-2 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
                    />
                    <button
                      type="submit"
                      disabled={!quickOwnedDraft.trim()}
                      className="min-h-[46px] px-4 py-2 rounded-[16px] bg-moss text-moss-ink hover:opacity-95 disabled:opacity-40 text-[14px] font-bold transition inline-flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <Icon name="plus" className="w-4 h-4" />
                      <span>Add to Owned</span>
                    </button>
                  </form>

                  {addedOwnedNames.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <p className="text-[14px] font-semibold text-moss">
                        Added to Owned: {addedOwnedNames.join(', ')}
                      </p>
                      {onRecheckVerdict && (
                        <button
                          type="button"
                          disabled={isAnalyzing}
                          onClick={() => onRecheckVerdict(verdict.snapshot)}
                          className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-[16px] bg-moss text-moss-ink hover:opacity-95 disabled:opacity-50 text-[14px] font-bold transition"
                        >
                          <Icon name="refresh" className="w-4 h-4" />
                          <span>Re-check with updated inventory</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Free & Lower-Cost Alternatives */}
              {Array.isArray(verdict.freeAlternatives) && verdict.freeAlternatives.length > 0 && (
                <div className="bg-surface border border-line rounded-[20px] p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-[15px] font-bold text-ink">
                    <Icon name="lightbulb" className="w-5 h-5 text-moss shrink-0" />
                    <span>Free &amp; lower-cost alternatives</span>
                  </div>
                  <ul className="space-y-1.5 text-[15px] text-soft">
                    {verdict.freeAlternatives.map((alt, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-moss font-bold mt-0.5" aria-hidden="true">
                          ·
                        </span>
                        <span>{alt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Trigger-Tailored Action */}
              {verdict.triggerAction && (
                <div className="bg-surface border border-line rounded-[20px] p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-[15px] font-bold text-moss">
                    <Icon name="wrench" className="w-5 h-5 shrink-0" />
                    <span>
                      {getTriggerActionHeading(
                        verdict.verdictTier,
                        verdict.snapshot.trigger,
                        verdict.snapshot.currency
                      )}
                    </span>
                  </div>
                  <p className="text-[15px] text-ink leading-relaxed">{verdict.triggerAction}</p>
                </div>
              )}

              {/* 30-Day Forecast */}
              {verdict.thirtyDayForecast && (
                <div className="bg-surface border border-line rounded-[20px] p-4 text-[15px] text-soft leading-relaxed">
                  <strong className="text-ink">30-day forecast: </strong>
                  {verdict.thirtyDayForecast}
                </div>
              )}

              {/* Alternatives Deep-Dive */}
              <AlternativesDeepDive
                verdict={verdict}
                inventory={state.inventory}
                profile={state.profile}
                hasAnyApiKey={hasAnyApiKey}
                activeProviderName={activeProviderName}
                messages={alternativesChat?.messages || []}
                isLoading={Boolean(alternativesChat?.isLoading)}
                error={alternativesChat?.error || ''}
                onSendMessage={onSendAlternativesMessage}
                onCancel={onCancelAlternativesChat}
                onAddOwnedItem={onAddInventoryItem}
                onOpenSettings={onOpenSettings}
                showToast={showToast}
              />
            </div>
          )}
        </div>

        {/* Slim Sticky Decision Bar (two primary choices only) */}
        <div
          ref={stickyBarRef}
          className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] md:static z-20 -mx-4 px-4 pt-3 pb-3 bg-ground/95 backdrop-blur-md border-t border-line md:mx-0 md:px-0 md:pt-2 md:pb-0 md:border-t-0 md:bg-transparent space-y-2"
        >
          <button
            type="button"
            onClick={() => onLogDecision('skipped')}
            className="w-full min-h-[56px] px-5 py-3.5 rounded-[16px] bg-moss text-moss-ink font-extrabold text-[17px] hover:opacity-95 active:scale-[0.99] transition flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apricot focus-visible:ring-offset-2 focus-visible:ring-offset-ground"
          >
            <Icon name="check" className="w-5 h-5 shrink-0" />
            <span>
              Let it pass · keep {formatMoney(verdict.snapshot.price, verdict.snapshot.currency)}
            </span>
          </button>

          <button
            type="button"
            aria-label={
              verdict.verdictTier === 'pause'
                ? `Wait ${recommendedWaitLabel} (suggested)`
                : `Wait ${recommendedWaitLabel}`
            }
            onClick={() => onParkVerdict(recommendedWaitHours)}
            className="w-full min-h-[48px] px-4 py-2.5 rounded-[16px] bg-surface border-[1.5px] border-line-strong text-ink hover:border-moss font-bold text-[15px] transition flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss focus-visible:ring-offset-2 focus-visible:ring-offset-ground"
          >
            <span>Wait {recommendedWaitLabel}</span>
            {verdict.verdictTier === 'pause' && (
              <span className="px-2.5 py-0.5 rounded-full bg-apricot text-apricot-ink text-[13px] font-extrabold">
                suggested
              </span>
            )}
          </button>
        </div>

        {/* Secondary Decision Controls (in normal flow so sticky bar stays slim) */}
        <div className="space-y-1 pt-0.5">
          <div className="flex flex-wrap items-center justify-center gap-1.5 text-[14px] text-soft">
            <span>Other lengths:</span>
            {WAIT_LENGTH_OPTIONS.map((opt) => (
              <button
                key={opt.hrs}
                type="button"
                onClick={() => onParkVerdict(opt.hrs)}
                className="min-h-[44px] px-3 py-1.5 rounded-full font-bold text-ink hover:text-moss hover:bg-surface transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onLogDecision('bought')}
            className="w-full min-h-[44px] py-2 text-[14px] font-bold text-soft hover:text-ink underline underline-offset-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-xl"
          >
            I bought it anyway (log honestly)
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* 30-Day Regret Check-In Banner (if any bought items are 30+ days old and unrated) */}
      <RegretCheckInCard
        items={pendingRegretCheckIns}
        currency={state.settings.currency}
        onOpenCheckIn={onOpenCheckIn}
      />

      {/* Post-Purchase 30-Day Accountability Strip */}
      {recentPurchaseBanner && (
        <div className="bg-surface border border-line rounded-[20px] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-[14px] space-y-0.5 min-w-0">
            <div className="font-bold text-ink">
              Logged “{recentPurchaseBanner.name}” — 30-day check-in scheduled
            </div>
            <p className="text-soft">
              Hold On. will ask how it’s actually going in 30 days. Want a calendar nudge or to add it to Owned?
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                downloadThirtyDayCheckInIcs(recentPurchaseBanner, state.settings.currency);
                onDownloadThirtyDayReminder?.();
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-[16px] bg-surface border border-line-strong text-ink text-[14px] font-bold flex items-center gap-1.5 hover:border-moss transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
            >
              <Icon name="calendar" className="w-4 h-4" />
              <span>Day-30 Reminder (.ics)</span>
            </button>
            {!state.inventory.some((i) => i.name.toLowerCase() === recentPurchaseBanner.name.toLowerCase()) && (
              <button
                type="button"
                onClick={() => onAddInventoryItem(recentPurchaseBanner.name, recentPurchaseBanner.category)}
                className="min-h-[44px] px-3.5 py-2 rounded-[16px] bg-moss text-moss-ink text-[14px] font-bold hover:opacity-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                + Add to Owned
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss post-purchase strip"
              onClick={onDismissRecentPurchase}
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-soft hover:text-ink transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
            >
              <Icon name="x" className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Up-front Hourly Wage Question (shown until confirmed or skipped) */}
      {!state.settings.hourlyWageConfirmed && (
        <div className="bg-surface border border-line rounded-[20px] p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="text-[14px] text-ink space-y-0.5">
              <label htmlFor="onboarding-hourly-wage" className="block font-bold">
                What do you earn per hour, after tax?
              </label>
              <p className="text-soft">
                Used to turn every price into hours of your working life.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenPatterns}
              className="min-h-[44px] inline-flex items-center text-[14px] font-bold text-moss underline underline-offset-2 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-lg px-1"
            >
              Set my Patterns
            </button>
          </div>
          <form onSubmit={handleSaveWagePrompt} className="flex flex-wrap items-center gap-2">
            <div className="relative flex items-center">
              <span className="absolute left-3.5 text-[15px] font-bold text-soft">
                {state.settings.currency}
              </span>
              <input
                id="onboarding-hourly-wage"
                type="number"
                inputMode="decimal"
                min="1"
                step="any"
                value={wagePromptDraft}
                onChange={(e) => setWagePromptDraft(e.target.value)}
                aria-label="Hourly wage after tax"
                className="w-28 min-h-[44px] pl-8 pr-3 py-2 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] font-bold text-ink focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
              />
            </div>
            <button
              type="submit"
              className="min-h-[44px] px-4 py-2 rounded-[16px] bg-moss text-moss-ink text-[14px] font-bold hover:opacity-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => onConfirmHourlyWage?.(hourlyWage, { skipped: true })}
              className="min-h-[44px] px-4 py-2 rounded-[16px] bg-surface text-soft border border-line-strong text-[14px] font-semibold hover:text-ink hover:border-moss transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
            >
              Skip for now
            </button>
          </form>
        </div>
      )}

      {/* Calm Status Pills: Patterns active & Skip streak */}
      {(hasProfile || skipStreak >= 2) && (
        <div className="flex flex-wrap items-center gap-2">
          {hasProfile && (
            <button
              type="button"
              onClick={onOpenPatterns}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface border border-line-strong text-moss text-[14px] font-bold hover:border-moss transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
            >
              <Icon name="compass" className="w-4 h-4" />
              <span>Patterns active</span>
            </button>
          )}
          {skipStreak >= 2 && (
            <span
              style={{ backgroundColor: 'color-mix(in srgb, var(--leaf) 18%, var(--surface))' }}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-leaf text-moss text-[14px] font-bold"
            >
              <Icon name="sprout" className="w-4 h-4" />
              <span>{skipStreak} passed in a row</span>
            </span>
          )}
        </div>
      )}

      {/* Analysing State */}
      {isAnalyzing ? (
        <div
          role="status"
          aria-live="polite"
          className="bg-surface border border-line rounded-[20px] p-6 sm:p-8 text-center space-y-5 animate-fadeIn"
        >
          <div className="relative mx-auto w-40 h-40 grid place-items-center">
            <svg viewBox="0 0 200 200" className="absolute inset-0 w-full h-full" aria-hidden="true">
              <circle
                className="animate-breathe"
                cx="100"
                cy="100"
                r="92"
                fill="color-mix(in srgb, var(--leaf) 18%, transparent)"
              />
              <circle cx="100" cy="100" r="64" fill="var(--surface)" stroke="var(--line)" strokeWidth="1.5" />
            </svg>
            <Icon name="drop" className="relative w-8 h-8 text-moss" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-[28px] text-ink">Thinking it through…</h2>
            <p className="text-[15px] text-soft">
              Taking a quiet moment to weigh {form.itemName || 'this one'} against what you value.
            </p>
          </div>
          <div>
            <button
              type="button"
              onClick={onCancelAnalysis}
              className="min-h-[44px] px-5 py-2.5 rounded-[16px] border border-line-strong bg-surface text-ink hover:border-moss text-[14px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        /* 3-Step Check Flow */
        <form onSubmit={handleStepperFormSubmit} className="space-y-5">
          {/* Stashed Verdict Return Banner (protects against accidental Edit taps) */}
          {hasStashedVerdict && onRestoreVerdict && (
            <div className="bg-surface border border-line rounded-[16px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[14px] text-soft">Editing your check — previous verdict kept safe.</span>
              <button
                type="button"
                onClick={onRestoreVerdict}
                className="min-h-[44px] px-3 py-1.5 rounded-[12px] text-[14px] font-bold text-moss underline underline-offset-2 hover:bg-ground/50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
              >
                Back to your verdict
              </button>
            </div>
          )}

          {/* Step Progress & Back Bar */}
          <div className="flex items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-[14px] font-semibold text-soft">
              {[1, 2, 3].map((n) => (
                <span
                  key={n}
                  aria-hidden="true"
                  className={`h-1.5 w-6 rounded-full transition-colors ${
                    n <= step ? 'bg-moss' : 'bg-line'
                  }`}
                />
              ))}
              <span className="ml-1">
                <span className="sr-only">Step </span>
                {step} of 3
              </span>
            </p>

            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep(step - 1)}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 -mr-2 rounded-[16px] text-[14px] font-bold text-soft hover:text-ink transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
              >
                <Icon name="arrowLeft" className="w-4 h-4" />
                <span>Back</span>
              </button>
            )}
          </div>

          {/* STEP 1: What's caught your eye? + Breathing Ring */}
          {step === 1 && (
            <div className="space-y-4 animate-fadeIn">
              <h2
                ref={stepHeadingRef}
                tabIndex={-1}
                className="font-display text-[30px] sm:text-[36px] text-ink outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-lg"
              >
                What’s caught your eye?
              </h2>

              <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-2.5">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="check-item-name" className="text-[14px] font-bold text-soft">
                    Item
                  </label>
                  <input
                    id="check-item-name"
                    type="text"
                    value={form.itemName}
                    onChange={(e) => {
                      form.setItemName(e.target.value);
                      if (step1Error) setStep1Error('');
                    }}
                    placeholder="Electric mug warmer"
                    className="w-full min-h-[52px] px-4 py-3 rounded-[16px] bg-surface border-[1.5px] border-line-strong text-[16px] sm:text-[18px] font-semibold text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss/40 focus:border-moss transition"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="check-item-price" className="text-[14px] font-bold text-soft">
                    Price ({state.settings.currency})
                  </label>
                  <input
                    id="check-item-price"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    value={form.itemPrice}
                    onChange={(e) => {
                      form.setItemPrice(e.target.value);
                      if (step1Error) setStep1Error('');
                    }}
                    placeholder="45"
                    className="w-full min-h-[52px] px-4 py-3 rounded-[16px] bg-surface border-[1.5px] border-line-strong text-[16px] sm:text-[18px] font-bold text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss/40 focus:border-moss transition"
                  />
                </div>
              </div>

              {step1Error && (
                <p role="alert" className="text-[14px] font-semibold text-clay">
                  {step1Error}
                </p>
              )}

              {/* Breathing Ring with Live Life-Hours */}
              <div className="flex flex-col items-center">
                <div className="relative w-full max-w-[300px] h-[230px] grid place-items-center">
                  <svg
                    viewBox="0 0 300 240"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    aria-hidden="true"
                  >
                    <circle
                      className="animate-breathe"
                      cx="150"
                      cy="120"
                      r="112"
                      fill="color-mix(in srgb, var(--leaf) 18%, transparent)"
                    />
                    <circle
                      cx="150"
                      cy="120"
                      r="86"
                      fill="var(--surface)"
                      stroke="var(--line)"
                      strokeWidth="1.5"
                    />
                  </svg>
                  <div className="relative text-center px-4">
                    <div className="font-display text-[42px] sm:text-[48px] leading-none text-ink tracking-tight">
                      {numericPrice > 0 ? formatHours(hoursWorked) : '0 hrs'}
                    </div>
                    <div className="text-[14px] text-soft mt-1.5">of your working life</div>
                    <button
                      type="button"
                      onClick={() => setEditingInlineWage((prev) => !prev)}
                      className="min-h-[44px] inline-flex items-center justify-center px-2 text-[14px] font-bold text-moss underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-lg"
                    >
                      at {state.settings.currency}
                      {hourlyWage}/hr · change
                    </button>
                  </div>
                </div>

                {/* Inline Hourly Wage Quick Edit */}
                {editingInlineWage && (
                  <div className="w-full max-w-sm bg-surface border border-line rounded-[16px] p-3.5 mt-1 space-y-2.5 animate-fadeIn">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="inline-hourly-wage" className="text-[14px] font-bold text-ink">
                        Hourly wage ({state.settings.currency}/hr)
                      </label>
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="min-h-[44px] inline-flex items-center text-[13px] font-bold text-moss underline px-1"
                      >
                        All settings
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        id="inline-hourly-wage"
                        type="number"
                        inputMode="decimal"
                        min="1"
                        step="any"
                        value={wagePromptDraft}
                        onChange={(e) => setWagePromptDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            e.stopPropagation();
                            handleSaveWagePrompt(e);
                          }
                        }}
                        className="flex-1 min-h-[44px] px-3.5 py-2 rounded-[14px] bg-ground/40 border border-line-strong text-[15px] font-bold text-ink focus:outline-none focus:ring-2 focus:ring-moss"
                      />
                      <button
                        type="button"
                        onClick={handleSaveWagePrompt}
                        className="min-h-[44px] px-4 py-2 rounded-[14px] bg-moss text-moss-ink text-[14px] font-bold hover:opacity-95 transition"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingInlineWage(false)}
                        className="min-h-[44px] px-3 py-2 rounded-[14px] border border-line-strong text-soft text-[14px] font-semibold hover:text-ink transition"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* Secondary Live Metrics (Cost-per-use, Goal %, Monthly Budget) */}
                {(costPerUse > 0 || goalImpactPct > 0 || monthlyBudget > 0) && (
                  <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[14px] mt-1 text-center">
                    {costPerUse > 0 && (
                      <span className="font-semibold text-soft">
                        {formatMoney(costPerUse, state.settings.currency)} / use
                      </span>
                    )}
                    {goalImpactPct > 0 && (
                      <span className="font-bold text-moss">
                        {goalImpactPct.toFixed(1)}% of {goalName}
                      </span>
                    )}
                    {monthlyBudget > 0 && (
                      <span className={`font-bold ${budgetAfter < 0 ? 'text-clay' : 'text-soft'}`}>
                        {budgetAfter < 0
                          ? `Over budget by ${formatMoney(Math.abs(budgetAfter), state.settings.currency)}`
                          : `Leaves ${formatMoney(budgetAfter, state.settings.currency)} this month`}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Step 1 Actions */}
              <div className="space-y-2 pt-1">
                <button
                  type="submit"
                  className="w-full min-h-[56px] px-6 py-3.5 rounded-[16px] bg-moss text-moss-ink font-extrabold text-[17px] hover:opacity-95 active:scale-[0.99] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apricot focus-visible:ring-offset-2 focus-visible:ring-offset-ground"
                >
                  Next: why now?
                </button>
                <button
                  type="button"
                  onClick={onQuickPause}
                  className="w-full min-h-[44px] px-4 py-2 text-[15px] font-bold text-soft hover:text-ink underline underline-offset-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-xl"
                >
                  Quick 3-day wait
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Why now, honestly? + Category */}
          {step === 2 && (
            <div className="space-y-5 animate-fadeIn">
              <h2
                ref={stepHeadingRef}
                tabIndex={-1}
                className="font-display text-[30px] sm:text-[36px] text-ink outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-lg"
              >
                Why now, honestly?
              </h2>

              <div className="space-y-2.5" role="radiogroup" aria-label="What triggered this urge">
                {TRIGGERS.map((t, idx) => {
                  const meta = TRIGGER_CARD_META[t.id] || { icon: 'drop', desc: '' };
                  const isSelected = form.itemTrigger === t.id;
                  return (
                    <button
                      key={t.id}
                      ref={(el) => {
                        triggerRefs.current[idx] = el;
                      }}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => form.setItemTrigger(t.id)}
                      onKeyDown={(e) => handleTriggerKeyDown(e, idx)}
                      style={
                        isSelected
                          ? { backgroundColor: 'color-mix(in srgb, var(--moss) 12%, var(--surface))' }
                          : undefined
                      }
                      className={`w-full min-h-[60px] flex items-center gap-3.5 px-4 py-3.5 rounded-[16px] border-[1.5px] text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss focus-visible:ring-offset-2 focus-visible:ring-offset-ground ${
                        isSelected
                          ? 'border-moss text-ink'
                          : 'bg-surface border-line-strong text-ink hover:border-moss'
                      }`}
                    >
                      <Icon name={meta.icon} className="w-6 h-6 text-moss shrink-0" />
                      <span className="min-w-0">
                        <span className="block text-[16px] font-bold leading-snug text-ink">{t.label}</span>
                        {meta.desc && (
                          <span className="block text-[14px] text-soft leading-snug">{meta.desc}</span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
              {form.formErrors?.trigger && (
                <p role="alert" className="text-[14px] font-semibold text-clay">
                  {form.formErrors.trigger}
                </p>
              )}

              {/* Category Chips */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[14px] font-bold text-soft">Category</span>
                  {form.isCategorySuggested && (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-apricot text-apricot-ink text-[13px] font-bold">
                      suggested
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {CATEGORIES.map((cat) => {
                    const isSelected = form.itemCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => form.setItemCategory(cat)}
                        className={`min-h-[44px] px-3.5 py-2 rounded-full text-[14px] font-bold border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                          isSelected
                            ? 'bg-moss text-moss-ink border-moss'
                            : 'bg-surface text-ink border-line-strong hover:border-moss'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
                {form.formErrors?.category && (
                  <p role="alert" className="text-[14px] font-semibold text-clay">
                    {form.formErrors.category}
                  </p>
                )}
              </div>

              {/* Step 2 Actions */}
              <div className="space-y-2 pt-1">
                <button
                  type="submit"
                  disabled={isAnalyzing}
                  className="w-full min-h-[56px] px-6 py-3.5 rounded-[16px] bg-moss text-moss-ink font-extrabold text-[17px] hover:opacity-95 active:scale-[0.99] transition disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apricot focus-visible:ring-offset-2 focus-visible:ring-offset-ground"
                >
                  Check it
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="w-full min-h-[44px] px-4 py-2 text-[15px] font-bold text-soft hover:text-ink underline underline-offset-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-xl"
                >
                  Add excuse, link or uses (optional)
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: Anything else? (optional) */}
          {step === 3 && (
            <div className="space-y-4 animate-fadeIn">
              <div>
                <h2
                  ref={stepHeadingRef}
                  tabIndex={-1}
                  className="font-display text-[30px] sm:text-[36px] text-ink outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-lg"
                >
                  Anything else?
                </h2>
                <p className="text-[15px] text-soft mt-1">
                  All optional — add context if you like, or head straight to your check.
                </p>
              </div>

              <div className="space-y-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="check-item-note" className="text-[14px] font-bold text-soft">
                    Your excuse (optional)
                  </label>
                  <input
                    id="check-item-note"
                    type="text"
                    value={form.itemNote}
                    onChange={(e) => form.setItemNote(e.target.value)}
                    placeholder="e.g., It's 20% off until midnight and looks great on TikTok..."
                    className="w-full min-h-[50px] px-4 py-3 rounded-[16px] bg-surface border-[1.5px] border-line-strong text-[16px] text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss/40 focus:border-moss transition"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="check-item-url" className="text-[14px] font-bold text-soft">
                    Product link (saved if you wait on it)
                  </label>
                  <input
                    id="check-item-url"
                    type="url"
                    value={form.itemUrl}
                    onChange={(e) => form.setItemUrl(e.target.value)}
                    placeholder="https://store.com/product..."
                    className="w-full min-h-[50px] px-4 py-3 rounded-[16px] bg-surface border-[1.5px] border-line-strong text-[16px] text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss/40 focus:border-moss transition"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="check-item-uses" className="text-[14px] font-bold text-soft">
                    Estimated uses per year
                  </label>
                  <input
                    id="check-item-uses"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    value={form.itemUsesPerYear}
                    onChange={(e) => form.setItemUsesPerYear(e.target.value)}
                    placeholder="e.g. 12"
                    className="w-full min-h-[50px] px-4 py-3 rounded-[16px] bg-surface border-[1.5px] border-line-strong text-[16px] font-bold text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss/40 focus:border-moss transition"
                  />
                  {costPerUse > 0 && (
                    <p className="text-[14px] font-semibold text-soft">
                      Works out to {formatMoney(costPerUse, state.settings.currency)} per use.
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isAnalyzing}
                  className="w-full min-h-[56px] px-6 py-3.5 rounded-[16px] bg-moss text-moss-ink font-extrabold text-[17px] hover:opacity-95 active:scale-[0.99] transition disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apricot focus-visible:ring-offset-2 focus-visible:ring-offset-ground"
                >
                  Check it
                </button>
              </div>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
