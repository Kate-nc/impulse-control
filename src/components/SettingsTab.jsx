import { useEffect, useMemo, useRef, useState } from 'react';
import { AI_PROVIDERS, AI_PROVIDER_IDS } from '../data/catalog.js';
import {
  detectProviderModels,
  getProviderModel,
  testProviderConnection
} from '../api/aiClient.js';
import { Icon } from './Icon.jsx';

export function SettingsTab({
  state,
  primaryProviderId,
  configuredProviders,
  onSaveProviderKey,
  onUpdateProviderModel,
  onUpdateSettings,
  onExportBackup,
  onApplyImport,
  onResetAllData,
  showToast
}) {
  const [selectedProvider, setSelectedProvider] = useState(
    () => primaryProviderId || state.settings.aiProvider || 'anthropic'
  );
  const [apiKeyDraft, setApiKeyDraft] = useState(() => state.apiKeys?.[selectedProvider] || '');
  const [showApiKey, setShowApiKey] = useState(false);
  const [detectedByProvider, setDetectedByProvider] = useState({});
  const [isDetectingModels, setIsDetectingModels] = useState(false);
  const [isTestingApi, setIsTestingApi] = useState(false);
  const [apiTestResult, setApiTestResult] = useState(null);
  const [customModelInput, setCustomModelInput] = useState('');
  const [isCustomModelMode, setIsCustomModelMode] = useState(false);
  const [hourlyWageDraft, setHourlyWageDraft] = useState(String(state.settings.hourlyWage || 20));
  const [goalTargetDraft, setGoalTargetDraft] = useState(
    state.settings.goalTarget ? String(state.settings.goalTarget) : ''
  );
  const [monthlyBudgetDraft, setMonthlyBudgetDraft] = useState(
    state.settings.monthlyBudget ? String(state.settings.monthlyBudget) : ''
  );
  const [pendingImport, setPendingImport] = useState(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [showAiSettings, setShowAiSettings] = useState(() => configuredProviders.length > 0);
  const fileInputRef = useRef(null);

  const providerMeta = AI_PROVIDERS[selectedProvider] || AI_PROVIDERS.anthropic;
  const savedKeyForProvider = (state.apiKeys?.[selectedProvider] || '').trim();
  const activeModelForProvider = getProviderModel(state.settings, selectedProvider);
  const detectedModels = detectedByProvider[selectedProvider] || [];

  useEffect(() => {
    setApiKeyDraft(savedKeyForProvider);
  }, [selectedProvider, savedKeyForProvider]);

  useEffect(() => {
    setShowApiKey(false);
    setIsCustomModelMode(false);
    setApiTestResult(null);
  }, [selectedProvider]);

  useEffect(() => {
    setHourlyWageDraft(String(state.settings.hourlyWage || 20));
  }, [state.settings.hourlyWage]);

  useEffect(() => {
    setGoalTargetDraft(state.settings.goalTarget ? String(state.settings.goalTarget) : '');
  }, [state.settings.goalTarget]);

  useEffect(() => {
    setMonthlyBudgetDraft(state.settings.monthlyBudget ? String(state.settings.monthlyBudget) : '');
  }, [state.settings.monthlyBudget]);

  const modelOptions = useMemo(() => {
    const list = [];
    const seen = new Set();
    const add = (id, label) => {
      if (!id || seen.has(id)) return;
      seen.add(id);
      list.push({ id, label });
    };
    detectedModels.forEach((m) => add(m.id, m.label));
    providerMeta.presetModels.forEach((m) => add(m.id, m.label));
    if (activeModelForProvider && !seen.has(activeModelForProvider)) {
      add(activeModelForProvider, `${activeModelForProvider} (Custom)`);
    }
    return list;
  }, [detectedModels, providerMeta, activeModelForProvider]);

  const handleTestApiConnection = async () => {
    const keyToTest = (apiKeyDraft || savedKeyForProvider || '').trim();
    if (!keyToTest) {
      showToast(`Paste a ${providerMeta.name} API key first.`, 'rose');
      return;
    }
    if (keyToTest !== savedKeyForProvider) {
      onSaveProviderKey(selectedProvider, keyToTest, false);
    }
    setIsTestingApi(true);
    setApiTestResult(null);
    const startedAt = Date.now();
    try {
      const { modelUsed } = await testProviderConnection({
        providerId: selectedProvider,
        apiKey: keyToTest,
        model: activeModelForProvider
      });
      const elapsedMs = Date.now() - startedAt;
      setApiTestResult({
        ok: true,
        model: modelUsed,
        message: `Connected to ${providerMeta.shortName} (${modelUsed}) in ${elapsedMs}ms.`
      });
      showToast(`Connected to ${modelUsed}!`, 'emerald');
    } catch (err) {
      setApiTestResult({
        ok: false,
        status: err.status || null,
        apiStatus: err.apiStatus || '',
        model: err.model || activeModelForProvider,
        message: err.message || 'Connection failed',
        hint: err.hint || ''
      });
      showToast(`Test failed${err.status ? ` (HTTP ${err.status})` : ''}.`, 'rose');
    } finally {
      setIsTestingApi(false);
    }
  };

  const handleDetectModels = async () => {
    const keyToUse = (apiKeyDraft || savedKeyForProvider || '').trim();
    if (!keyToUse) {
      showToast(`Paste a ${providerMeta.name} API key first.`, 'rose');
      return;
    }
    if (keyToUse !== savedKeyForProvider) {
      onSaveProviderKey(selectedProvider, keyToUse, false);
    }
    setIsDetectingModels(true);
    setApiTestResult(null);
    try {
      const models = await detectProviderModels({
        providerId: selectedProvider,
        apiKey: keyToUse
      });
      setDetectedByProvider((prev) => ({ ...prev, [selectedProvider]: models }));
      if (models.length === 0) {
        setApiTestResult({
          ok: false,
          model: 'models.list',
          message: `No compatible ${providerMeta.shortName} models were returned for this key.`,
          hint: `Check your account permissions and billing status in ${providerMeta.name}.`
        });
      } else {
        const hasCurrent = models.some((m) => m.id === activeModelForProvider);
        setApiTestResult({
          ok: true,
          model: activeModelForProvider,
          message: `Found ${models.length} available ${providerMeta.shortName} model${models.length === 1 ? '' : 's'} for your key.${
            hasCurrent ? '' : ` Note: "${activeModelForProvider}" was not in the returned list—pick one from the dropdown above.`
          }`
        });
        showToast(`Loaded ${models.length} available models!`, 'emerald');
      }
    } catch (err) {
      setApiTestResult({
        ok: false,
        status: err.status || null,
        apiStatus: err.apiStatus || '',
        model: 'models.list',
        message: err.message || 'Could not list models',
        hint: err.hint || ''
      });
      showToast(`Could not load models${err.status ? ` (HTTP ${err.status})` : ''}.`, 'rose');
    } finally {
      setIsDetectingModels(false);
    }
  };

  const handleImportFileSelected = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(ev.target.result);
        if (!parsed || typeof parsed !== 'object') {
          throw new Error('Not a JSON object');
        }
        const hasKnownField =
          Array.isArray(parsed.inventory) ||
          Array.isArray(parsed.coolingList) ||
          Array.isArray(parsed.history) ||
          (parsed.profile && typeof parsed.profile === 'object') ||
          (parsed.settings && typeof parsed.settings === 'object');
        if (!hasKnownField) {
          throw new Error('Missing Hold On. backup fields');
        }
        setPendingImport({
          fileName: file.name,
          data: parsed,
          counts: {
            inventory: Array.isArray(parsed.inventory) ? parsed.inventory.length : 0,
            coolingList: Array.isArray(parsed.coolingList) ? parsed.coolingList.length : 0,
            history: Array.isArray(parsed.history) ? parsed.history.length : 0,
            hasProfile: Boolean(parsed.profile && typeof parsed.profile === 'object')
          }
        });
      } catch {
        showToast('Invalid backup file format.', 'rose');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const commitHourlyWage = () => {
    const parsed = parseFloat(hourlyWageDraft);
    const valid = Number.isFinite(parsed) && parsed >= 1 ? parsed : 20;
    setHourlyWageDraft(String(valid));
    onUpdateSettings({ hourlyWage: valid, hourlyWageConfirmed: true });
  };

  const commitGoalTarget = () => {
    const parsed = parseFloat(goalTargetDraft);
    const valid = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    setGoalTargetDraft(valid > 0 ? String(valid) : '');
    onUpdateSettings({ goalTarget: valid });
  };

  const commitMonthlyBudget = () => {
    const parsed = parseFloat(monthlyBudgetDraft);
    const valid = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    setMonthlyBudgetDraft(valid > 0 ? String(valid) : '');
    onUpdateSettings({ monthlyBudget: valid });
  };

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="font-display text-[30px] sm:text-[34px] text-ink">Settings</h2>
        <p className="text-[15px] text-soft">
          Adjust how Hold On. calculates your time, sounds, looks, and backs up your data.
        </p>
      </div>

      {/* 1. Preferences */}
      <div className="bg-surface rounded-[20px] border border-line p-5 sm:p-6 space-y-5">
        <h3 className="font-display text-[22px] text-ink">Preferences</h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <span className="block text-[14px] font-bold text-soft mb-1.5">Currency</span>
            <div className="grid grid-cols-3 gap-2">
              {['£', '$', '€'].map((sym) => (
                <button
                  key={sym}
                  type="button"
                  aria-pressed={state.settings.currency === sym}
                  onClick={() => onUpdateSettings({ currency: sym })}
                  className={`min-h-[46px] py-2 rounded-[16px] text-[16px] font-extrabold border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                    state.settings.currency === sym
                      ? 'bg-moss text-moss-ink border-moss'
                      : 'bg-ground/40 text-ink border-line-strong hover:border-moss'
                  }`}
                >
                  {sym}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="settings-hourly-wage"
              className="block text-[14px] font-bold text-soft mb-1.5"
            >
              Hourly wage (after tax)
            </label>
            <input
              id="settings-hourly-wage"
              type="number"
              inputMode="decimal"
              min="1"
              step="any"
              value={hourlyWageDraft}
              onChange={(e) => {
                setHourlyWageDraft(e.target.value);
                const parsed = parseFloat(e.target.value);
                if (Number.isFinite(parsed) && parsed >= 1) {
                  onUpdateSettings({ hourlyWage: parsed, hourlyWageConfirmed: true });
                }
              }}
              onBlur={commitHourlyWage}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-[16px] bg-ground/40 border border-line-strong text-[16px] font-bold text-ink focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
            />
          </div>
        </div>

        {/* Savings Goal */}
        <div className="pt-4 border-t border-line space-y-3">
          <div className="flex items-start gap-2.5">
            <Icon name="target" className="w-5 h-5 text-moss shrink-0 mt-0.5" />
            <div>
              <div className="text-[15px] font-bold text-ink">Savings goal (optional)</div>
              <p className="text-[14px] text-soft">
                Shows what percentage of your goal an impulse purchase would take.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="settings-goal-name"
                className="block text-[14px] font-bold text-soft mb-1"
              >
                Goal name
              </label>
              <input
                id="settings-goal-name"
                type="text"
                value={state.settings.goalName || ''}
                onChange={(e) => onUpdateSettings({ goalName: e.target.value })}
                placeholder="e.g., Japan Trip, Emergency Fund..."
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] text-ink focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
              />
            </div>
            <div>
              <label
                htmlFor="settings-goal-target"
                className="block text-[14px] font-bold text-soft mb-1"
              >
                Target ({state.settings.currency})
              </label>
              <input
                id="settings-goal-target"
                type="number"
                inputMode="decimal"
                min="0"
                value={goalTargetDraft}
                onChange={(e) => {
                  setGoalTargetDraft(e.target.value);
                  const parsed = parseFloat(e.target.value);
                  onUpdateSettings({ goalTarget: Number.isFinite(parsed) && parsed > 0 ? parsed : 0 });
                }}
                onBlur={commitGoalTarget}
                placeholder="1500"
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] font-bold text-ink focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
              />
            </div>
          </div>
        </div>

        {/* Monthly Fun Money Budget */}
        <div className="pt-4 border-t border-line space-y-2.5">
          <div className="flex items-start gap-2.5">
            <Icon name="piggy" className="w-5 h-5 text-moss shrink-0 mt-0.5" />
            <div>
              <label
                htmlFor="settings-monthly-budget"
                className="block text-[15px] font-bold text-ink"
              >
                Monthly fun-money budget (optional)
              </label>
              <p className="text-[14px] text-soft">
                Set a guilt-free monthly spending cap for treats so you know what’s left before buying.
              </p>
            </div>
          </div>
          <div className="max-w-xs">
            <input
              id="settings-monthly-budget"
              type="number"
              inputMode="decimal"
              min="0"
              value={monthlyBudgetDraft}
              onChange={(e) => {
                setMonthlyBudgetDraft(e.target.value);
                const parsed = parseFloat(e.target.value);
                onUpdateSettings({ monthlyBudget: Number.isFinite(parsed) && parsed > 0 ? parsed : 0 });
              }}
              onBlur={commitMonthlyBudget}
              placeholder={`e.g. 100 (${state.settings.currency}/month)`}
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-ground/40 border border-line-strong text-[15px] font-bold text-ink focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
            />
          </div>
        </div>

        {/* Tone & Appearance */}
        <div className="pt-4 border-t border-line space-y-4">
          <div>
            <span className="block text-[14px] font-bold text-soft mb-1.5">Coach tone</span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                { id: 'gentle', label: 'Gentle Nudge', desc: 'Calm & supportive' },
                { id: 'playful', label: 'Playfully Blunt', desc: 'Witty best-friend roast' },
                { id: 'savage', label: 'Full Roast', desc: 'Zero sugarcoating' }
              ].map((t) => {
                const active = state.settings.bluntness === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdateSettings({ bluntness: t.id })}
                    className={`p-3.5 rounded-[16px] border-[1.5px] text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                      active
                        ? 'bg-moss text-moss-ink border-moss'
                        : 'bg-ground/40 text-ink border-line-strong hover:border-moss'
                    }`}
                  >
                    <div className="text-[15px] font-bold">{t.label}</div>
                    <div className={`text-[13px] mt-0.5 ${active ? 'opacity-90' : 'text-soft'}`}>
                      {t.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-[14px] font-bold text-soft mb-1.5">Appearance</span>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'light', label: 'Light' },
                { id: 'dark', label: 'Dark' },
                { id: 'system', label: 'System' }
              ].map((opt) => {
                const active = (state.settings.theme || 'light') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdateSettings({ theme: opt.id })}
                    className={`min-h-[46px] py-2 rounded-[16px] text-[14px] font-bold border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                      active
                        ? 'bg-moss text-moss-ink border-moss'
                        : 'bg-ground/40 text-ink border-line-strong hover:border-moss'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 2. AI coach (optional) — Collapsible */}
      <div className="bg-surface rounded-[20px] border border-line p-5 sm:p-6 space-y-4">
        <button
          type="button"
          onClick={() => setShowAiSettings((prev) => !prev)}
          aria-expanded={showAiSettings}
          className="w-full min-h-[44px] flex items-start justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-xl"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Icon name="key" className="w-5 h-5 text-moss shrink-0" />
              <h3 className="font-display text-[22px] text-ink">AI coach (optional)</h3>
            </div>
            <p className="text-[14px] text-soft mt-1 leading-relaxed">
              Add a Claude or Gemini key for sharper, more personal answers. Without one, the built-in coach works fully offline.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 pt-1">
            <span
              style={
                configuredProviders.length > 0
                  ? { backgroundColor: 'color-mix(in srgb, var(--leaf) 20%, var(--surface))' }
                  : undefined
              }
              className={`px-3 py-1 rounded-full text-[13px] font-bold border ${
                configuredProviders.length > 0
                  ? 'border-leaf text-moss'
                  : 'bg-ground/50 border-line text-soft'
              }`}
            >
              {configuredProviders.length === 2
                ? '2 providers ready'
                : configuredProviders.length === 1
                  ? `${AI_PROVIDERS[configuredProviders[0]]?.shortName} active`
                  : 'Built-in coach'}
            </span>
            <Icon
              name="chevronDown"
              className={`w-5 h-5 text-soft transition-transform ${showAiSettings ? 'rotate-180' : ''}`}
            />
          </div>
        </button>

        {showAiSettings && (
          <div className="space-y-4 pt-3 border-t border-line">
            {/* Provider Switcher */}
            <div className="grid grid-cols-2 gap-2.5" role="tablist" aria-label="AI providers">
              {AI_PROVIDER_IDS.map((pid) => {
                const meta = AI_PROVIDERS[pid];
                const hasKey = Boolean((state.apiKeys?.[pid] || '').trim());
                const isPrimary = primaryProviderId === pid;
                const isSelected = selectedProvider === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    disabled={isTestingApi || isDetectingModels}
                    onClick={() => setSelectedProvider(pid)}
                    className={`min-h-[60px] p-3.5 rounded-[16px] border-[1.5px] text-left transition flex items-center justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                      isSelected
                        ? 'bg-moss text-moss-ink border-moss'
                        : 'bg-ground/40 text-ink border-line-strong hover:border-moss'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[14px] font-bold flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            hasKey ? 'bg-leaf' : isSelected ? 'bg-moss-ink/45' : 'bg-line-strong'
                          }`}
                        />
                        <span className="truncate">{meta.name}</span>
                      </div>
                      <div className={`text-[13px] mt-0.5 ${isSelected ? 'opacity-90' : 'text-soft'}`}>
                        {isPrimary ? 'Primary provider' : hasKey ? 'Backup ready' : 'Not configured'}
                      </div>
                    </div>
                    {isPrimary && (
                      <span
                        className={`shrink-0 px-2.5 py-0.5 rounded-full text-[13px] font-bold ${
                          isSelected
                            ? 'bg-moss-ink/15 text-moss-ink'
                            : 'bg-surface border border-leaf text-moss'
                        }`}
                      >
                        Default
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Selected Provider Key Panel */}
            <div className="rounded-[16px] bg-ground/45 border border-line p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[14px] text-soft leading-relaxed">
                  Get a key from{' '}
                  <a
                    href={providerMeta.keyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="underline font-bold text-moss"
                  >
                    {providerMeta.keyUrlLabel}
                  </a>
                  . {providerMeta.browserNote}
                </p>
                {savedKeyForProvider && primaryProviderId !== selectedProvider && (
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateSettings({ aiProvider: selectedProvider });
                      showToast(`${providerMeta.name} set as primary provider.`, 'emerald');
                    }}
                    className="shrink-0 min-h-[44px] px-4 py-2 rounded-[14px] bg-moss text-moss-ink hover:opacity-95 text-[14px] font-bold transition"
                  >
                    Set as primary
                  </button>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <label htmlFor="settings-api-key" className="sr-only">
                    {providerMeta.name} API Key
                  </label>
                  <input
                    id="settings-api-key"
                    type={showApiKey ? 'text' : 'password'}
                    value={apiKeyDraft}
                    onChange={(e) => setApiKeyDraft(e.target.value)}
                    placeholder={providerMeta.keyPlaceholder}
                    className="w-full min-h-[46px] pl-3.5 pr-12 py-2.5 rounded-[16px] bg-surface border border-line-strong text-[14px] font-mono text-ink focus:outline-none focus:ring-2 focus:ring-moss focus:border-moss"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                    aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-soft hover:text-ink rounded-xl"
                  >
                    <Icon name={showApiKey ? 'eyeOff' : 'eye'} className="w-5 h-5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSaveProviderKey(selectedProvider, apiKeyDraft.trim(), true);
                    setApiTestResult(null);
                  }}
                  className="min-h-[46px] px-4 py-2.5 rounded-[16px] bg-moss text-moss-ink text-[14px] font-bold hover:opacity-95 transition"
                >
                  Save key
                </button>
                {savedKeyForProvider && (
                  <button
                    type="button"
                    onClick={() => {
                      setApiKeyDraft('');
                      setDetectedByProvider((prev) => ({ ...prev, [selectedProvider]: [] }));
                      setApiTestResult(null);
                      onSaveProviderKey(selectedProvider, '', true);
                    }}
                    className="min-h-[46px] px-4 py-2.5 rounded-[16px] bg-surface border border-line-strong text-[14px] font-semibold text-soft hover:text-ink hover:border-moss transition"
                  >
                    Clear
                  </button>
                )}
              </div>

              {/* Model Selector & Diagnostics */}
              <div className="pt-3 border-t border-line space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label
                      htmlFor="settings-model-select"
                      className="block text-[14px] font-bold text-ink"
                    >
                      {providerMeta.shortName} model
                    </label>
                    <p className="text-[13px] text-soft">
                      Default: <code>{providerMeta.defaultModel}</code>. Pick a model below or enter any custom ID.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsCustomModelMode(!isCustomModelMode);
                      setCustomModelInput(activeModelForProvider);
                    }}
                    className="min-h-[44px] inline-flex items-center text-[14px] font-bold text-moss underline underline-offset-2 px-1"
                  >
                    {isCustomModelMode ? 'Use dropdown' : 'Enter custom model ID'}
                  </button>
                </div>

                {isCustomModelMode ? (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      id="settings-model-select"
                      type="text"
                      value={customModelInput}
                      onChange={(e) => setCustomModelInput(e.target.value)}
                      placeholder={`e.g. ${providerMeta.defaultModel}`}
                      className="flex-1 min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-surface border border-line-strong text-[14px] font-mono text-ink focus:outline-none focus:ring-2 focus:ring-moss"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const cleaned = customModelInput.trim().replace(/^models\//, '');
                        if (!cleaned) {
                          showToast('Enter a valid model ID.', 'rose');
                          return;
                        }
                        onUpdateProviderModel(selectedProvider, cleaned);
                        setApiTestResult(null);
                        setIsCustomModelMode(false);
                        showToast(`${providerMeta.shortName} model set to ${cleaned}`, 'emerald');
                      }}
                      className="min-h-[46px] px-4 py-2.5 rounded-[16px] bg-moss text-moss-ink text-[14px] font-bold hover:opacity-95 transition"
                    >
                      Use model
                    </button>
                  </div>
                ) : (
                  <select
                    id="settings-model-select"
                    value={activeModelForProvider}
                    onChange={(e) => {
                      const nextModel = e.target.value;
                      onUpdateProviderModel(selectedProvider, nextModel);
                      setApiTestResult(null);
                      showToast(`${providerMeta.shortName} model set to ${nextModel}`, 'emerald');
                    }}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-[16px] bg-surface border border-line-strong text-[14px] font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-moss"
                  >
                    {modelOptions.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isTestingApi}
                    onClick={handleTestApiConnection}
                    className="min-h-[44px] px-4 py-2 rounded-[14px] bg-moss text-moss-ink hover:opacity-95 disabled:opacity-60 text-[14px] font-bold transition inline-flex items-center gap-1.5"
                  >
                    <Icon name="sparkles" className="w-4 h-4" />
                    <span>{isTestingApi ? 'Testing…' : 'Test Connection'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isDetectingModels}
                    onClick={handleDetectModels}
                    className="min-h-[44px] px-4 py-2 rounded-[14px] bg-surface hover:border-moss border border-line-strong disabled:opacity-60 text-ink text-[14px] font-bold transition inline-flex items-center gap-1.5"
                  >
                    <Icon name="refresh" className="w-4 h-4" />
                    <span>{isDetectingModels ? 'Loading models…' : 'Detect Available Models'}</span>
                  </button>
                </div>

                {apiTestResult && (
                  <div
                    className={`rounded-[16px] p-3.5 text-[14px] space-y-1 border ${
                      apiTestResult.ok
                        ? 'bg-surface border-leaf text-ink'
                        : 'bg-surface border-clay text-clay'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold">
                      <Icon
                        name={apiTestResult.ok ? 'check' : 'alert'}
                        className={`w-4 h-4 shrink-0 ${apiTestResult.ok ? 'text-moss' : 'text-clay'}`}
                      />
                      <span>
                        {apiTestResult.ok
                          ? 'Connection OK'
                          : `Failed${apiTestResult.status ? ` (HTTP ${apiTestResult.status})` : ''}${
                              apiTestResult.model ? ` · ${apiTestResult.model}` : ''
                            }`}
                      </span>
                    </div>
                    <p
                      className={
                        apiTestResult.ok
                          ? 'text-soft'
                          : 'font-mono text-[13px] text-ink break-words'
                      }
                    >
                      {apiTestResult.message}
                    </p>
                    {apiTestResult.hint && (
                      <p className="text-soft leading-relaxed">{apiTestResult.hint}</p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Auto-Failover Toggle */}
            <div className="pt-1 flex items-center justify-between gap-3">
              <div>
                <div className="text-[15px] font-bold text-ink">
                  Auto-failover (backup model &amp; provider)
                </div>
                <p className="text-[14px] text-soft">
                  If your primary model is unavailable or rate-limited, try a backup model and any other saved provider before using the built-in coach.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={state.settings.autoFailover !== false}
                aria-label="Toggle automatic AI failover"
                onClick={() => onUpdateSettings({ autoFailover: state.settings.autoFailover === false })}
                className="shrink-0 min-h-[44px] min-w-[56px] inline-flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                <span
                  aria-hidden="true"
                  className={`relative block w-14 h-8 p-1 rounded-full transition ${
                    state.settings.autoFailover !== false ? 'bg-moss' : 'bg-line-strong'
                  }`}
                >
                  <span
                    className={`block w-6 h-6 rounded-full bg-surface transform transition ${
                      state.settings.autoFailover !== false ? 'translate-x-6' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 3. Backup & Data */}
      <div className="bg-surface rounded-[20px] border border-line p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="font-display text-[22px] text-ink">Backup &amp; data</h3>
          <p className="text-[14px] text-soft mt-1">
            Your data automatically saves to this browser. Export a JSON backup anytime (API keys are excluded).
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onExportBackup}
            className="min-h-[48px] px-5 py-2.5 rounded-[16px] bg-moss text-moss-ink text-[15px] font-bold hover:opacity-95 transition inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apricot"
          >
            <Icon name="download" className="w-4 h-4" />
            <span>Export backup (.json)</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[48px] px-5 py-2.5 rounded-[16px] bg-surface border border-line-strong hover:border-moss text-ink text-[15px] font-bold transition inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
          >
            <Icon name="upload" className="w-4 h-4" />
            <span>Import backup</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFileSelected}
            className="hidden"
          />
        </div>

        {pendingImport && (
          <div className="bg-ground/55 border border-line rounded-[16px] p-4 text-[14px] space-y-3">
            <div className="font-bold text-ink">Ready to import: {pendingImport.fileName}</div>
            <p className="text-soft">
              Found <strong className="text-ink">{pendingImport.counts.inventory}</strong> Owned items,{' '}
              <strong className="text-ink">{pendingImport.counts.coolingList}</strong> Waiting items, and{' '}
              <strong className="text-ink">{pendingImport.counts.history}</strong> history records
              {pendingImport.counts.hasProfile ? (
                <>
                  , plus your <strong className="text-ink">Patterns</strong>
                </>
              ) : null}
              .
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onApplyImport(pendingImport.data, 'merge');
                  setPendingImport(null);
                }}
                className="min-h-[44px] px-4 py-2 rounded-[14px] bg-moss text-moss-ink font-bold hover:opacity-95 transition"
              >
                Merge with existing
              </button>
              <button
                type="button"
                onClick={() => {
                  onApplyImport(pendingImport.data, 'replace');
                  setPendingImport(null);
                }}
                className="min-h-[44px] px-4 py-2 rounded-[14px] bg-clay text-clay-ink font-bold hover:opacity-95 transition"
              >
                Replace all data
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="min-h-[44px] px-4 py-2 rounded-[14px] border border-line-strong text-soft hover:text-ink font-semibold transition"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="pt-4 border-t border-line flex flex-wrap items-center justify-between gap-3">
          <span className="text-[14px] text-soft">
            Want a clean slate? Clears Owned items, Waiting timers, Patterns, and Kept history (keeps your API key).
          </span>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="min-h-[44px] px-4 py-2 rounded-[14px] border border-clay text-clay hover:bg-clay hover:text-clay-ink text-[14px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay"
            >
              Reset app data
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetAllData();
                  setConfirmReset(false);
                }}
                className="min-h-[44px] px-4 py-2 rounded-[14px] bg-clay text-clay-ink hover:opacity-95 text-[14px] font-bold transition"
              >
                Confirm reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[44px] px-4 py-2 rounded-[14px] border border-line-strong text-[14px] font-semibold text-soft hover:text-ink transition"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
