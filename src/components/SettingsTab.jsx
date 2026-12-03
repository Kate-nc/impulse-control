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
    <div className="space-y-6">
      {/* Personal Preferences & Savings Goal */}
      <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-5 sm:p-6 space-y-5">
        <h2 className="text-base font-extrabold text-zinc-900 dark:text-white">Preferences</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <span className="block text-xs font-bold text-stone-700 dark:text-zinc-300 mb-1.5">Currency</span>
            <div className="grid grid-cols-3 gap-2">
              {['£', '$', '€'].map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => onUpdateSettings({ currency: sym })}
                  className={`py-2 rounded-xl text-sm font-extrabold border transition ${
                    state.settings.currency === sym
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                      : 'bg-stone-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-stone-200 dark:border-zinc-700'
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
              className="block text-xs font-bold text-stone-700 dark:text-zinc-300 mb-1.5"
            >
              Hourly Wage (After Tax)
            </label>
            <input
              id="settings-hourly-wage"
              type="number"
              inputMode="decimal"
              min="1"
              step="0.5"
              value={hourlyWageDraft}
              onChange={(e) => {
                setHourlyWageDraft(e.target.value);
                const parsed = parseFloat(e.target.value);
                if (Number.isFinite(parsed) && parsed >= 1) {
                  onUpdateSettings({ hourlyWage: parsed, hourlyWageConfirmed: true });
                }
              }}
              onBlur={commitHourlyWage}
              className="w-full px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-sm font-bold text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
            />
          </div>
        </div>

        {/* Savings Goal */}
        <div className="pt-4 border-t border-stone-100 dark:border-zinc-800 space-y-3">
          <div className="flex items-center gap-2">
            <Icon name="target" className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <div>
              <div className="text-xs font-bold text-stone-800 dark:text-zinc-200">Savings Goal (Optional)</div>
              <p className="text-[11px] text-stone-600 dark:text-zinc-400">
                Shows what percentage of your goal an impulse purchase would steal.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="settings-goal-name"
                className="block text-[11px] font-bold text-stone-700 dark:text-zinc-300 mb-1"
              >
                Goal Name
              </label>
              <input
                id="settings-goal-name"
                type="text"
                value={state.settings.goalName || ''}
                onChange={(e) => onUpdateSettings({ goalName: e.target.value })}
                placeholder="e.g., Japan Trip, Emergency Fund..."
                className="w-full px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-xs font-medium text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
              />
            </div>
            <div>
              <label
                htmlFor="settings-goal-target"
                className="block text-[11px] font-bold text-stone-700 dark:text-zinc-300 mb-1"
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
                className="w-full px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
              />
            </div>
          </div>
        </div>

        {/* Monthly Fun Money Budget */}
        <div className="pt-4 border-t border-stone-100 dark:border-zinc-800 space-y-2.5">
          <div className="flex items-center gap-2">
            <Icon name="piggy" className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            <div>
              <label
                htmlFor="settings-monthly-budget"
                className="block text-xs font-bold text-stone-800 dark:text-zinc-200"
              >
                Monthly Fun-Money Budget (Optional)
              </label>
              <p className="text-[11px] text-stone-600 dark:text-zinc-400">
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
              className="w-full px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
            />
          </div>
        </div>

        {/* Tone & Appearance */}
        <div className="pt-4 border-t border-stone-100 dark:border-zinc-800 space-y-4">
          <div>
            <span className="block text-xs font-bold text-stone-700 dark:text-zinc-300 mb-1.5">
              De-Influencer Tone
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                { id: 'gentle', label: 'Gentle Nudge', desc: 'Calm & supportive' },
                { id: 'playful', label: 'Playfully Blunt', desc: 'Witty best-friend roast' },
                { id: 'savage', label: 'Full Roast', desc: 'Zero sugarcoating' }
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onUpdateSettings({ bluntness: t.id })}
                  className={`p-3 rounded-2xl border text-left transition ${
                    state.settings.bluntness === t.id
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                      : 'bg-stone-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border-stone-200 dark:border-zinc-700'
                  }`}
                >
                  <div className="text-xs font-extrabold">{t.label}</div>
                  <div
                    className={`text-[11px] mt-0.5 ${
                      state.settings.bluntness === t.id
                        ? 'text-stone-300 dark:text-zinc-600'
                        : 'text-stone-600 dark:text-zinc-400'
                    }`}
                  >
                    {t.desc}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-bold text-stone-700 dark:text-zinc-300 mb-1.5">Appearance</span>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'light', label: 'Light' },
                { id: 'dark', label: 'Dark' },
                { id: 'system', label: 'System' }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ theme: opt.id })}
                  className={`py-2 rounded-xl text-xs font-bold border transition ${
                    (state.settings.theme || 'light') === opt.id
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                      : 'bg-stone-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-stone-200 dark:border-zinc-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Multi-Provider AI Settings (Bring Your Own Key — Optional & Collapsible) */}
      <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-5 sm:p-6 shadow-sm space-y-4">
        <button
          type="button"
          onClick={() => setShowAiSettings((prev) => !prev)}
          aria-expanded={showAiSettings}
          className="w-full flex items-start justify-between gap-3 text-left"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Icon name="key" className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <h3 className="text-base font-extrabold text-zinc-900 dark:text-white">
                AI coach (optional)
              </h3>
            </div>
            <p className="text-xs text-stone-600 dark:text-zinc-400 mt-1 leading-relaxed">
              Add a Claude or Gemini key for sharper, more personal answers. Without one, the built-in coach works fully
              offline.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                configuredProviders.length > 0
                  ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                  : 'bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300'
              }`}
            >
              {configuredProviders.length === 2
                ? '2 Providers Ready'
                : configuredProviders.length === 1
                  ? `${AI_PROVIDERS[configuredProviders[0]]?.shortName} Active`
                  : 'Built-in coach'}
            </span>
            <Icon
              name="chevronDown"
              className={`w-4 h-4 text-stone-500 transition-transform ${showAiSettings ? 'rotate-180' : ''}`}
            />
          </div>
        </button>

        {showAiSettings && (
          <div className="space-y-4 pt-2 border-t border-stone-100 dark:border-zinc-800">
            {/* Provider Switcher */}
            <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="AI providers">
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
                    className={`p-3 rounded-2xl border text-left transition flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                        : 'bg-stone-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            hasKey ? 'bg-emerald-400' : 'bg-stone-300 dark:bg-zinc-600'
                          }`}
                        />
                        <span className="truncate">{meta.name}</span>
                      </div>
                      <div
                        className={`text-[10px] mt-0.5 ${
                          isSelected
                            ? 'text-stone-300 dark:text-zinc-600'
                            : 'text-stone-500 dark:text-zinc-400'
                        }`}
                      >
                        {isPrimary ? 'Primary provider' : hasKey ? 'Backup ready' : 'Not configured'}
                      </div>
                    </div>
                    {isPrimary && (
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          isSelected
                            ? 'bg-white/15 dark:bg-zinc-900/15 text-white dark:text-zinc-900'
                            : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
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
            <div className="rounded-2xl bg-stone-50/70 dark:bg-zinc-800/40 border border-stone-200/80 dark:border-zinc-800 p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-stone-600 dark:text-zinc-400 leading-relaxed">
                  Get a key from{' '}
                  <a
                    href={providerMeta.keyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="underline font-semibold text-zinc-900 dark:text-white"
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
                    className="shrink-0 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition"
                  >
                    Set as Primary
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
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 text-xs font-mono text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                    aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                  >
                    <Icon name={showApiKey ? 'eyeOff' : 'eye'} className="w-4 h-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSaveProviderKey(selectedProvider, apiKeyDraft.trim(), true);
                    setApiTestResult(null);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-bold hover:bg-zinc-800 dark:hover:bg-white transition"
                >
                  Save Key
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
                    className="px-3 py-2.5 rounded-xl border border-stone-200 dark:border-zinc-700 text-xs font-semibold text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 transition"
                  >
                    Clear
                  </button>
                )}
              </div>

              {/* Model Selector & Diagnostics */}
              <div className="pt-3 border-t border-stone-200/70 dark:border-zinc-700/70 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label
                      htmlFor="settings-model-select"
                      className="block text-xs font-bold text-stone-700 dark:text-zinc-300"
                    >
                      {providerMeta.shortName} Model
                    </label>
                    <p className="text-[11px] text-stone-600 dark:text-zinc-400">
                      Default: <code>{providerMeta.defaultModel}</code>. Pick a model below or enter any custom ID.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsCustomModelMode(!isCustomModelMode);
                      setCustomModelInput(activeModelForProvider);
                    }}
                    className="text-[11px] font-bold text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white underline"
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
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 text-xs font-mono text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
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
                      className="px-4 py-2.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-bold hover:bg-zinc-800 dark:hover:bg-white transition"
                    >
                      Use Model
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
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-300"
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
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold transition flex items-center gap-1.5"
                  >
                    <Icon name="sparkles" className="w-3.5 h-3.5" />
                    <span>{isTestingApi ? 'Testing...' : 'Test Connection'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isDetectingModels}
                    onClick={handleDetectModels}
                    className="px-3.5 py-2 rounded-xl bg-white dark:bg-zinc-900 hover:bg-stone-100 dark:hover:bg-zinc-800 border border-stone-200 dark:border-zinc-700 disabled:opacity-60 text-zinc-900 dark:text-zinc-200 text-xs font-bold transition flex items-center gap-1.5"
                  >
                    <Icon name="refresh" className="w-3.5 h-3.5" />
                    <span>{isDetectingModels ? 'Loading Models...' : 'Detect Available Models'}</span>
                  </button>
                </div>

                {apiTestResult && (
                  <div
                    className={`rounded-2xl p-3.5 text-xs space-y-1 border ${
                      apiTestResult.ok
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-950 dark:text-emerald-100'
                        : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-950 dark:text-rose-100'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-extrabold">
                      <Icon
                        name={apiTestResult.ok ? 'check' : 'alert'}
                        className={`w-4 h-4 shrink-0 ${
                          apiTestResult.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      />
                      <span>
                        {apiTestResult.ok
                          ? 'Connection OK'
                          : `Failed${apiTestResult.status ? ` (HTTP ${apiTestResult.status})` : ''}${
                              apiTestResult.model ? ` • ${apiTestResult.model}` : ''
                            }`}
                      </span>
                    </div>
                    <p
                      className={
                        apiTestResult.ok
                          ? 'text-emerald-900 dark:text-emerald-200'
                          : 'font-mono text-[11px] text-rose-800 dark:text-rose-300 break-words'
                      }
                    >
                      {apiTestResult.message}
                    </p>
                    {apiTestResult.hint && (
                      <p className="text-rose-900/90 dark:text-rose-200/90 leading-relaxed">{apiTestResult.hint}</p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Auto-Failover Toggle */}
            <div className="pt-1 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-stone-800 dark:text-zinc-200">
                  Auto-Failover (Backup Model &amp; Provider)
                </div>
                <p className="text-[11px] text-stone-600 dark:text-zinc-400">
                  If your primary model is unavailable or rate-limited, automatically try a backup model and any other
                  saved provider before using the built-in coach.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={state.settings.autoFailover !== false}
                aria-label="Toggle automatic AI failover"
                onClick={() => onUpdateSettings({ autoFailover: state.settings.autoFailover === false })}
                className={`relative shrink-0 w-11 h-6 p-0.5 rounded-full transition ${
                  state.settings.autoFailover !== false
                    ? 'bg-emerald-600'
                    : 'bg-stone-300 dark:bg-zinc-700'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow transform transition ${
                    state.settings.autoFailover !== false ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Export / Import Backup & Reset */}
      <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-stone-200 dark:border-zinc-800 p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-base font-extrabold text-zinc-900 dark:text-white">Backup, Portability &amp; Data</h3>
          <p className="text-xs text-stone-600 dark:text-zinc-400 mt-0.5">
            Your data automatically saves to this browser. Export a JSON backup anytime (API keys are excluded).
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onExportBackup}
            className="px-4 py-2.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-bold hover:bg-zinc-800 dark:hover:bg-white transition flex items-center gap-1.5"
          >
            <Icon name="download" className="w-4 h-4" />
            <span>Export Backup (.json)</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2.5 rounded-xl bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100 text-xs font-bold transition flex items-center gap-1.5"
          >
            <Icon name="upload" className="w-4 h-4" />
            <span>Import Backup</span>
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
          <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-2xl p-4 text-xs space-y-2.5">
            <div className="font-extrabold text-amber-950 dark:text-amber-200">
              Ready to import: {pendingImport.fileName}
            </div>
            <p className="text-amber-900 dark:text-amber-300">
              Found <strong>{pendingImport.counts.inventory}</strong> Owned items,{' '}
              <strong>{pendingImport.counts.coolingList}</strong> Waiting items, and{' '}
              <strong>{pendingImport.counts.history}</strong> history records
              {pendingImport.counts.hasProfile ? (
                <>
                  , plus your <strong>Patterns</strong>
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
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition"
              >
                Merge with existing
              </button>
              <button
                type="button"
                onClick={() => {
                  onApplyImport(pendingImport.data, 'replace');
                  setPendingImport(null);
                }}
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold transition"
              >
                Replace all data
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="px-3.5 py-2 rounded-xl border border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-200 font-bold transition"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-stone-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-stone-600 dark:text-zinc-400">
            Want a clean slate? Clears Owned items, Waiting timers, and Kept history (keeps your API key).
          </span>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-bold transition"
            >
              Reset App Data
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetAllData();
                  setConfirmReset(false);
                }}
                className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-1.5 rounded-xl border border-stone-200 dark:border-zinc-700 text-xs font-semibold text-stone-700 dark:text-zinc-300"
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
