import { useMemo, useState } from 'react';
import {
  CATEGORIES,
  CHECK_IN_REGRET_REASONS,
  CHECK_IN_USAGE_OPTIONS,
  CHECK_IN_WORTH_IT_REASONS,
  DANGER_ZONE_PRESETS,
  PERSONAL_TRIGGER_PRESETS,
  REGRET_PATTERN_PRESETS,
  TRIGGERS,
  WORTH_IT_TRAIT_PRESETS
} from '../data/catalog.js';
import { formatUsageLabel, REGRET_OPTIONS } from '../utils/analytics.js';
import { formatMoney } from '../utils/format.js';
import {
  buildExternalAuditPrompt,
  hasAnyProfileData,
  parseExternalProfileInput
} from '../utils/profileImport.js';
import { Icon } from './Icon.jsx';

function TagPickerCard({
  title,
  subtitle,
  presets = [],
  selected = [],
  placeholder = 'Add your own...',
  accent = 'zinc',
  onToggle,
  onAddCustom,
  onRemove
}) {
  const [draft, setDraft] = useState('');
  const selectedLower = useMemo(() => new Set(selected.map((s) => s.toLowerCase())), [selected]);
  const presetLower = useMemo(() => new Set(presets.map((p) => p.toLowerCase())), [presets]);
  const customItems = useMemo(
    () => selected.filter((s) => !presetLower.has(s.toLowerCase())),
    [selected, presetLower]
  );

  const activePillClass =
    accent === 'rose'
      ? 'bg-rose-600 text-white border-rose-600'
      : accent === 'emerald'
        ? 'bg-emerald-600 text-white border-emerald-600'
        : accent === 'amber'
          ? 'bg-amber-600 text-white border-amber-600'
          : 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100';

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned) return;
    onAddCustom(cleaned);
    setDraft('');
  };

  return (
    <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-5 space-y-3.5 shadow-sm">
      <div>
        <h3 className="text-sm font-extrabold text-zinc-900 dark:text-white">{title}</h3>
        {subtitle && <p className="text-xs text-stone-600 dark:text-zinc-400 mt-0.5">{subtitle}</p>}
      </div>

      {presets.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {presets.map((preset) => {
            const isSelected = selectedLower.has(preset.toLowerCase());
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onToggle(preset)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                  isSelected
                    ? activePillClass
                    : 'bg-stone-50 dark:bg-zinc-800/60 text-stone-700 dark:text-zinc-300 border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800'
                }`}
              >
                {isSelected ? '✓ ' : '+ '}
                {preset}
              </button>
            );
          })}
        </div>
      )}

      {customItems.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {customItems.map((item) => (
            <span
              key={item}
              className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl text-xs font-bold bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900"
            >
              <span>{item}</span>
              <button
                type="button"
                onClick={() => onRemove(item)}
                aria-label={`Remove ${item}`}
                className="p-0.5 rounded-md hover:bg-white/20 dark:hover:bg-zinc-900/20 transition"
              >
                <Icon name="x" className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={placeholder}
          className="flex-1 px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          className="px-3.5 py-2 rounded-xl bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 disabled:opacity-40 text-zinc-900 dark:text-zinc-100 text-xs font-bold transition flex items-center gap-1 shrink-0"
        >
          <Icon name="plus" className="w-3.5 h-3.5" />
          <span>Add</span>
        </button>
      </form>
    </div>
  );
}

export function PatternsTab({
  profile,
  history,
  currency,
  hasAnyApiKey,
  activeProviderName,
  isSynthesizingSummary,
  onUpdateProfile,
  onToggleProfileListItem,
  onAddProfileListItem,
  onRemoveProfileListItem,
  onAddTakeaway,
  onRemoveTakeaway,
  onApplyExternalImport,
  onSynthesizeSummary,
  onAddBaselinePurchase,
  onDeleteHistoryItem,
  onOpenSettings,
  showToast
}) {
  const [section, setSection] = useState('profile'); // 'profile' | 'external' | 'baseline'
  const [ruleDraft, setRuleDraft] = useState('');
  const [takeawayDraft, setTakeawayDraft] = useState('');

  // External AI handoff state
  const [promptMode, setPromptMode] = useState('orders'); // 'orders' | 'interview'
  const [showPromptPreview, setShowPromptPreview] = useState(false);
  const [externalInput, setExternalInput] = useState('');
  const [parsedPreview, setParsedPreview] = useState(null);
  const [includeImportedPurchases, setIncludeImportedPurchases] = useState(true);

  // Baseline past purchase logger state
  const [bpName, setBpName] = useState('');
  const [bpPrice, setBpPrice] = useState('');
  const [bpCategory, setBpCategory] = useState('Kitchen & Home');
  const [bpTrigger, setBpTrigger] = useState('boredom');
  const [bpRating, setBpRating] = useState('regret');
  const [bpUsage, setBpUsage] = useState('rarely');
  const [bpReasons, setBpReasons] = useState([]);
  const [bpNote, setBpNote] = useState('');

  const baselinePurchases = useMemo(
    () => (Array.isArray(history) ? history.filter((h) => h.isBaselineSeed) : []),
    [history]
  );

  const profilePopulated = useMemo(() => hasAnyProfileData(profile), [profile]);
  const generatedPrompt = useMemo(
    () => buildExternalAuditPrompt(promptMode, { currency }),
    [promptMode, currency]
  );

  const reasonChoices = bpRating === 'worth_it' ? CHECK_IN_WORTH_IT_REASONS : CHECK_IN_REGRET_REASONS;

  const handleCopyPrompt = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(generatedPrompt);
      } else {
        const ta = document.createElement('textarea');
        ta.value = generatedPrompt;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast('Baseline audit prompt copied! Paste it into your AI assistant.', 'emerald');
    } catch {
      setShowPromptPreview(true);
      showToast('Could not auto-copy — select and copy the prompt below.', 'dark');
    }
  };

  const handleParseExternal = () => {
    const result = parseExternalProfileInput(externalInput);
    if (!result.ok) {
      showToast(result.error || 'Paste a summary or JSON block first.', 'rose');
      return;
    }
    setParsedPreview(result);
    setIncludeImportedPurchases(result.pastPurchases.length > 0);
  };

  const handleConfirmExternalImport = (mode) => {
    if (!parsedPreview) return;
    onApplyExternalImport({
      profile: parsedPreview.profile,
      pastPurchases: includeImportedPurchases ? parsedPreview.pastPurchases : [],
      mode
    });
    setParsedPreview(null);
    setExternalInput('');
    setSection('profile');
  };

  const handleAddRule = (e) => {
    e.preventDefault();
    const cleaned = ruleDraft.trim();
    if (!cleaned) return;
    onAddProfileListItem('personalRules', cleaned);
    setRuleDraft('');
  };

  const handleAddManualTakeaway = (e) => {
    e.preventDefault();
    const cleaned = takeawayDraft.trim();
    if (!cleaned) return;
    onAddTakeaway(cleaned, '');
    setTakeawayDraft('');
  };

  const handleToggleBpReason = (reason) => {
    setBpReasons((prev) =>
      prev.includes(reason) ? prev.filter((r) => r !== reason) : [...prev, reason]
    );
  };

  const handleSubmitBaselinePurchase = (e) => {
    e.preventDefault();
    const name = bpName.trim();
    if (!name) {
      showToast('Enter the item name first.', 'rose');
      return;
    }
    const price = Math.max(0, parseFloat(bpPrice) || 0);
    onAddBaselinePurchase({
      name,
      price,
      category: bpCategory,
      trigger: bpTrigger,
      regretRating: bpRating,
      checkInUsage: bpUsage,
      checkInReasons: bpReasons,
      checkInNote: bpNote.trim()
    });
    setBpName('');
    setBpPrice('');
    setBpReasons([]);
    setBpNote('');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-extrabold text-zinc-900 dark:text-white">My Patterns &amp; Baseline</h2>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                profilePopulated
                  ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                  : 'bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-300'
              }`}
            >
              {profilePopulated ? 'Active in Reality Checks' : 'Not set up yet'}
            </span>
          </div>
          <p className="text-xs text-stone-600 dark:text-zinc-400 mt-1">
            Tell Hold On. what triggers your impulse buys and why you tend to regret them—every future Reality Check
            uses this.
          </p>
        </div>
      </div>

      {/* Sub-navigation Pills */}
      <div
        role="tablist"
        aria-label="Patterns sections"
        className="grid grid-cols-3 gap-1.5 bg-stone-200/70 dark:bg-zinc-900 p-1 rounded-2xl border border-transparent dark:border-zinc-800"
      >
        {[
          { id: 'profile', label: 'My Profile' },
          { id: 'external', label: 'External AI' },
          {
            id: 'baseline',
            label: `Past Buys${baselinePurchases.length > 0 ? ` (${baselinePurchases.length})` : ''}`
          }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={section === tab.id}
            onClick={() => setSection(tab.id)}
            className={`py-2 px-2.5 rounded-xl text-xs font-bold transition ${
              section === tab.id
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                : 'text-stone-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* SECTION 1: IN-APP GUIDED PROFILE */}
      {section === 'profile' && (
        <div className="space-y-4">
          {!profilePopulated && (
            <div className="bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/70 rounded-3xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-amber-950 dark:text-amber-100 space-y-0.5">
                <div className="font-extrabold">Want a fast head start?</div>
                <p className="text-amber-900/90 dark:text-amber-200/80">
                  Tap a few chips below, log 2–3 past regrets, or hand off your order history to an external AI agent
                  and paste the summary right in.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSection('external')}
                className="px-3.5 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-bold hover:opacity-90 transition shrink-0"
              >
                Use External AI Prompt
              </button>
            </div>
          )}

          <TagPickerCard
            title="What Triggers My Impulse Buys"
            subtitle="Pick the moods, habits, or moments when you’re most likely to start browsing."
            presets={PERSONAL_TRIGGER_PRESETS}
            selected={profile.personalTriggers}
            placeholder="e.g., Sunday evening dread, seeing a friend's haul..."
            accent="rose"
            onToggle={(item) => onToggleProfileListItem('personalTriggers', item)}
            onAddCustom={(item) => onAddProfileListItem('personalTriggers', item)}
            onRemove={(item) => onRemoveProfileListItem('personalTriggers', item)}
          />

          <TagPickerCard
            title="My Danger Zones (Apps, Stores & Times)"
            subtitle="Where or when your guard is lowest—Reality Checks will watch for these."
            presets={DANGER_ZONE_PRESETS}
            selected={profile.dangerZones}
            placeholder="e.g., Etsy on my phone, Sephora sales, Target..."
            accent="amber"
            onToggle={(item) => onToggleProfileListItem('dangerZones', item)}
            onAddCustom={(item) => onAddProfileListItem('dangerZones', item)}
            onRemove={(item) => onRemoveProfileListItem('dangerZones', item)}
          />

          <TagPickerCard
            title="Why I Tend to Regret Purchases"
            subtitle="Be brutally honest—these are the exact traps Hold On. will test your excuses against."
            presets={REGRET_PATTERN_PRESETS}
            selected={profile.regretPatterns}
            placeholder="e.g., Bought a niche gadget I used twice..."
            accent="rose"
            onToggle={(item) => onToggleProfileListItem('regretPatterns', item)}
            onAddCustom={(item) => onAddProfileListItem('regretPatterns', item)}
            onRemove={(item) => onRemoveProfileListItem('regretPatterns', item)}
          />

          <TagPickerCard
            title="What Actually Makes a Purchase Worth It"
            subtitle="So the app knows the difference between genuine value and impulse bait for you."
            presets={WORTH_IT_TRAIT_PRESETS}
            selected={profile.worthItTraits}
            placeholder="e.g., Fits my actual routine today..."
            accent="emerald"
            onToggle={(item) => onToggleProfileListItem('worthItTraits', item)}
            onAddCustom={(item) => onAddProfileListItem('worthItTraits', item)}
            onRemove={(item) => onRemoveProfileListItem('worthItTraits', item)}
          />

          {/* Personal Rules / Guardrails */}
          <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-5 space-y-3.5 shadow-sm">
            <div className="flex items-center gap-2">
              <Icon name="shield" className="w-4 h-4 text-zinc-700 dark:text-zinc-300" />
              <div>
                <h3 className="text-sm font-extrabold text-zinc-900 dark:text-white">My Personal Guardrails</h3>
                <p className="text-xs text-stone-600 dark:text-zinc-400">
                  Short rules you want your future self (and the AI) to enforce.
                </p>
              </div>
            </div>

            {profile.personalRules.length > 0 && (
              <ul className="space-y-2">
                {profile.personalRules.map((rule) => (
                  <li
                    key={rule}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-stone-50 dark:bg-zinc-800/70 border border-stone-200/80 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-zinc-100"
                  >
                    <span>“{rule}”</span>
                    <button
                      type="button"
                      onClick={() => onRemoveProfileListItem('personalRules', rule)}
                      aria-label={`Remove rule: ${rule}`}
                      className="p-1 text-stone-500 hover:text-rose-600 dark:text-zinc-400 dark:hover:text-rose-400 transition shrink-0"
                    >
                      <Icon name="x" className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={handleAddRule} className="flex gap-2">
              <input
                type="text"
                value={ruleDraft}
                onChange={(e) => setRuleDraft(e.target.value)}
                placeholder="e.g., No clothes shopping after 9pm; Wait 7 days on any hobby gear..."
                className="flex-1 px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
              />
              <button
                type="submit"
                disabled={!ruleDraft.trim()}
                className="px-3.5 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 hover:opacity-90 disabled:opacity-40 text-white dark:text-zinc-900 text-xs font-bold transition shrink-0"
              >
                Add Rule
              </button>
            </form>
          </div>

          {/* Learned Takeaways from 30-Day Check-Ins */}
          <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-5 space-y-3.5 shadow-sm">
            <div className="flex items-center gap-2">
              <Icon name="lightbulb" className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <div>
                <h3 className="text-sm font-extrabold text-zinc-900 dark:text-white">
                  Lessons Learned from 30-Day Check-Ins
                </h3>
                <p className="text-xs text-stone-600 dark:text-zinc-400">
                  Distilled from your purchase debriefs (or added directly here) and fed into future Reality Checks.
                </p>
              </div>
            </div>

            {profile.learnedTakeaways.length > 0 ? (
              <ul className="space-y-2">
                {profile.learnedTakeaways.map((tk) => (
                  <li
                    key={tk.id}
                    className="flex items-start justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 text-xs text-amber-950 dark:text-amber-100"
                  >
                    <div className="space-y-0.5">
                      <div className="font-semibold leading-snug">{tk.text}</div>
                      {tk.sourceItemName && (
                        <div className="text-[10px] text-amber-800/80 dark:text-amber-300/80">
                          From 30-day debrief: {tk.sourceItemName}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveTakeaway(tk.id)}
                      aria-label="Remove takeaway"
                      className="p-1 text-amber-800/70 hover:text-rose-600 dark:text-amber-300/70 dark:hover:text-rose-400 transition shrink-0"
                    >
                      <Icon name="x" className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-stone-500 dark:text-zinc-400">
                No 30-day lessons yet. Complete a 30-day purchase debrief or jot down a takeaway below.
              </p>
            )}

            <form onSubmit={handleAddManualTakeaway} className="flex gap-2">
              <input
                type="text"
                value={takeawayDraft}
                onChange={(e) => setTakeawayDraft(e.target.value)}
                placeholder="Add a personal lesson (e.g., Single-use kitchen gadgets always collect dust)..."
                className="flex-1 px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
              />
              <button
                type="submit"
                disabled={!takeawayDraft.trim()}
                className="px-3.5 py-2 rounded-xl bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 disabled:opacity-40 text-zinc-900 dark:text-zinc-100 text-xs font-bold transition shrink-0"
              >
                Save Lesson
              </button>
            </form>
          </div>

          {/* Editable AI Coaching Baseline Summary */}
          <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-5 space-y-3 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-zinc-900 dark:text-white">
                  Personal Coaching Summary (AI Context)
                </h3>
                <p className="text-xs text-stone-600 dark:text-zinc-400 mt-0.5">
                  A short summary injected into every AI Reality Check—edit freely, paste from an external AI, or
                  auto-synthesize from your patterns above.
                </p>
              </div>
              {hasAnyApiKey ? (
                <button
                  type="button"
                  disabled={isSynthesizingSummary}
                  onClick={onSynthesizeSummary}
                  className="px-3 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 hover:opacity-90 disabled:opacity-50 text-white dark:text-zinc-900 text-xs font-bold transition flex items-center gap-1.5 shrink-0"
                >
                  <Icon name="sparkles" className={`w-3.5 h-3.5 ${isSynthesizingSummary ? 'animate-spin' : ''}`} />
                  <span>{isSynthesizingSummary ? 'Synthesizing...' : `Synthesize with ${activeProviderName}`}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300 text-xs font-bold hover:bg-stone-200 dark:hover:bg-zinc-700 transition shrink-0"
                >
                  Add AI Key to Synthesize
                </button>
              )}
            </div>

            <textarea
              rows={4}
              value={profile.aiBaselineSummary || ''}
              onChange={(e) => onUpdateProfile({ aiBaselineSummary: e.target.value })}
              placeholder="e.g., I tend to impulse buy late at night when stressed from work, especially aesthetic kitchen gadgets and clothes on sale that don't fit my real routine. Purchases that are genuinely worth it almost always replace something broken or get used weekly..."
              className="w-full px-3.5 py-2.5 rounded-2xl bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300 leading-relaxed"
            />
          </div>
        </div>
      )}

      {/* SECTION 2: EXTERNAL AI AGENT HANDOFF */}
      {section === 'external' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-5 space-y-4 shadow-sm">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300 text-[10px] font-extrabold uppercase tracking-wider mb-1.5">
                Step 1
              </div>
              <h3 className="text-base font-extrabold text-zinc-900 dark:text-white">
                Copy a Baseline Prompt for Your External AI Agent
              </h3>
              <p className="text-xs text-stone-600 dark:text-zinc-400 mt-1 leading-relaxed">
                Already use Claude, ChatGPT, Gemini, or an agent with access to your receipts/order history? Copy one
                of these prompts so it can analyze your past purchases or interview you, then give you a clean JSON
                profile to paste back here.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPromptMode('orders')}
                className={`p-3.5 rounded-2xl border text-left transition ${
                  promptMode === 'orders'
                    ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                    : 'bg-stone-50 dark:bg-zinc-800/70 text-zinc-800 dark:text-zinc-200 border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800'
                }`}
              >
                <div className="text-xs font-extrabold">Analyze Past Orders / Receipts</div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    promptMode === 'orders' ? 'text-stone-300 dark:text-zinc-600' : 'text-stone-600 dark:text-zinc-400'
                  }`}
                >
                  Share Amazon, email receipts, or bank logs with an external AI to spot regret clusters.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPromptMode('interview')}
                className={`p-3.5 rounded-2xl border text-left transition ${
                  promptMode === 'interview'
                    ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                    : 'bg-stone-50 dark:bg-zinc-800/70 text-zinc-800 dark:text-zinc-200 border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800'
                }`}
              >
                <div className="text-xs font-extrabold">Interview Me (6–8 Questions)</div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    promptMode === 'interview'
                      ? 'text-stone-300 dark:text-zinc-600'
                      : 'text-stone-600 dark:text-zinc-400'
                  }`}
                >
                  Have an external AI ask sharp questions about your triggers and past regrets.
                </div>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyPrompt}
                className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold transition flex items-center gap-1.5 shadow-sm"
              >
                <Icon name="copy" className="w-3.5 h-3.5" />
                <span>Copy Prompt</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPromptPreview(!showPromptPreview)}
                className="px-3.5 py-2.5 rounded-xl bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-bold transition"
              >
                {showPromptPreview ? 'Hide Prompt Text' : 'Preview Prompt Text'}
              </button>
            </div>

            {showPromptPreview && (
              <pre className="p-3.5 rounded-2xl bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 text-[11px] font-mono text-stone-700 dark:text-zinc-300 whitespace-pre-wrap max-h-64 overflow-y-auto leading-relaxed">
                {generatedPrompt}
              </pre>
            )}
          </div>

          <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-5 space-y-3.5 shadow-sm">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300 text-[10px] font-extrabold uppercase tracking-wider mb-1.5">
                Step 2
              </div>
              <h3 className="text-base font-extrabold text-zinc-900 dark:text-white">
                Paste the AI’s JSON or Summary Here
              </h3>
              <p className="text-xs text-stone-600 dark:text-zinc-400 mt-0.5">
                Works with either the structured JSON block (even with surrounding text) or a plain-text summary.
              </p>
            </div>

            <textarea
              rows={6}
              value={externalInput}
              onChange={(e) => {
                setExternalInput(e.target.value);
                if (parsedPreview) setParsedPreview(null);
              }}
              placeholder='Paste the external AI response here (e.g., ```json { "personalTriggers": [...], "regretPatterns": [...], ... } ``` or plain notes)...'
              className="w-full px-3.5 py-2.5 rounded-2xl bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 text-xs font-mono text-zinc-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!externalInput.trim()}
                onClick={handleParseExternal}
                className="px-4 py-2.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 hover:opacity-90 disabled:opacity-40 text-white dark:text-zinc-900 text-xs font-bold transition"
              >
                Parse &amp; Preview Import
              </button>
              {externalInput && (
                <button
                  type="button"
                  onClick={() => {
                    setExternalInput('');
                    setParsedPreview(null);
                  }}
                  className="px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-zinc-700 text-xs font-semibold text-stone-600 dark:text-zinc-300"
                >
                  Clear
                </button>
              )}
            </div>

            {parsedPreview && (
              <div className="bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-2xl p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-extrabold text-emerald-950 dark:text-emerald-200">
                    {parsedPreview.mode === 'json'
                      ? 'Structured Profile Detected!'
                      : 'Plain-Text Summary Detected'}
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/70 text-emerald-800 dark:text-emerald-200 text-[10px] font-extrabold uppercase">
                    {parsedPreview.mode === 'json' ? 'JSON' : 'Text'}
                  </span>
                </div>

                {parsedPreview.mode === 'json' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] text-emerald-900 dark:text-emerald-200">
                    <div>
                      <strong>{parsedPreview.profile.personalTriggers.length}</strong> triggers
                    </div>
                    <div>
                      <strong>{parsedPreview.profile.dangerZones.length}</strong> danger zones
                    </div>
                    <div>
                      <strong>{parsedPreview.profile.regretPatterns.length}</strong> regret patterns
                    </div>
                    <div>
                      <strong>{parsedPreview.profile.worthItTraits.length}</strong> worth-it traits
                    </div>
                    <div>
                      <strong>{parsedPreview.profile.personalRules.length}</strong> personal rules
                    </div>
                    <div>
                      <strong>{parsedPreview.pastPurchases.length}</strong> past purchases
                    </div>
                  </div>
                ) : (
                  <p className="text-emerald-900 dark:text-emerald-200">
                    No JSON block found—we’ll save this directly into your editable Coaching Summary.
                  </p>
                )}

                {parsedPreview.profile.aiBaselineSummary && (
                  <div className="p-2.5 rounded-xl bg-white/80 dark:bg-zinc-900/70 border border-emerald-200/80 dark:border-emerald-900 text-stone-700 dark:text-zinc-300 leading-relaxed">
                    <strong className="text-zinc-900 dark:text-white">Summary: </strong>
                    {parsedPreview.profile.aiBaselineSummary}
                  </div>
                )}

                {parsedPreview.pastPurchases.length > 0 && (
                  <label className="flex items-center gap-2 text-[11px] font-semibold text-emerald-950 dark:text-emerald-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeImportedPurchases}
                      onChange={(e) => setIncludeImportedPurchases(e.target.checked)}
                      className="rounded border-emerald-400"
                    />
                    <span>
                      Also seed {parsedPreview.pastPurchases.length} past purchase
                      {parsedPreview.pastPurchases.length === 1 ? '' : 's'} into my baseline (won’t affect monthly
                      budget)
                    </span>
                  </label>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleConfirmExternalImport('merge')}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition"
                  >
                    Merge with My Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => handleConfirmExternalImport('replace')}
                    className="px-3.5 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-bold transition"
                  >
                    Replace Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => setParsedPreview(null)}
                    className="px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 font-bold"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 3: PAST PURCHASES BASELINE LOGGER */}
      {section === 'baseline' && (
        <div className="space-y-4">
          <div className="bg-stone-100/90 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-2xl p-3.5 text-xs text-stone-700 dark:text-zinc-300">
            <strong>Baseline seeds don’t inflate your budget:</strong> Past purchases logged here immediately sharpen
            your Reality Checks and regret patterns, while staying separate from your Monthly Fun Budget and live Skip
            Win Rate.
          </div>

          <form
            onSubmit={handleSubmitBaselinePurchase}
            className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-5 space-y-4 shadow-sm"
          >
            <div>
              <h3 className="text-sm font-extrabold text-zinc-900 dark:text-white">
                Log a Telling Past Purchase (Regret or Win)
              </h3>
              <p className="text-xs text-stone-600 dark:text-zinc-400 mt-0.5">
                Adding 3–5 memorable regrets and 2–3 worth-it buys gives Hold On. an instant baseline.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="bp-name" className="block text-[11px] font-bold text-stone-700 dark:text-zinc-300 mb-1">
                  Item Name
                </label>
                <input
                  id="bp-name"
                  type="text"
                  value={bpName}
                  onChange={(e) => setBpName(e.target.value)}
                  placeholder="e.g., Electric juicer, Leather ankle boots..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 text-xs font-medium text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
                />
              </div>
              <div>
                <label
                  htmlFor="bp-price"
                  className="block text-[11px] font-bold text-stone-700 dark:text-zinc-300 mb-1"
                >
                  Approx. Price ({currency})
                </label>
                <input
                  id="bp-price"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={bpPrice}
                  onChange={(e) => setBpPrice(e.target.value)}
                  placeholder="65"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="bp-cat" className="block text-[11px] font-bold text-stone-700 dark:text-zinc-300 mb-1">
                  Category
                </label>
                <select
                  id="bp-cat"
                  value={bpCategory}
                  onChange={(e) => setBpCategory(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-white"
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
                  htmlFor="bp-trigger"
                  className="block text-[11px] font-bold text-stone-700 dark:text-zinc-300 mb-1"
                >
                  What triggered it?
                </label>
                <select
                  id="bp-trigger"
                  value={bpTrigger}
                  onChange={(e) => setBpTrigger(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-white"
                >
                  {TRIGGERS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.emoji} {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="block text-[11px] font-bold text-stone-700 dark:text-zinc-300 mb-1.5">
                  How did it turn out?
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {REGRET_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setBpRating(opt.id);
                        setBpReasons([]);
                      }}
                      className={`py-2 px-2 rounded-xl text-xs font-bold border transition ${
                        bpRating === opt.id
                          ? opt.id === 'regret'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : opt.id === 'worth_it'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                          : 'bg-stone-50 dark:bg-zinc-800/70 border-stone-200 dark:border-zinc-700 text-stone-700 dark:text-zinc-300'
                      }`}
                    >
                      {opt.emoji} {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="bp-usage"
                  className="block text-[11px] font-bold text-stone-700 dark:text-zinc-300 mb-1.5"
                >
                  How much did you actually use it?
                </label>
                <select
                  id="bp-usage"
                  value={bpUsage}
                  onChange={(e) => setBpUsage(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-white"
                >
                  {CHECK_IN_USAGE_OPTIONS.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <span className="block text-[11px] font-bold text-stone-700 dark:text-zinc-300 mb-1.5">
                Why? (pick any that fit)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {reasonChoices.map((reason) => {
                  const active = bpReasons.includes(reason);
                  return (
                    <button
                      key={reason}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleToggleBpReason(reason)}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition ${
                        active
                          ? bpRating === 'worth_it'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-rose-600 text-white border-rose-600'
                          : 'bg-stone-50 dark:bg-zinc-800/70 border-stone-200 dark:border-zinc-700 text-stone-700 dark:text-zinc-300'
                      }`}
                    >
                      {reason}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="bp-note" className="block text-[11px] font-bold text-stone-700 dark:text-zinc-300 mb-1">
                Short lesson / note (optional)
              </label>
              <input
                id="bp-note"
                type="text"
                value={bpNote}
                onChange={(e) => setBpNote(e.target.value)}
                placeholder="e.g., Looked great on Instagram, too annoying to wash so it stayed in the cupboard."
                className="w-full px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
              />
            </div>

            <button
              type="submit"
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 hover:opacity-90 text-white dark:text-zinc-900 text-xs font-extrabold transition flex items-center justify-center gap-1.5"
            >
              <Icon name="plus" className="w-3.5 h-3.5" />
              <span>Add to Baseline</span>
            </button>
          </form>

          {/* Baseline Purchases List */}
          <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-5 space-y-3 shadow-sm">
            <h3 className="text-sm font-extrabold text-zinc-900 dark:text-white">
              Baseline Past Purchases ({baselinePurchases.length})
            </h3>
            {baselinePurchases.length === 0 ? (
              <p className="text-xs text-stone-500 dark:text-zinc-400">
                No baseline purchases logged yet. Add a few above or import them via the External AI tab.
              </p>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-zinc-800">
                {baselinePurchases.map((entry) => {
                  const ratingOpt = REGRET_OPTIONS.find((r) => r.id === entry.regretRating);
                  const usageLabel = formatUsageLabel(entry.checkInUsage);
                  return (
                    <div key={entry.id} className="py-3 flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-extrabold text-zinc-900 dark:text-white">{entry.name}</span>
                          {entry.price > 0 && (
                            <span className="text-[11px] font-bold text-stone-600 dark:text-zinc-400">
                              {formatMoney(entry.price, currency)}
                            </span>
                          )}
                          {ratingOpt && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                entry.regretRating === 'regret'
                                  ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200'
                                  : entry.regretRating === 'worth_it'
                                    ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200'
                                    : 'bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300'
                              }`}
                            >
                              {ratingOpt.emoji} {ratingOpt.label}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-stone-500 dark:text-zinc-400">
                          {entry.category}
                          {usageLabel ? ` • Used: ${usageLabel}` : ''}
                        </div>
                        {Array.isArray(entry.checkInReasons) && entry.checkInReasons.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {entry.checkInReasons.map((r) => (
                              <span
                                key={r}
                                className="px-2 py-0.5 rounded-lg bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300 text-[10px] font-semibold"
                              >
                                {r}
                              </span>
                            ))}
                          </div>
                        )}
                        {entry.checkInNote && (
                          <p className="text-xs text-stone-700 dark:text-zinc-300 italic">“{entry.checkInNote}”</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteHistoryItem(entry)}
                        aria-label={`Delete baseline entry ${entry.name}`}
                        className="p-1.5 text-stone-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg transition shrink-0"
                      >
                        <Icon name="trash" className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
