import { useEffect, useState } from 'react';
import { AI_PROVIDERS, CATEGORIES, QUICK_ADD_PACKS, TRIGGERS } from '../data/catalog.js';
import { downloadThirtyDayCheckInIcs, formatHours, formatMoney } from '../utils/format.js';
import { hasAnyProfileData } from '../utils/profileImport.js';
import { Icon } from './Icon.jsx';
import { RegretCheckInCard } from './RegretCheckInCard.jsx';
import { AlternativesDeepDive } from './AlternativesDeepDive.jsx';

const VERDICT_TIER_STYLES = {
  skip: {
    label: 'Let it pass',
    badgeClass: 'bg-rose-100 dark:bg-rose-950/70 text-rose-900 dark:text-rose-200 border border-rose-200 dark:border-rose-800',
    icon: 'flame'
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
  const [showExtraFields, setShowExtraFields] = useState(false);
  const [quickOwnedDraft, setQuickOwnedDraft] = useState('');
  const [addedOwnedNames, setAddedOwnedNames] = useState([]);
  const [wagePromptDraft, setWagePromptDraft] = useState(String(hourlyWage));

  useEffect(() => {
    setQuickOwnedDraft('');
    setAddedOwnedNames([]);
  }, [verdict]);

  useEffect(() => {
    setWagePromptDraft(String(hourlyWage));
  }, [hourlyWage]);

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
    <div className="space-y-6">
      {/* 30-Day Regret Check-In Banner (if any bought items are 30+ days old and unrated) */}
      <RegretCheckInCard
        items={pendingRegretCheckIns}
        currency={state.settings.currency}
        onOpenCheckIn={onOpenCheckIn}
      />

      {/* Post-Purchase 30-Day Accountability Strip */}
      {recentPurchaseBanner && (
        <div className="bg-stone-100/95 dark:bg-zinc-900 border border-stone-300 dark:border-zinc-700 rounded-3xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs space-y-0.5 min-w-0">
            <div className="font-extrabold text-zinc-900 dark:text-white">
              Logged “{recentPurchaseBanner.name}” — 30-day check-in scheduled
            </div>
            <p className="text-stone-600 dark:text-zinc-400">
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
              className="px-3 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-bold flex items-center gap-1.5 hover:opacity-90 transition"
            >
              <Icon name="calendar" className="w-3.5 h-3.5" />
              <span>Day-30 Reminder (.ics)</span>
            </button>
            {!state.inventory.some((i) => i.name.toLowerCase() === recentPurchaseBanner.name.toLowerCase()) && (
              <button
                type="button"
                onClick={() => onAddInventoryItem(recentPurchaseBanner.name, recentPurchaseBanner.category)}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
              >
                + Add to Owned
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss post-purchase strip"
              onClick={onDismissRecentPurchase}
              className="p-1.5 rounded-lg text-stone-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition"
            >
              <Icon name="x" className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Up-front Hourly Wage Question (shown until confirmed or skipped) */}
      {!state.settings.hourlyWageConfirmed && (
        <div className="bg-stone-100/95 dark:bg-zinc-900 border border-stone-300 dark:border-zinc-700 rounded-3xl p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="text-xs text-zinc-900 dark:text-zinc-100 space-y-0.5">
              <label htmlFor="onboarding-hourly-wage" className="block font-extrabold">
                What do you earn per hour, after tax?
              </label>
              <p className="text-stone-600 dark:text-zinc-400">
                Used to turn every price into hours of your working life.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenPatterns}
              className="text-xs font-bold text-stone-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white underline shrink-0"
            >
              Set my Patterns
            </button>
          </div>
          <form onSubmit={handleSaveWagePrompt} className="flex flex-wrap items-center gap-2">
            <div className="relative flex items-center">
              <span className="absolute left-3 text-xs font-bold text-stone-500 dark:text-zinc-400">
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
                className="w-28 pl-7 pr-3 py-1.5 rounded-xl bg-white dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
              />
            </div>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-bold hover:opacity-90 transition"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => onConfirmHourlyWage?.(hourlyWage, { skipped: true })}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-800 text-stone-700 dark:text-zinc-300 border border-stone-200 dark:border-zinc-700 text-xs font-semibold hover:bg-stone-50 dark:hover:bg-zinc-700 transition"
            >
              Skip for now
            </button>
          </form>
        </div>
      )}

      <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200/90 dark:border-zinc-800 shadow-sm p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[11px] font-bold uppercase tracking-wider">
                <Icon name="flame" className="w-3.5 h-3.5" />
                Check
              </span>
              {hasProfile && (
                <button
                  type="button"
                  onClick={onOpenPatterns}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300 text-[11px] font-bold hover:bg-stone-200 dark:hover:bg-zinc-700 transition"
                >
                  <Icon name="compass" className="w-3 h-3" />
                  <span>Patterns Active</span>
                </button>
              )}
              {skipStreak >= 2 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold">
                  🔥 {skipStreak} skipped in a row
                </span>
              )}
            </div>
            <h2 className="text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
              What are you tempted to buy?
            </h2>
          </div>

          {/* Clickable Live Life-Energy Pill */}
          <button
            type="button"
            onClick={onOpenSettings}
            title="Click to edit your hourly wage, monthly budget, or savings goal in Settings"
            className="bg-stone-100 dark:bg-zinc-800/80 hover:bg-stone-200/80 dark:hover:bg-zinc-800 border border-stone-200 dark:border-zinc-700 rounded-2xl px-3.5 py-2 text-right transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-stone-600 dark:text-zinc-400">
              Life-Energy Cost
            </div>
            <div className="text-base font-extrabold text-zinc-900 dark:text-white">
              {numericPrice > 0 ? formatHours(hoursWorked) : '0 hrs'}
            </div>
            <div className="text-[10px] text-stone-600 dark:text-zinc-400">
              at {state.settings.currency}
              {hourlyWage}/hr • Edit
            </div>
            {costPerUse > 0 && (
              <div className="text-[10px] font-bold text-rose-700 dark:text-rose-300 mt-0.5">
                {formatMoney(costPerUse, state.settings.currency)} / use
              </div>
            )}
            {goalImpactPct > 0 && (
              <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                {goalImpactPct.toFixed(1)}% of {goalName}
              </div>
            )}
            {monthlyBudget > 0 && (
              <div
                className={`text-[10px] font-bold mt-0.5 ${
                  budgetAfter < 0
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-stone-700 dark:text-zinc-300'
                }`}
              >
                {budgetAfter < 0
                  ? `Over budget by ${formatMoney(Math.abs(budgetAfter), state.settings.currency)}`
                  : `Leaves ${formatMoney(budgetAfter, state.settings.currency)} this mo`}
              </div>
            )}
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <label
                htmlFor="check-item-name"
                className="block text-xs font-bold text-stone-700 dark:text-zinc-300 mb-1.5"
              >
                Item Name
              </label>
              <input
                id="check-item-name"
                type="text"
                value={form.itemName}
                onChange={(e) => form.setItemName(e.target.value)}
                placeholder={`e.g., ${state.settings.currency}60 electric mug warmer, 3rd pair of beige loafers...`}
                className="w-full px-4 py-3 rounded-2xl bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 text-sm font-medium text-zinc-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300 focus:bg-white dark:focus:bg-zinc-800 transition"
              />
            </div>

            <div>
              <label
                htmlFor="check-item-price"
                className="block text-xs font-bold text-stone-700 dark:text-zinc-300 mb-1.5"
              >
                Price ({state.settings.currency})
              </label>
              <input
                id="check-item-price"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={form.itemPrice}
                onChange={(e) => form.setItemPrice(e.target.value)}
                placeholder="45.00"
                className="w-full px-4 py-3 rounded-2xl bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 text-sm font-bold text-zinc-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300 focus:bg-white dark:focus:bg-zinc-800 transition"
              />
            </div>
          </div>

          {/* Category Pills */}
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="text-xs font-bold text-stone-700 dark:text-zinc-300">Category</span>
              {form.isCategorySuggested && (
                <span className="text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
                  suggested
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => form.setItemCategory(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 ${
                    form.itemCategory === cat
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                      : 'bg-stone-50 dark:bg-zinc-800/60 text-stone-700 dark:text-zinc-300 border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            {form.formErrors?.category && (
              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400 mt-1.5">
                {form.formErrors.category}
              </p>
            )}
          </div>

          {/* Trigger Check-in */}
          <div>
            <span className="block text-xs font-bold text-stone-700 dark:text-zinc-300 mb-1.5">
              Be honest — what triggered this urge?
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {TRIGGERS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => form.setItemTrigger(t.id)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold border text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                    form.itemTrigger === t.id
                      ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200 border-rose-300 dark:border-rose-700 ring-1 ring-rose-300 dark:ring-rose-700'
                      : 'bg-stone-50 dark:bg-zinc-800/60 text-stone-700 dark:text-zinc-300 border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  <span className="text-base">{t.emoji}</span>
                  <span className="leading-tight">{t.label}</span>
                </button>
              ))}
            </div>
            {form.formErrors?.trigger && (
              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400 mt-1.5">
                {form.formErrors.trigger}
              </p>
            )}
          </div>

          {/* Optional Justification */}
          <div>
            <label
              htmlFor="check-item-note"
              className="block text-xs font-bold text-stone-700 dark:text-zinc-300 mb-1.5"
            >
              Your excuse (optional)
            </label>
            <input
              id="check-item-note"
              type="text"
              value={form.itemNote}
              onChange={(e) => form.setItemNote(e.target.value)}
              placeholder="e.g., It's 20% off until midnight and looks great on TikTok..."
              className="w-full px-4 py-2.5 rounded-2xl bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 text-xs font-medium text-zinc-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300 focus:bg-white dark:focus:bg-zinc-800 transition"
            />
          </div>

          {/* Collapsible Extra Details: Product URL + Cost-Per-Use */}
          <div>
            <button
              type="button"
              onClick={() => setShowExtraFields(!showExtraFields)}
              className="inline-flex items-center gap-1 text-xs font-bold text-stone-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition"
            >
              <Icon
                name="chevronDown"
                className={`w-3.5 h-3.5 transition-transform ${showExtraFields ? 'rotate-180' : ''}`}
              />
              <span>
                {showExtraFields
                  ? 'Hide product link & cost-per-use'
                  : 'Add product link or cost-per-use estimate (optional)'}
              </span>
            </button>

            {showExtraFields && (
              <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-2xl bg-stone-50 dark:bg-zinc-800/50 border border-stone-200 dark:border-zinc-700">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="check-item-url"
                    className="block text-[11px] font-bold text-stone-700 dark:text-zinc-300 mb-1"
                  >
                    Product URL (saved if you wait on it)
                  </label>
                  <input
                    id="check-item-url"
                    type="url"
                    value={form.itemUrl}
                    onChange={(e) => form.setItemUrl(e.target.value)}
                    placeholder="https://store.com/product..."
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
                  />
                </div>
                <div>
                  <label
                    htmlFor="check-item-uses"
                    className="block text-[11px] font-bold text-stone-700 dark:text-zinc-300 mb-1"
                  >
                    Est. uses / year
                  </label>
                  <input
                    id="check-item-uses"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    value={form.itemUsesPerYear}
                    onChange={(e) => form.setItemUsesPerYear(e.target.value)}
                    placeholder="e.g. 5"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="submit"
              disabled={isAnalyzing}
              className="flex-1 py-3.5 px-6 rounded-2xl bg-rose-600 hover:bg-rose-700 active:scale-[0.99] text-white font-extrabold text-sm shadow-md shadow-rose-600/20 transition flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Icon name="sparkles" className="w-4 h-4" />
              <span>{isAnalyzing ? 'De-influencing you...' : 'Check it'}</span>
            </button>

            {isAnalyzing ? (
              <button
                type="button"
                onClick={onCancelAnalysis}
                className="py-3.5 px-5 rounded-2xl border border-stone-300 dark:border-zinc-700 text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 font-bold text-xs transition"
              >
                Cancel
              </button>
            ) : (
              <button
                type="button"
                onClick={onQuickPause}
                title="Skip the check and wait 3 days"
                className="py-3.5 px-4 rounded-2xl bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 font-bold text-xs transition flex items-center justify-center gap-1.5"
              >
                <Icon name="clock" className="w-4 h-4" />
                <span>Quick 3-day wait</span>
              </button>
            )}
          </div>
        </form>
      </div>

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
