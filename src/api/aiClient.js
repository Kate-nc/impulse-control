import { AI_PROVIDERS, AI_PROVIDER_IDS } from '../data/catalog.js';
import { normalizeProfile } from '../utils/profileImport.js';
import { getSmartInventoryPrompt } from './fallback.js';
import {
  normalizeAiVerdict,
  normalizeAlternativesChatResponse,
  normalizeDebriefResponse,
  normalizeInventorySuggestions,
  normalizeProfileSummary,
  parseAiJsonResponse
} from './prompt.js';
import {
  callAnthropicMessages,
  extractAnthropicResponseText,
  fetchAvailableAnthropicModels
} from './providers/anthropic.js';
import {
  callGeminiGenerateContent,
  extractGeminiResponseText,
  fetchAvailableGeminiModels
} from './providers/gemini.js';

const PROVIDER_ADAPTERS = {
  anthropic: {
    generate: async ({ apiKey, model, systemPrompt, userPrompt, messages, prompt, temperature, signal, timeoutMs }) => {
      const { data, model: modelUsed } = await callAnthropicMessages({
        apiKey,
        model,
        systemPrompt,
        userPrompt,
        messages,
        prompt,
        temperature,
        maxTokens: 1000,
        signal,
        timeoutMs
      });
      const rawText = extractAnthropicResponseText(data);
      return { rawText, modelUsed };
    },
    listModels: (apiKey) => fetchAvailableAnthropicModels(apiKey)
  },
  gemini: {
    generate: async ({ apiKey, model, systemPrompt, userPrompt, messages, prompt, temperature, expectJson, signal, timeoutMs }) => {
      const { data, model: modelUsed } = await callGeminiGenerateContent({
        apiKey,
        model,
        systemPrompt,
        userPrompt,
        messages,
        prompt,
        temperature,
        expectJson,
        signal,
        timeoutMs
      });
      const rawText = extractGeminiResponseText(data);
      return { rawText, modelUsed };
    },
    listModels: (apiKey) => fetchAvailableGeminiModels(apiKey)
  }
};

export function migrateAppState(saved, defaultState) {
  if (!saved || typeof saved !== 'object') return defaultState;

  const savedSettings = saved.settings && typeof saved.settings === 'object' ? saved.settings : {};
  const legacyGeminiKey = typeof saved.apiKey === 'string' ? saved.apiKey.trim() : '';
  const savedApiKeys = saved.apiKeys && typeof saved.apiKeys === 'object' ? saved.apiKeys : {};

  const apiKeys = {
    ...defaultState.apiKeys,
    anthropic: typeof savedApiKeys.anthropic === 'string' ? savedApiKeys.anthropic.trim() : '',
    gemini:
      typeof savedApiKeys.gemini === 'string'
        ? savedApiKeys.gemini.trim()
        : legacyGeminiKey
  };

  const savedModels = savedSettings.models && typeof savedSettings.models === 'object' ? savedSettings.models : {};
  const legacyGeminiModel = typeof savedSettings.model === 'string' && savedSettings.model.trim()
    ? savedSettings.model.trim()
    : defaultState.settings.models.gemini;

  const models = {
    ...defaultState.settings.models,
    anthropic:
      typeof savedModels.anthropic === 'string' && savedModels.anthropic.trim()
        ? savedModels.anthropic.trim()
        : defaultState.settings.models.anthropic,
    gemini:
      typeof savedModels.gemini === 'string' && savedModels.gemini.trim()
        ? savedModels.gemini.trim()
        : legacyGeminiModel
  };

  let aiProvider =
    AI_PROVIDER_IDS.includes(savedSettings.aiProvider) ? savedSettings.aiProvider : null;
  if (!aiProvider) {
    if (apiKeys.gemini && !apiKeys.anthropic) {
      aiProvider = 'gemini';
    } else if (apiKeys.anthropic) {
      aiProvider = 'anthropic';
    } else {
      aiProvider = defaultState.settings.aiProvider;
    }
  }

  const dismissedSuggestions = Array.isArray(saved.dismissedSuggestions)
    ? saved.dismissedSuggestions.filter((n) => typeof n === 'string' && n.trim().length > 0).map((n) => n.trim())
    : Array.isArray(defaultState.dismissedSuggestions)
      ? defaultState.dismissedSuggestions
      : [];

  const profile = normalizeProfile(saved.profile ?? defaultState.profile);

  const savedWage = Number(savedSettings.hourlyWage);
  const hourlyWageConfirmed =
    typeof savedSettings.hourlyWageConfirmed === 'boolean'
      ? savedSettings.hourlyWageConfirmed
      : Number.isFinite(savedWage) && savedWage !== 20
        ? true
        : Boolean(defaultState.settings?.hourlyWageConfirmed);

  return {
    ...defaultState,
    ...saved,
    profile,
    dismissedSuggestions,
    apiKey: apiKeys.gemini,
    apiKeys,
    settings: {
      ...defaultState.settings,
      ...savedSettings,
      hourlyWageConfirmed,
      aiProvider,
      model: models.gemini,
      models,
      autoFailover: savedSettings.autoFailover !== false
    }
  };
}

