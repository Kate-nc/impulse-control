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
    badgeClass: 'bg-rose-100 dark:bg-rose-950/70 text-rose-900 dark:text-rose-200 border border-rose-200 dark:border-rose-800',
    icon: 'drop'
  },
  pause: {
    label: 'Wait first',
    badgeClass: 'bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800',
    icon: 'clock'
  },
  reasonable: {
    label: 'Fair buy',
    badgeClass: 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800',
    icon: 'check'
  }
};

const MATCH_TYPE_STYLES = {
  combo: {
    label: 'DIY Combo',
    badgeClass: 'bg-amber-100/90 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200'
  },
  repurpose: {
    label: 'Repurpose',
    badgeClass: 'bg-sky-100/90 dark:bg-sky-950/70 text-sky-900 dark:text-sky-200'
  },
  duplicate: {
    label: 'Already Own',
    badgeClass: 'bg-stone-200/80 dark:bg-zinc-700/80 text-stone-700 dark:text-zinc-200'
  }
};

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

  const step = form.checkStep || 1;
  const setStep = form.setCheckStep || (() => {});
  const stepHeadingRef = useRef(null);
  const hasMountedStepRef = useRef(false);

  useEffect(() => {
    setQuickOwnedDraft('');
    setAddedOwnedNames([]);
  }, [verdict]);

  useEffect(() => {
    setWagePromptDraft(String(hourlyWage));
  }, [hourlyWage]);

  useEffect(() => {
    if (!hasMountedStepRef.current) {
      hasMountedStepRef.current = true;
      return;
    }
    stepHeadingRef.current?.focus();
  }, [step]);

  const numericPrice = Math.max(0, parseFloat(form.itemPrice) || 0);
  const hoursWorked = numericPrice / hourlyWage;
  const estimatedUses = Math.max(0, parseInt(form.itemUsesPerYear, 10) || 0);
  const costPerUse = estimatedUses > 0 && numericPrice > 0 ? numericPrice / estimatedUses : 0;
  const goalImpactPct = goalName && goalTarget > 0 && numericPrice > 0 ? (numericPrice / goalTarget) * 100 : 0;
  const budgetAfter = monthlyBudget > 0 ? monthlyBudget - thisMonthSpent - numericPrice : null;
  const hasProfile = hasAnyProfileData(state.profile);

  const tierMeta = verdict ? VERDICT_TIER_STYLES[verdict.verdictTier] || VERDICT_TIER_STYLES.pause : null;
  const pauseLabel =
    verdict?.verdictTier === 'pause' && verdict?.recommendedPauseHours
      ? `Wait first · ${
          verdict.recommendedPauseHours === 168
            ? '7 days'
            : verdict.recommendedPauseHours === 72
              ? '3 days'
              : `${verdict.recommendedPauseHours}h`
        }`
      : tierMeta?.label;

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
              Hold on. will ask how it’s actually going in 30 days. Want a calendar nudge or to add it to Owned?
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                downloadThirtyDayCheckInIcs(recentPurchaseBanner, state.settings.currency);
                onDownloadThirtyDayReminder?.();
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-[16px] bg-surface border border-line text-ink text-[14px] font-bold flex items-center gap-1.5 hover:border-moss transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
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
                className="w-28 min-h-[44px] pl-8 pr-3 py-2 rounded-[16px] bg-ground/40 border border-line text-[15px] font-bold text-ink focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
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
              className="min-h-[44px] px-4 py-2 rounded-[16px] bg-surface text-soft border border-line text-[14px] font-semibold hover:text-ink hover:border-moss transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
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
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface border border-line text-moss text-[14px] font-bold hover:border-moss transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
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
              className="min-h-[44px] px-5 py-2.5 rounded-[16px] border border-line bg-surface text-ink hover:border-moss text-[14px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        /* 3-Step Check Flow */
        <form onSubmit={onSubmit} className="space-y-5">
          {/* Step Progress & Back Bar */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2" aria-label={`Step ${step} of 3`}>
              {[1, 2, 3].map((n) => (
                <span
                  key={n}
                  aria-hidden="true"
                  className={`h-1.5 w-6 rounded-full transition-colors ${
                    n <= step ? 'bg-moss' : 'bg-line'
                  }`}
                />
              ))}
              <span className="text-[14px] font-semibold text-soft ml-1">{step} of 3</span>
            </div>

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
                className="font-display text-[30px] sm:text-[36px] text-ink outline-none"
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
                    className="w-full min-h-[52px] px-4 py-3 rounded-[16px] bg-surface border-[1.5px] border-line text-[16px] sm:text-[18px] font-semibold text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss/40 focus:border-moss transition"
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
                    className="w-full min-h-[52px] px-4 py-3 rounded-[16px] bg-surface border-[1.5px] border-line text-[16px] sm:text-[18px] font-bold text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss/40 focus:border-moss transition"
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
                            handleSaveWagePrompt(e);
                          }
                        }}
                        className="flex-1 min-h-[44px] px-3.5 py-2 rounded-[14px] bg-ground/40 border border-line text-[15px] font-bold text-ink focus:outline-none focus:ring-2 focus:ring-moss"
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
                        className="min-h-[44px] px-3 py-2 rounded-[14px] border border-line text-soft text-[14px] font-semibold hover:text-ink transition"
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
                  type="button"
                  onClick={handleAdvanceToStep2}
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
                className="font-display text-[30px] sm:text-[36px] text-ink outline-none"
              >
                Why now, honestly?
              </h2>

              <div className="space-y-2.5" role="group" aria-label="What triggered this urge">
                {TRIGGERS.map((t) => {
                  const meta = TRIGGER_CARD_META[t.id] || { icon: 'drop', desc: '' };
                  const isSelected = form.itemTrigger === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => form.setItemTrigger(t.id)}
                      style={
                        isSelected
                          ? { backgroundColor: 'color-mix(in srgb, var(--moss) 12%, var(--surface))' }
                          : undefined
                      }
                      className={`w-full min-h-[60px] flex items-center gap-3.5 px-4 py-3.5 rounded-[16px] border-[1.5px] text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss focus-visible:ring-offset-2 focus-visible:ring-offset-ground ${
                        isSelected
                          ? 'border-moss text-ink'
                          : 'bg-surface border-line text-ink hover:border-moss/60'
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
                            : 'bg-surface text-ink border-line hover:border-moss'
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
                  className="font-display text-[30px] sm:text-[36px] text-ink outline-none"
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
                    className="w-full min-h-[50px] px-4 py-3 rounded-[16px] bg-surface border-[1.5px] border-line text-[16px] text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss/40 focus:border-moss transition"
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
                    className="w-full min-h-[50px] px-4 py-3 rounded-[16px] bg-surface border-[1.5px] border-line text-[16px] text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss/40 focus:border-moss transition"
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
                    className="w-full min-h-[50px] px-4 py-3 rounded-[16px] bg-surface border-[1.5px] border-line text-[16px] font-bold text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss/40 focus:border-moss transition"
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

      {/* Reality Check Verdict Result */}
      {verdict && verdict.snapshot && (
        <div
          ref={verdictRef}
          className="bg-white dark:bg-zinc-900 rounded-3xl border-2 border-zinc-900 dark:border-zinc-300 shadow-lg p-5 sm:p-7 space-y-5 animate-fadeIn scroll-mt-24"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 dark:border-zinc-800 pb-4">
            <div className="flex flex-wrap items-center gap-2">
              {tierMeta && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold ${tierMeta.badgeClass}`}
                >
                  <Icon name={tierMeta.icon} className="w-3 h-3" />
                  <span>{pauseLabel}</span>
                </span>
              )}

              {verdict.isOfflineFallback ? (
                verdict.apiError ? (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300 hover:bg-stone-200 dark:hover:bg-zinc-700 transition"
                  >
                    <Icon name="sparkles" className="w-3 h-3" />
                    <span>AI unavailable · used built-in coach</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300">
                    <Icon name="sparkles" className="w-3 h-3" />
                    <span>Built-in coach</span>
                  </span>
                )
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300">
                  <Icon name="sparkles" className="w-3 h-3" />
                  <span>
                    {AI_PROVIDERS[verdict.providerUsed]?.shortName || activeProviderName} •{' '}
                    {verdict.modelUsed || activeModel}
                    {verdict.failedOverFrom ? ' (Auto-failover)' : ''}
                  </span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs font-bold text-stone-600 dark:text-zinc-400">
              <span>
                {verdict.snapshot.name} • {formatMoney(verdict.snapshot.price, verdict.snapshot.currency)} (
                {formatHours(verdict.snapshot.hoursWorked)})
              </span>
            </div>
          </div>

          {verdict.apiError && (
            <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-2xl p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-extrabold text-rose-900 dark:text-rose-200">
                  <Icon name="alert" className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>
                    {verdict.apiError.providerName || 'AI'} API Error
                    {verdict.apiError.status ? ` (HTTP ${verdict.apiError.status})` : ''}
                    {verdict.apiError.model ? ` • ${verdict.apiError.model}` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold transition"
                >
                  Open Settings
                </button>
              </div>
              <p className="font-mono text-[11px] text-rose-800 dark:text-rose-300 break-words">
                {verdict.apiError.message}
              </p>
              {verdict.apiError.hint && (
                <p className="text-rose-900/90 dark:text-rose-200/90 leading-relaxed">{verdict.apiError.hint}</p>
              )}
            </div>
          )}

          <div>
            <h3 className="text-xl font-extrabold text-zinc-900 dark:text-white leading-snug">{verdict.headline}</h3>
            {verdict.realityCheck && (
              <p className="mt-2 text-sm text-stone-700 dark:text-zinc-300 leading-relaxed">{verdict.realityCheck}</p>
            )}
          </div>

          {/* Owned Inventory Alternatives OR Inline Reflection Prompt */}
          {Array.isArray(verdict.ownedMatches) && verdict.ownedMatches.length > 0 ? (
            (() => {
              const hasDiyAlternative = verdict.ownedMatches.some(
                (m) => m.matchType === 'combo' || m.matchType === 'repurpose'
              );
              return (
                <div className="bg-stone-50 dark:bg-zinc-800/60 rounded-2xl p-4 border border-stone-200/80 dark:border-zinc-700 space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-zinc-800 dark:text-zinc-200">
                    <Icon name="box" className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>{hasDiyAlternative ? 'Use From Owned' : 'Already in Owned'}</span>
                  </div>
                  <ul className="space-y-2.5 text-sm text-stone-700 dark:text-zinc-300">
                    {verdict.ownedMatches.map((match, idx) => {
                      const matchItems =
                        Array.isArray(match.items) && match.items.length > 0
                          ? match.items
                          : match.item
                            ? [match.item]
                            : [];
                      const typeMeta = MATCH_TYPE_STYLES[match.matchType] || null;
                      return (
                        <li
                          key={`${match.item || idx}-${idx}`}
                          className="rounded-xl bg-white/80 dark:bg-zinc-900/60 border border-stone-200/70 dark:border-zinc-700/70 p-3 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            {matchItems.map((ownedName, itemIdx) => (
                              <span key={`${ownedName}-${itemIdx}`} className="inline-flex items-center gap-1.5">
                                {itemIdx > 0 && (
                                  <span className="text-xs font-extrabold text-stone-400 dark:text-zinc-500">+</span>
                                )}
                                <span className="inline-flex px-2 py-0.5 rounded-lg bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200 text-xs font-bold">
                                  {ownedName}
                                </span>
                              </span>
                            ))}
                            {typeMeta && (
                              <span
                                className={`ml-auto inline-flex px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${typeMeta.badgeClass}`}
                              >
                                {typeMeta.label}
                              </span>
                            )}
                          </div>
                          {match.howToUse && <p className="text-sm leading-snug">{match.howToUse}</p>}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })()
          ) : (
            verdict.inventoryPrompt && (
              <div className="bg-stone-50 dark:bg-zinc-800/60 rounded-2xl p-4 border border-dashed border-stone-300 dark:border-zinc-700 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-zinc-800 dark:text-zinc-200">
                  <Icon name="box" className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Check Owned</span>
                </div>
                <p className="text-sm text-stone-700 dark:text-zinc-300 leading-snug">{verdict.inventoryPrompt}</p>
                {verdictStarterChips.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {verdictStarterChips.map((chip) => (
                      <button
                        key={chip.name}
                        type="button"
                        disabled={chip.alreadyOwned}
                        onClick={() => handleQuickAddStarterChip(chip.name)}
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition flex items-center gap-1 ${
                          chip.alreadyOwned
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 cursor-default'
                            : 'bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 border-stone-200 dark:border-zinc-700 hover:bg-zinc-900 dark:hover:bg-zinc-100 hover:text-white dark:hover:text-zinc-900 hover:border-zinc-900 dark:hover:border-zinc-100'
                        }`}
                      >
                        <Icon name={chip.alreadyOwned ? 'check' : 'plus'} className="w-3 h-3" />
                        <span>{chip.name}</span>
                      </button>
                    ))}
                  </div>
                )}
                <form onSubmit={handleQuickAddOwned} className="flex flex-col sm:flex-row gap-2 pt-0.5">
                  <label htmlFor="verdict-quick-owned" className="sr-only">
                    Add a similar item you already own
                  </label>
                  <input
                    id="verdict-quick-owned"
                    type="text"
                    value={quickOwnedDraft}
                    onChange={(e) => setQuickOwnedDraft(e.target.value)}
                    placeholder={`Add something you own to ${verdict.snapshot.category}...`}
                    className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
                  />
                  <button
                    type="submit"
                    disabled={!quickOwnedDraft.trim()}
                    className="px-3.5 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white disabled:opacity-40 text-white dark:text-zinc-900 text-xs font-bold transition flex items-center justify-center gap-1 shrink-0"
                  >
                    <Icon name="plus" className="w-3.5 h-3.5" />
                    <span>Add to Owned</span>
                  </button>
                </form>
                {addedOwnedNames.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      Added to Owned: {addedOwnedNames.join(', ')}
                    </p>
                    {onRecheckVerdict && (
                      <button
                        type="button"
                        disabled={isAnalyzing}
                        onClick={() => onRecheckVerdict(verdict.snapshot)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition"
                      >
                        <Icon name="refresh" className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} />
                        <span>Re-check with updated Owned</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          )}

          {/* Free / Lower-Cost Alternatives */}
          {Array.isArray(verdict.freeAlternatives) && verdict.freeAlternatives.length > 0 && (
            <div className="bg-stone-50/70 dark:bg-zinc-800/40 rounded-2xl p-4 border border-stone-200/70 dark:border-zinc-800 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-stone-700 dark:text-zinc-300">
                <Icon name="lightbulb" className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>Free &amp; Lower-Cost Alternatives</span>
              </div>
              <ul className="space-y-1.5 text-sm text-stone-700 dark:text-zinc-300">
                {verdict.freeAlternatives.map((alt, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold mt-0.5">•</span>
                    <span>{alt}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Trigger-Tailored Action */}
          {verdict.triggerAction && (
            <div className="bg-emerald-50/70 dark:bg-emerald-950/40 rounded-2xl p-4 border border-emerald-200/80 dark:border-emerald-900 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-900 dark:text-emerald-300">
                <Icon name="wrench" className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span>
                  {getTriggerActionHeading(
                    verdict.verdictTier,
                    verdict.snapshot.trigger,
                    verdict.snapshot.currency
                  )}
                </span>
              </div>
              <p className="text-sm text-emerald-950 dark:text-emerald-100 leading-relaxed">{verdict.triggerAction}</p>
            </div>
          )}

          {verdict.thirtyDayForecast && (
            <div className="text-xs text-stone-700 dark:text-amber-100/90 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/60 rounded-2xl p-3.5">
              <strong className="text-amber-950 dark:text-amber-300">30-Day Forecast: </strong>
              {verdict.thirtyDayForecast}
            </div>
          )}

          {/* Deep-Dive Into Alternatives (Quick Prompts + Inline Chat + External AI Handoff) */}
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

          <div className="pt-2 space-y-2.5">
            <div className="text-xs font-bold text-stone-600 dark:text-zinc-400 uppercase tracking-wider">
              What’s your move?
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onLogDecision('skipped')}
                className="py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-sm transition flex items-center justify-center gap-1.5"
              >
                <Icon name="check" className="w-4 h-4" />
                <span>Let it pass · keep {formatMoney(verdict.snapshot.price, verdict.snapshot.currency)}</span>
              </button>

              <div className="flex gap-1.5">
                {[
                  { label: 'Wait 24h', hrs: 24 },
                  { label: 'Wait 3 days', hrs: 72 },
                  { label: 'Wait 7 days', hrs: 168 }
                ].map((opt) => {
                  const isRecommended =
                    verdict.verdictTier === 'pause' && verdict.recommendedPauseHours === opt.hrs;
                  return (
                    <button
                      key={opt.hrs}
                      type="button"
                      aria-label={isRecommended ? `${opt.label} (recommended)` : undefined}
                      onClick={() => onParkVerdict(opt.hrs)}
                      className={`flex-1 py-3 px-2 rounded-2xl bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-900 font-bold text-xs transition ${
                        isRecommended ? 'ring-2 ring-amber-400 ring-offset-2 dark:ring-offset-zinc-900' : ''
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onLogDecision('bought')}
              className="w-full py-2 text-xs font-semibold text-stone-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition"
            >
              I bought it anyway (log honestly)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
