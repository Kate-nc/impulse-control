import { DEFAULT_ANTHROPIC_MODEL } from '../../data/catalog.js';

const ANTHROPIC_API_VERSION = '2023-06-01';

export function extractAnthropicErrorInfo(status, errText, model) {
  let apiMessage = '';
  let apiType = '';
  try {
    const parsed = JSON.parse(errText);
    apiMessage = parsed?.error?.message || '';
    apiType = parsed?.error?.type || '';
  } catch {
    apiMessage = (errText || '').slice(0, 300);
  }

  let hint = '';
  if (status === 401) {
    hint = 'Invalid Anthropic API key. Re-copy your sk-ant-... key from console.anthropic.com/settings/keys.';
  } else if (status === 403) {
    hint = /cors/i.test(apiMessage)
      ? 'Your Anthropic organization blocks direct browser CORS requests. Check your organization settings in Anthropic Console.'
      : 'Permission denied for this Anthropic API key or model.';
  } else if (status === 404) {
    hint = `Model "${model}" was not found for this Anthropic account. Click "Detect Available Models" in Settings to load active Claude models.`;
  } else if (status === 429) {
    hint = 'Anthropic rate limit or quota exceeded. Wait a moment, pick a Haiku model, or enable Auto-Failover.';
  } else if (status === 529) {
    hint = 'Anthropic API is temporarily overloaded. Try again shortly or enable Auto-Failover to fall back automatically.';
  } else if (status === 400) {
    hint = /credit|balance/i.test(apiMessage)
      ? 'Your Anthropic API account may be out of credits. Check Billing in console.anthropic.com.'
      : 'Bad request to Anthropic API. Verify the selected model ID and API key.';
  }

  return {
    status,
    apiStatus: apiType,
    model,
    provider: 'anthropic',
    message: apiMessage || `HTTP ${status}`,
    hint
  };
}

export function extractAnthropicResponseText(data) {
  const blocks = Array.isArray(data?.content) ? data.content : [];
  const text = blocks
    .filter((b) => b?.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('')
    .trim();
  if (!text) {
    const stopReason = data?.stop_reason ? ` (stop_reason: ${data.stop_reason})` : '';
    throw new Error(`Anthropic returned an empty response${stopReason}.`);
  }
  return text;
}

export async function callAnthropicMessages({
  apiKey,
  model,
  prompt,
  systemPrompt,
  userPrompt,
  messages,
  temperature = 0.75,
  maxTokens = 700,
  signal,
  timeoutMs = 25000
}) {
  const cleanModel = (model || DEFAULT_ANTHROPIC_MODEL).trim();
  const url = 'https://api.anthropic.com/v1/messages';

  const normalizedMessages =
    Array.isArray(messages) && messages.length > 0
      ? messages
          .filter((m) => m && typeof m.content === 'string' && m.content.trim())
          .map((m) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: m.content
          }))
      : [{ role: 'user', content: userPrompt || prompt || '' }];

  const body = {
    model: cleanModel,
    max_tokens: maxTokens,
    temperature,
    messages: normalizedMessages
  };
  if (systemPrompt) {
    body.system = systemPrompt;
  }

  const timeoutController = new AbortController();
  let timedOut = false;
  const timerId = setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, timeoutMs);

  const onExternalAbort = () => timeoutController.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timerId);
      const abortErr = new Error('Request cancelled.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': ANTHROPIC_API_VERSION,
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify(body),
      signal: timeoutController.signal
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('Anthropic HTTP error:', res.status, errText);
      const info = extractAnthropicErrorInfo(res.status, errText, cleanModel);
      const err = new Error(info.message);
      err.status = info.status;
      err.apiStatus = info.apiStatus;
      err.hint = info.hint;
      err.model = cleanModel;
      err.provider = 'anthropic';
      throw err;
    }

    const data = await res.json();
    return { data, model: data?.model || cleanModel, provider: 'anthropic' };
  } catch (err) {
    if (timedOut) {
      const timeoutErr = new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`);
      timeoutErr.status = 'TIMEOUT';
      timeoutErr.model = cleanModel;
      timeoutErr.provider = 'anthropic';
      timeoutErr.hint = 'Check your internet connection or switch to a faster Claude Haiku model.';
      throw timeoutErr;
    }
    if (err && !err.provider) err.provider = 'anthropic';
    if (err && !err.model) err.model = cleanModel;
    throw err;
  } finally {
    clearTimeout(timerId);
    if (signal) signal.removeEventListener('abort', onExternalAbort);
  }
}

export async function fetchAvailableAnthropicModels(apiKey) {
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch('https://api.anthropic.com/v1/models?limit=100', {
      method: 'GET',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': ANTHROPIC_API_VERSION,
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      signal: controller.signal
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('Anthropic ListModels HTTP error:', res.status, errText);
      const info = extractAnthropicErrorInfo(res.status, errText, 'models.list');
      const err = new Error(info.message);
      err.status = info.status;
      err.apiStatus = info.apiStatus;
      err.hint = info.hint;
      err.provider = 'anthropic';
      throw err;
    }

    const data = await res.json();
    const models = Array.isArray(data?.data) ? data.data : [];
    return models
      .filter((m) => typeof m?.id === 'string' && m.id.startsWith('claude-'))
      .map((m) => ({
        id: m.id,
        label: m.display_name ? `${m.display_name} (${m.id})` : m.id
      }));
  } finally {
    clearTimeout(timerId);
  }
}