export function getConfiguredProviders(apiKeys = {}) {
  return AI_PROVIDER_IDS.filter((id) => typeof apiKeys[id] === 'string' && apiKeys[id].trim().length > 0);
}

export function resolvePrimaryProvider(settings = {}, apiKeys = {}) {
  const configured = getConfiguredProviders(apiKeys);
  if (configured.length === 0) return null;
  if (settings?.aiProvider && configured.includes(settings.aiProvider)) {
    return settings.aiProvider;
  }
  return configured[0];
}

export function getProviderModel(settings = {}, providerId) {
  const provider = AI_PROVIDERS[providerId];
  const configured = settings?.models?.[providerId];
  if (typeof configured === 'string' && configured.trim()) {
    return configured.trim();
  }
  if (providerId === 'gemini' && typeof settings?.model === 'string' && settings.model.trim()) {
    return settings.model.trim();
  }
  return provider ? provider.defaultModel : '';
}

export function isSameProviderRetryableError(err) {
  if (!err || err.name === 'AbortError') return false;
  const status = err.status;
  if (status === 400 || status === 401 || status === 403 || status === 'BLOCKED') {
    return false;
  }
  return true;
}

export async function testProviderConnection({ providerId, apiKey, model }) {
  const adapter = PROVIDER_ADAPTERS[providerId];
  if (!adapter) {
    throw new Error(`Unsupported AI provider: ${providerId}`);
  }
  const { rawText, modelUsed } = await adapter.generate({
    apiKey,
    model,
    prompt: 'Reply ONLY with raw JSON: {"status":"ok"}',
    temperature: 0,
    expectJson: true,
    timeoutMs: 20000
  });
  return { rawText, modelUsed, providerId };
}

export async function detectProviderModels({ providerId, apiKey }) {
  const adapter = PROVIDER_ADAPTERS[providerId];
  if (!adapter) {
    throw new Error(`Unsupported AI provider: ${providerId}`);
  }
  return adapter.listModels(apiKey);
}

export async function runProviderRealityCheck({
  apiKeys = {},
  settings = {},
  promptMessages,
  snapshot,
  inventory = [],
  signal
}) {
  const primaryProvider = resolvePrimaryProvider(settings, apiKeys);
  if (!primaryProvider) {
    return { ok: false, error: null, attempts: [] };
  }

  const autoFailover = settings?.autoFailover !== false;
  const configured = getConfiguredProviders(apiKeys);
  const providerOrder = autoFailover
    ? [primaryProvider, ...configured.filter((id) => id !== primaryProvider)]
    : [primaryProvider];

  const primaryModel = getProviderModel(settings, primaryProvider);
  const attempts = [];
  let firstError = null;
  let lastError = null;

  for (const providerId of providerOrder) {
    const adapter = PROVIDER_ADAPTERS[providerId];
    const providerMeta = AI_PROVIDERS[providerId];
    const apiKey = (apiKeys[providerId] || '').trim();
    if (!adapter || !providerMeta || !apiKey) continue;

    const selectedModel = getProviderModel(settings, providerId);
    const modelsToTry = [selectedModel];
    if (autoFailover) {
      const backupModel = (providerMeta.fallbackModels || []).find(
        (m) => m && m !== selectedModel
      );
      if (backupModel) modelsToTry.push(backupModel);
    }

    for (let idx = 0; idx < modelsToTry.length; idx += 1) {
      const modelId = modelsToTry[idx];
      try {
        const { rawText, modelUsed } = await adapter.generate({
          apiKey,
          model: modelId,
          systemPrompt: promptMessages.systemPrompt,
          userPrompt: promptMessages.userPrompt,
          temperature: 0.75,
          expectJson: true,
          signal,
          timeoutMs: 25000
        });

        const parsed = parseAiJsonResponse(rawText);
        const fallbackPrompt = getSmartInventoryPrompt(snapshot.name, snapshot.category);
        const verdict = normalizeAiVerdict(parsed, snapshot, inventory, fallbackPrompt);

        const isPrimaryAttempt = providerId === primaryProvider && idx === 0;
        return {
          ok: true,
          verdict,
          providerUsed: providerId,
          modelUsed,
          failedOverFrom: isPrimaryAttempt
            ? null
            : {
                provider: primaryProvider,
                model: primaryModel,
                reason: firstError?.status ? `HTTP ${firstError.status}` : firstError?.message || 'unavailable'
              },
          attempts
        };
      } catch (err) {
        if (err?.name === 'AbortError') {
          throw err;
        }
        attempts.push({
          provider: providerId,
          model: modelId,
          status: err?.status || null,
          message: err?.message || 'Unknown error'
        });
        if (!firstError) firstError = err;
        lastError = err;

        // If auth/permission failed on this provider, skip backup models for this same provider
        if (!isSameProviderRetryableError(err)) {
          break;
        }
      }
    }
  }

  return {
    ok: false,
    error: firstError || lastError,
    lastError,
    attempts
  };
}

