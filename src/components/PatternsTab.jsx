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

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned) return;
    onAddCustom(cleaned);
    setDraft('');
  };

  return (
    <div className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-3.5">
      <div>
        <h3 className="text-[16px] font-bold text-ink">{title}</h3>
        {subtitle && <p className="text-[14px] text-soft mt-0.5">{subtitle}</p>}
      </div>

      {presets.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {presets.map((preset) => {
            const isSelected = selectedLower.has(preset.toLowerCase());
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onToggle(preset)}
                className={`min-h-[44px] px-3.5 py-2 rounded-full text-[14px] font-semibold border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                  isSelected
                    ? 'bg-moss text-moss-ink border-moss'
                    : 'bg-surface text-ink border-line-strong hover:border-moss'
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
        <div className="flex flex-wrap gap-2 pt-1">
          {customItems.map((item) => (
            <span
              key={item}
              className="inline-flex items-center gap-1 pl-3.5 pr-0.5 min-h-[44px] rounded-full text-[14px] font-bold bg-moss text-moss-ink"
            >
              <span>{item}</span>
              <button
                type="button"
                onClick={() => onRemove(item)}
                aria-label={`Remove ${item}`}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full hover:bg-ground/20 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apricot"
              >
                <Icon name="x" className="w-4 h-4" />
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
          className="flex-1 min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          className="min-h-[46px] px-4 py-2.5 rounded-[16px] bg-surface border border-line-strong hover:border-moss disabled:opacity-40 text-ink text-[14px] font-bold transition inline-flex items-center gap-1.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
        >
          <Icon name="plus" className="w-4 h-4" />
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
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="font-display text-[30px] sm:text-[34px] text-ink">Patterns</h2>
          <span
            style={
              profilePopulated
                ? { backgroundColor: 'color-mix(in srgb, var(--leaf) 18%, var(--surface))' }
                : undefined
            }
            className={`px-3 py-1 rounded-full text-[13px] font-bold border ${
              profilePopulated
                ? 'border-leaf text-moss'
                : 'bg-surface border-line text-soft'
            }`}
          >
            {profilePopulated ? 'Active in checks' : 'Add a few to sharpen your checks'}
          </span>
        </div>
        <p className="text-[15px] text-soft">
          Tell Hold On. what triggers your impulse buys and why you tend to regret them — every future Check uses this.
        </p>
      </div>

      {/* Sub-navigation Segmented Control */}
      <div
        role="tablist"
        aria-label="Patterns sections"
        className="grid grid-cols-3 gap-1.5 bg-surface p-1.5 rounded-[16px] border border-line-strong"
      >
        {[
          { id: 'profile', label: 'Triggers & Rules' },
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
            className={`min-h-[44px] py-2 px-2 rounded-[12px] text-[14px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
              section === tab.id
                ? 'bg-moss text-moss-ink'
                : 'text-soft hover:text-ink'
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
            <div className="bg-surface border border-line rounded-[20px] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-[14px] space-y-0.5 min-w-0">
                <div className="font-bold text-ink">Want a fast head start?</div>
                <p className="text-soft">
                  Tap a few chips below, log 2–3 past regrets, or hand off your order history to an external AI and paste the summary in.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSection('external')}
                className="min-h-[44px] px-4 py-2 rounded-[16px] bg-moss text-moss-ink text-[14px] font-bold hover:opacity-95 transition shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apricot"
              >
                Use External AI prompt
              </button>
            </div>
          )}

          <TagPickerCard
            title="What triggers my impulse buys"
            subtitle="Pick the moods, habits, or moments when you’re most likely to start browsing."
            presets={PERSONAL_TRIGGER_PRESETS}
            selected={profile.personalTriggers}
            placeholder="e.g., Sunday evening dread, seeing a friend's haul..."
            onToggle={(item) => onToggleProfileListItem('personalTriggers', item)}
            onAddCustom={(item) => onAddProfileListItem('personalTriggers', item)}
            onRemove={(item) => onRemoveProfileListItem('personalTriggers', item)}
          />

          <TagPickerCard
            title="My danger zones (apps, stores & times)"
            subtitle="Where or when your guard is lowest — Checks will watch for these."
            presets={DANGER_ZONE_PRESETS}
            selected={profile.dangerZones}
            placeholder="e.g., Etsy on my phone, Sephora sales, Target..."
            onToggle={(item) => onToggleProfileListItem('dangerZones', item)}
            onAddCustom={(item) => onAddProfileListItem('dangerZones', item)}
            onRemove={(item) => onRemoveProfileListItem('dangerZones', item)}
          />

          <TagPickerCard
            title="Why I tend to regret purchases"
            subtitle="Be honest — these are the exact traps Hold On. will test your excuses against."
            presets={REGRET_PATTERN_PRESETS}
            selected={profile.regretPatterns}
            placeholder="e.g., Bought a niche gadget I used twice..."
            onToggle={(item) => onToggleProfileListItem('regretPatterns', item)}
            onAddCustom={(item) => onAddProfileListItem('regretPatterns', item)}
            onRemove={(item) => onRemoveProfileListItem('regretPatterns', item)}
          />

          <TagPickerCard
            title="What actually makes a purchase worth it"
            subtitle="So the app knows the difference between genuine value and impulse bait for you."
            presets={WORTH_IT_TRAIT_PRESETS}
            selected={profile.worthItTraits}
            placeholder="e.g., Fits my actual routine today..."
            onToggle={(item) => onToggleProfileListItem('worthItTraits', item)}
            onAddCustom={(item) => onAddProfileListItem('worthItTraits', item)}
            onRemove={(item) => onRemoveProfileListItem('worthItTraits', item)}
          />

          {/* Personal Rules / Guardrails */}
          <div className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-3.5">
            <div className="flex items-start gap-2.5">
              <Icon name="shield" className="w-5 h-5 text-moss shrink-0 mt-0.5" />
              <div>
                <h3 className="text-[16px] font-bold text-ink">My personal guardrails</h3>
                <p className="text-[14px] text-soft">
                  Short rules you want your future self (and the coach) to enforce.
                </p>
              </div>
            </div>

            {profile.personalRules.length > 0 && (
              <ul className="space-y-2">
                {profile.personalRules.map((rule) => (
                  <li
                    key={rule}
                    className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-[16px] bg-ground/45 border border-line text-[15px] font-semibold text-ink"
                  >
                    <span>“{rule}”</span>
                    <button
                      type="button"
                      onClick={() => onRemoveProfileListItem('personalRules', rule)}
                      aria-label={`Remove rule: ${rule}`}
                      className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-soft hover:text-clay rounded-xl transition shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay"
                    >
                      <Icon name="x" className="w-4 h-4" />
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
                placeholder="e.g., No clothes shopping after 9pm; Wait 7 days on hobby gear..."
                className="flex-1 min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
              />
              <button
                type="submit"
                disabled={!ruleDraft.trim()}
                className="min-h-[46px] px-4 py-2.5 rounded-[16px] bg-moss text-moss-ink hover:opacity-95 disabled:opacity-40 text-[14px] font-bold transition shrink-0"
              >
                Add rule
              </button>
            </form>
          </div>

          {/* Learned Takeaways from 30-Day Check-Ins */}
          <div className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-3.5">
            <div className="flex items-start gap-2.5">
              <Icon name="lightbulb" className="w-5 h-5 text-moss shrink-0 mt-0.5" />
              <div>
                <h3 className="text-[16px] font-bold text-ink">Lessons from 30-day check-ins</h3>
                <p className="text-[14px] text-soft">
                  Distilled from your purchase debriefs (or added directly here) and fed into future Checks.
                </p>
              </div>
            </div>

            {profile.learnedTakeaways.length > 0 ? (
              <ul className="space-y-2">
                {profile.learnedTakeaways.map((tk) => (
                  <li
                    key={tk.id}
                    className="flex items-start justify-between gap-2 px-4 py-3 rounded-[16px] bg-ground/45 border border-line text-[15px] text-ink"
                  >
                    <div className="space-y-0.5">
                      <div className="font-semibold leading-snug">{tk.text}</div>
                      {tk.sourceItemName && (
                        <div className="text-[13px] text-soft">
                          From 30-day debrief: {tk.sourceItemName}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveTakeaway(tk.id)}
                      aria-label="Remove takeaway"
                      className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-soft hover:text-clay rounded-xl transition shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay"
                    >
                      <Icon name="x" className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-soft">
                No 30-day lessons yet. Complete a 30-day purchase debrief or jot down a takeaway below.
              </p>
            )}

            <form onSubmit={handleAddManualTakeaway} className="flex gap-2">
              <input
                type="text"
                value={takeawayDraft}
                onChange={(e) => setTakeawayDraft(e.target.value)}
                placeholder="Add a personal lesson (e.g., Single-use kitchen gadgets collect dust)..."
                className="flex-1 min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
              />
              <button
                type="submit"
                disabled={!takeawayDraft.trim()}
                className="min-h-[46px] px-4 py-2.5 rounded-[16px] bg-surface border border-line-strong hover:border-moss disabled:opacity-40 text-ink text-[14px] font-bold transition shrink-0"
              >
                Save lesson
              </button>
            </form>
          </div>

          {/* Editable AI Coaching Baseline Summary */}
          <div className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div>
                <h3 className="text-[16px] font-bold text-ink">Coaching summary (AI context)</h3>
                <p className="text-[14px] text-soft mt-0.5">
                  A short summary injected into every AI Check — edit freely, paste from an external AI, or auto-synthesise from your patterns above.
                </p>
              </div>
              {hasAnyApiKey ? (
                <button
                  type="button"
                  disabled={isSynthesizingSummary}
                  onClick={onSynthesizeSummary}
                  className="min-h-[44px] px-4 py-2 rounded-[16px] bg-moss text-moss-ink hover:opacity-95 disabled:opacity-50 text-[14px] font-bold transition inline-flex items-center gap-1.5 shrink-0"
                >
                  <Icon name="sparkles" className="w-4 h-4" />
                  <span>{isSynthesizingSummary ? 'Synthesising…' : `Synthesise with ${activeProviderName}`}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="min-h-[44px] px-4 py-2 rounded-[16px] bg-surface border border-line-strong hover:border-moss text-ink text-[14px] font-bold transition shrink-0"
                >
                  Add AI key to synthesise
                </button>
              )}
            </div>

            <textarea
              rows={4}
              value={profile.aiBaselineSummary || ''}
              onChange={(e) => onUpdateProfile({ aiBaselineSummary: e.target.value })}
              placeholder="e.g., I tend to impulse buy late at night when stressed from work, especially aesthetic kitchen gadgets and clothes on sale that don't fit my real routine..."
              className="w-full px-4 py-3 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss leading-relaxed"
            />
          </div>
        </div>
      )}

      {/* SECTION 2: EXTERNAL AI AGENT HANDOFF */}
      {section === 'external' && (
        <div className="space-y-4">
          <div className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-4">
            <div className="space-y-1">
              <span className="inline-flex px-2.5 py-0.5 rounded-full bg-ground border border-line text-soft text-[13px] font-bold">
                Step 1
              </span>
              <h3 className="text-[17px] font-bold text-ink">
                Copy a baseline prompt for your external AI
              </h3>
              <p className="text-[14px] text-soft leading-relaxed">
                Already use Claude, ChatGPT, Gemini, or an agent with access to your receipts? Copy one of these prompts so it can analyse your past purchases or interview you, then give you a clean JSON summary to paste back here.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                aria-pressed={promptMode === 'orders'}
                onClick={() => setPromptMode('orders')}
                className={`p-4 rounded-[16px] border-[1.5px] text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                  promptMode === 'orders'
                    ? 'bg-moss text-moss-ink border-moss'
                    : 'bg-surface text-ink border-line-strong hover:border-moss'
                }`}
              >
                <div className="text-[15px] font-bold">Analyse past orders / receipts</div>
                <div className={`text-[14px] mt-1 ${promptMode === 'orders' ? 'opacity-90' : 'text-soft'}`}>
                  Share Amazon, email receipts, or bank logs with an external AI to spot regret clusters.
                </div>
              </button>

              <button
                type="button"
                aria-pressed={promptMode === 'interview'}
                onClick={() => setPromptMode('interview')}
                className={`p-4 rounded-[16px] border-[1.5px] text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                  promptMode === 'interview'
                    ? 'bg-moss text-moss-ink border-moss'
                    : 'bg-surface text-ink border-line-strong hover:border-moss'
                }`}
              >
                <div className="text-[15px] font-bold">Interview me (6–8 questions)</div>
                <div className={`text-[14px] mt-1 ${promptMode === 'interview' ? 'opacity-90' : 'text-soft'}`}>
                  Have an external AI ask sharp questions about your triggers and past regrets.
                </div>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleCopyPrompt}
                className="min-h-[48px] px-5 py-2.5 rounded-[16px] bg-moss text-moss-ink hover:opacity-95 text-[15px] font-extrabold transition inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apricot"
              >
                <Icon name="copy" className="w-4 h-4" />
                <span>Copy prompt</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPromptPreview(!showPromptPreview)}
                className="min-h-[48px] px-4 py-2.5 rounded-[16px] bg-surface border border-line-strong hover:border-moss text-ink text-[14px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
              >
                {showPromptPreview ? 'Hide prompt text' : 'Preview prompt text'}
              </button>
            </div>

            {showPromptPreview && (
              <pre className="p-3.5 rounded-[16px] bg-ground/60 border border-line text-[13px] font-mono text-ink whitespace-pre-wrap max-h-64 overflow-y-auto leading-relaxed">
                {generatedPrompt}
              </pre>
            )}
          </div>

          <div className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-3.5">
            <div className="space-y-1">
              <span className="inline-flex px-2.5 py-0.5 rounded-full bg-ground border border-line text-soft text-[13px] font-bold">
                Step 2
              </span>
              <h3 className="text-[17px] font-bold text-ink">Paste the AI’s JSON or summary here</h3>
              <p className="text-[14px] text-soft">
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
              className="w-full px-4 py-3 rounded-[16px] bg-ground/40 border border-line-strong text-[14px] font-mono text-ink placeholder:text-soft/60 focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!externalInput.trim()}
                onClick={handleParseExternal}
                className="min-h-[48px] px-5 py-2.5 rounded-[16px] bg-moss text-moss-ink hover:opacity-95 disabled:opacity-40 text-[15px] font-bold transition"
              >
                Parse &amp; preview import
              </button>
              {externalInput && (
                <button
                  type="button"
                  onClick={() => {
                    setExternalInput('');
                    setParsedPreview(null);
                  }}
                  className="min-h-[48px] px-4 py-2.5 rounded-[16px] border border-line-strong text-[14px] font-semibold text-soft hover:text-ink transition"
                >
                  Clear
                </button>
              )}
            </div>

            {parsedPreview && (
              <div className="bg-ground/55 border border-leaf rounded-[16px] p-4 space-y-3 text-[14px]">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-ink">
                    {parsedPreview.mode === 'json'
                      ? 'Structured Patterns detected'
                      : 'Plain-text summary detected'}
                  </div>
                  <span
                    style={{ backgroundColor: 'color-mix(in srgb, var(--leaf) 20%, var(--surface))' }}
                    className="px-2.5 py-0.5 rounded-full border border-leaf text-moss text-[13px] font-bold"
                  >
                    {parsedPreview.mode === 'json' ? 'JSON' : 'Text'}
                  </span>
                </div>

                {parsedPreview.mode === 'json' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[14px] text-ink">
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
                  <p className="text-soft">
                    No JSON block found — we’ll save this directly into your editable Coaching Summary.
                  </p>
                )}

                {parsedPreview.profile.aiBaselineSummary && (
                  <div className="p-3 rounded-[14px] bg-surface border border-line text-soft leading-relaxed">
                    <strong className="text-ink">Summary: </strong>
                    {parsedPreview.profile.aiBaselineSummary}
                  </div>
                )}

                {parsedPreview.pastPurchases.length > 0 && (
                  <label className="flex items-center gap-2.5 text-[14px] font-semibold text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeImportedPurchases}
                      onChange={(e) => setIncludeImportedPurchases(e.target.checked)}
                      className="w-5 h-5 rounded accent-moss"
                    />
                    <span>
                      Also seed {parsedPreview.pastPurchases.length} past purchase
                      {parsedPreview.pastPurchases.length === 1 ? '' : 's'} into my baseline (won’t affect monthly budget)
                    </span>
                  </label>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleConfirmExternalImport('merge')}
                    className="min-h-[44px] px-4 py-2 rounded-[14px] bg-moss text-moss-ink font-bold hover:opacity-95 transition"
                  >
                    Merge with Patterns
                  </button>
                  <button
                    type="button"
                    onClick={() => handleConfirmExternalImport('replace')}
                    className="min-h-[44px] px-4 py-2 rounded-[14px] bg-surface border border-line-strong hover:border-moss text-ink font-bold transition"
                  >
                    Replace Patterns
                  </button>
                  <button
                    type="button"
                    onClick={() => setParsedPreview(null)}
                    className="min-h-[44px] px-4 py-2 rounded-[14px] border border-line-strong text-soft hover:text-ink font-semibold transition"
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
          <div className="bg-surface border border-line rounded-[20px] p-4 text-[14px] text-soft">
            <strong className="text-ink">Baseline seeds don’t inflate your budget: </strong>
            Past purchases logged here sharpen your Checks and regret patterns, while staying separate from your monthly fun budget and live win rate.
          </div>

          <form
            onSubmit={handleSubmitBaselinePurchase}
            className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-4"
          >
            <div>
              <h3 className="text-[16px] font-bold text-ink">Log a telling past purchase (regret or win)</h3>
              <p className="text-[14px] text-soft mt-0.5">
                Adding 3–5 memorable regrets and 2–3 worth-it buys gives Hold On. an instant baseline.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="bp-name" className="block text-[14px] font-bold text-soft mb-1">
                  Item name
                </label>
                <input
                  id="bp-name"
                  type="text"
                  value={bpName}
                  onChange={(e) => setBpName(e.target.value)}
                  placeholder="e.g., Electric juicer, Leather ankle boots..."
                  className="w-full min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] text-ink focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
                />
              </div>
              <div>
                <label htmlFor="bp-price" className="block text-[14px] font-bold text-soft mb-1">
                  Approx. price ({currency})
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
                  className="w-full min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] font-bold text-ink focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="bp-cat" className="block text-[14px] font-bold text-soft mb-1">
                  Category
                </label>
                <select
                  id="bp-cat"
                  value={bpCategory}
                  onChange={(e) => setBpCategory(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-moss"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="bp-trigger" className="block text-[14px] font-bold text-soft mb-1">
                  What triggered it?
                </label>
                <select
                  id="bp-trigger"
                  value={bpTrigger}
                  onChange={(e) => setBpTrigger(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-moss"
                >
                  {TRIGGERS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="block text-[14px] font-bold text-soft mb-1.5">How did it turn out?</span>
                <div className="grid grid-cols-3 gap-2">
                  {REGRET_OPTIONS.map((opt) => {
                    const active = bpRating === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setBpRating(opt.id);
                          setBpReasons([]);
                        }}
                        className={`min-h-[44px] py-2 px-2 rounded-[14px] text-[14px] font-bold border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                          active
                            ? opt.id === 'regret'
                              ? 'bg-surface border-2 border-clay text-clay'
                              : opt.id === 'worth_it'
                                ? 'bg-moss text-moss-ink border-moss'
                                : 'bg-ground border-ink text-ink'
                            : 'bg-surface border-line-strong text-soft hover:text-ink hover:border-moss'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="bp-usage" className="block text-[14px] font-bold text-soft mb-1.5">
                  How much did you actually use it?
                </label>
                <select
                  id="bp-usage"
                  value={bpUsage}
                  onChange={(e) => setBpUsage(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-moss"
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
              <span className="block text-[14px] font-bold text-soft mb-1.5">Why? (pick any that fit)</span>
              <div className="flex flex-wrap gap-2">
                {reasonChoices.map((reason) => {
                  const active = bpReasons.includes(reason);
                  return (
                    <button
                      key={reason}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleToggleBpReason(reason)}
                      className={`min-h-[44px] px-3.5 py-2 rounded-full text-[14px] font-semibold border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                        active
                          ? 'bg-moss text-moss-ink border-moss'
                          : 'bg-surface border-line-strong text-ink hover:border-moss'
                      }`}
                    >
                      {reason}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="bp-note" className="block text-[14px] font-bold text-soft mb-1">
                Short lesson / note (optional)
              </label>
              <input
                id="bp-note"
                type="text"
                value={bpNote}
                onChange={(e) => setBpNote(e.target.value)}
                placeholder="e.g., Looked great online, too annoying to wash so it stayed in the cupboard."
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] text-ink focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
              />
            </div>

            <button
              type="submit"
              className="w-full sm:w-auto min-h-[48px] px-6 py-2.5 rounded-[16px] bg-moss text-moss-ink hover:opacity-95 text-[15px] font-extrabold transition inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apricot"
            >
              <Icon name="plus" className="w-4 h-4" />
              <span>Add to baseline</span>
            </button>
          </form>

          {/* Baseline Purchases List */}
          <div className="bg-surface rounded-[20px] border border-line p-4 sm:p-5 space-y-3">
            <h3 className="text-[16px] font-bold text-ink">
              Baseline past purchases ({baselinePurchases.length})
            </h3>
            {baselinePurchases.length === 0 ? (
              <p className="text-[14px] text-soft">
                No baseline purchases logged yet. Add a few above or import them via the External AI tab.
              </p>
            ) : (
              <div className="divide-y divide-line">
                {baselinePurchases.map((entry) => {
                  const ratingOpt = REGRET_OPTIONS.find((r) => r.id === entry.regretRating);
                  const usageLabel = formatUsageLabel(entry.checkInUsage);
                  return (
                    <div key={entry.id} className="py-3.5 flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[15px] font-bold text-ink">{entry.name}</span>
                          {entry.price > 0 && (
                            <span className="text-[14px] font-bold text-soft">
                              {formatMoney(entry.price, currency)}
                            </span>
                          )}
                          {ratingOpt && (
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[13px] font-bold border ${
                                entry.regretRating === 'regret'
                                  ? 'bg-surface border-clay text-clay'
                                  : entry.regretRating === 'worth_it'
                                    ? 'bg-moss text-moss-ink border-moss'
                                    : 'bg-ground/60 border-line text-ink'
                              }`}
                            >
                              {ratingOpt.label}
                            </span>
                          )}
                        </div>
                        <div className="text-[14px] text-soft">
                          {entry.category}
                          {usageLabel ? ` · Used: ${usageLabel}` : ''}
                        </div>
                        {Array.isArray(entry.checkInReasons) && entry.checkInReasons.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {entry.checkInReasons.map((r) => (
                              <span
                                key={r}
                                className="px-2.5 py-0.5 rounded-full bg-ground/50 border border-line text-soft text-[13px] font-semibold"
                              >
                                {r}
                              </span>
                            ))}
                          </div>
                        )}
                        {entry.checkInNote && (
                          <p className="text-[14px] text-soft italic">“{entry.checkInNote}”</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteHistoryItem(entry)}
                        aria-label={`Delete baseline entry ${entry.name}`}
                        className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-soft hover:text-clay rounded-xl transition shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay"
                      >
                        <Icon name="trash" className="w-4 h-4" />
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