export async function runProviderInventorySuggestions({
  apiKeys = {},
  settings = {},
  promptMessages,
  inventory = [],
  dismissedNames = [],
  limit = 6,
  signal
}) {
  const primaryProvider = resolvePrimaryProvider(settings, apiKeys);
  if (!primaryProvider) {
    return { ok: false, error: null, attempts: [] };
  }

  const autoFailover = settings?.autoFailover !== false;
  const configured = getConfiguredProviders(apiKeys);
  const providerOrder = autoFailover
    ? [primaryProvider, ...configured.filter((id) => id !== primaryProvider)]
    : [primaryProvider];

  const primaryModel = getProviderModel(settings, primaryProvider);
  const attempts = [];
  let firstError = null;
  let lastError = null;

  for (const providerId of providerOrder) {
    const adapter = PROVIDER_ADAPTERS[providerId];
    const providerMeta = AI_PROVIDERS[providerId];
    const apiKey = (apiKeys[providerId] || '').trim();
    if (!adapter || !providerMeta || !apiKey) continue;

    const selectedModel = getProviderModel(settings, providerId);
    const modelsToTry = [selectedModel];
    if (autoFailover) {
      const backupModel = (providerMeta.fallbackModels || []).find(
        (m) => m && m !== selectedModel
      );
      if (backupModel) modelsToTry.push(backupModel);
    }

    for (let idx = 0; idx < modelsToTry.length; idx += 1) {
      const modelId = modelsToTry[idx];
      try {
        const { rawText, modelUsed } = await adapter.generate({
          apiKey,
          model: modelId,
          systemPrompt: promptMessages.systemPrompt,
          userPrompt: promptMessages.userPrompt,
          temperature: 0.85,
          expectJson: true,
          signal,
          timeoutMs: 20000
        });

        const parsed = parseAiJsonResponse(rawText);
        const suggestions = normalizeInventorySuggestions(parsed, {
          inventory,
          dismissedNames,
          limit
        });
        if (suggestions.length === 0) {
          throw new Error('AI returned no usable new suggestions.');
        }

        const isPrimaryAttempt = providerId === primaryProvider && idx === 0;
        return {
          ok: true,
          suggestions,
          providerUsed: providerId,
          modelUsed,
          failedOverFrom: isPrimaryAttempt
            ? null
            : {
                provider: primaryProvider,
                model: primaryModel,
                reason: firstError?.status ? `HTTP ${firstError.status}` : firstError?.message || 'unavailable'
              },
          attempts
        };
      } catch (err) {
        if (err?.name === 'AbortError') {
          throw err;
        }
        attempts.push({
          provider: providerId,
          model: modelId,
          status: err?.status || null,
          message: err?.message || 'Unknown error'
        });
        if (!firstError) firstError = err;
        lastError = err;

        if (!isSameProviderRetryableError(err)) {
          break;
        }
      }
    }
  }

  return {
    ok: false,
    error: firstError || lastError,
    lastError,
    attempts
  };
}

async function runProviderJsonRequest({
  apiKeys = {},
  settings = {},
  systemPrompt,
  userPrompt,
  messages,
  temperature = 0.7,
  timeoutMs = 22000,
  signal,
  transform
}) {
  const primaryProvider = resolvePrimaryProvider(settings, apiKeys);
  if (!primaryProvider) {
    return { ok: false, error: null, attempts: [] };
  }

  const autoFailover = settings?.autoFailover !== false;
  const configured = getConfiguredProviders(apiKeys);
  const providerOrder = autoFailover
    ? [primaryProvider, ...configured.filter((id) => id !== primaryProvider)]
    : [primaryProvider];

  const primaryModel = getProviderModel(settings, primaryProvider);
  const attempts = [];
  let firstError = null;
  let lastError = null;

  for (const providerId of providerOrder) {
    const adapter = PROVIDER_ADAPTERS[providerId];
    const providerMeta = AI_PROVIDERS[providerId];
    const apiKey = (apiKeys[providerId] || '').trim();
    if (!adapter || !providerMeta || !apiKey) continue;

    const selectedModel = getProviderModel(settings, providerId);
    const modelsToTry = [selectedModel];
    if (autoFailover) {
      const backupModel = (providerMeta.fallbackModels || []).find(
        (m) => m && m !== selectedModel
      );
      if (backupModel) modelsToTry.push(backupModel);
    }

    for (let idx = 0; idx < modelsToTry.length; idx += 1) {
      const modelId = modelsToTry[idx];
      try {
        const { rawText, modelUsed } = await adapter.generate({
          apiKey,
          model: modelId,
          systemPrompt,
          userPrompt,
          messages,
          temperature,
          expectJson: true,
          signal,
          timeoutMs
        });

        const parsed = parseAiJsonResponse(rawText);
        const payload = transform ? transform(parsed) : parsed;
        const isPrimaryAttempt = providerId === primaryProvider && idx === 0;

        return {
          ok: true,
          payload,
          providerUsed: providerId,
          modelUsed,
          failedOverFrom: isPrimaryAttempt
            ? null
            : {
                provider: primaryProvider,
                model: primaryModel,
                reason: firstError?.status ? `HTTP ${firstError.status}` : firstError?.message || 'unavailable'
              },
          attempts
        };
      } catch (err) {
        if (err?.name === 'AbortError') {
          throw err;
        }
        attempts.push({
          provider: providerId,
          model: modelId,
          status: err?.status || null,
          message: err?.message || 'Unknown error'
        });
        if (!firstError) firstError = err;
        lastError = err;

        if (!isSameProviderRetryableError(err)) {
          break;
        }
      }
    }
  }

  return {
    ok: false,
    error: firstError || lastError,
    lastError,
    attempts
  };
}

export async function runProviderDebriefTurn({
  apiKeys = {},
  settings = {},
  debriefMessages,
  signal
}) {
  const result = await runProviderJsonRequest({
    apiKeys,
    settings,
    systemPrompt: debriefMessages.systemPrompt,
    messages: debriefMessages.messages,
    temperature: 0.7,
    timeoutMs: 22000,
    signal,
    transform: (parsed) => normalizeDebriefResponse(parsed)
  });
  if (!result.ok) return result;
  return {
    ...result,
    debrief: result.payload
  };
}

export async function runProviderProfileSummary({
  apiKeys = {},
  settings = {},
  summaryMessages,
  signal
}) {
  const result = await runProviderJsonRequest({
    apiKeys,
    settings,
    systemPrompt: summaryMessages.systemPrompt,
    userPrompt: summaryMessages.userPrompt,
    temperature: 0.65,
    timeoutMs: 22000,
    signal,
    transform: (parsed) => {
      const normalized = normalizeProfileSummary(parsed);
      if (!normalized.summary) {
        throw new Error('AI returned an empty summary.');
      }
      return normalized;
    }
  });
  if (!result.ok) return result;
  return {
    ...result,
    summary: result.payload.summary
  };
}

export async function runProviderAlternativesChat({
  apiKeys = {},
  settings = {},
  chatMessages,
  inventory = [],
  signal
}) {
  const result = await runProviderJsonRequest({
    apiKeys,
    settings,
    systemPrompt: chatMessages.systemPrompt,
    messages: chatMessages.messages,
    temperature: 0.7,
    timeoutMs: 22000,
    signal,
    transform: (parsed) => normalizeAlternativesChatResponse(parsed, { inventory })
  });
  if (!result.ok) return result;
  return {
    ...result,
    response: result.payload
  };
}



