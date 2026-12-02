import { DEFAULT_GEMINI_MODEL } from '../../data/catalog.js';

export function extractGeminiErrorInfo(status, errText, model) {
  let apiMessage = '';
  let apiStatus = '';
  try {
    const parsed = JSON.parse(errText);
    apiMessage = parsed?.error?.message || '';
    apiStatus = parsed?.error?.status || '';
  } catch {
    apiMessage = (errText || '').slice(0, 300);
  }

  let hint = '';
  if (status === 404) {
    hint = `Model "${model}" was not found for this API key/endpoint. Click "Detect Available Models" in Settings to pick an active model.`;
  } else if (status === 429) {
    hint = 'Quota exceeded or limit: 0 for this model/region. Try another model (e.g. a Flash-Lite variant), enable Auto-Failover, or check billing in Google AI Studio.';
  } else if (status === 403) {
    hint = 'Permission denied. Check API key restrictions (HTTP referrers) or ensure the Generative Language API is enabled for your key.';
  } else if (status === 400) {
    hint = 'Bad request or invalid API key. Re-copy your key from aistudio.google.com/apikey and check there are no extra spaces.';
  }

  return {
    status,
    apiStatus,
    model,
    provider: 'gemini',
    message: apiMessage || `HTTP ${status}`,
    hint
  };
}

export function extractGeminiResponseText(data) {
  if (data?.promptFeedback?.blockReason) {
    const err = new Error(`Response blocked by Gemini safety filter (${data.promptFeedback.blockReason}).`);
    err.status = 'BLOCKED';
    err.provider = 'gemini';
    throw err;
  }
  const candidate = data?.candidates?.[0];
  const parts = candidate?.content?.parts || [];
  // Filter out thinking parts (part.thought === true) so we only read the final answer
  const text = parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim();
  if (!text) {
    const finishReason = candidate?.finishReason ? ` (finishReason: ${candidate.finishReason})` : '';
    throw new Error(`Gemini returned an empty response${finishReason}.`);
  }
  return text;
}

export async function callGeminiGenerateContent({
  apiKey,
  model,
  prompt,
  systemPrompt,
  userPrompt,
  messages,
  temperature = 0.8,
  expectJson = true,
  signal,
  timeoutMs = 25000
}) {
  const cleanModel = (model || DEFAULT_GEMINI_MODEL).trim().replace(/^models\//, '');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent`;
  const generationConfig = { temperature };
  if (expectJson) {
    generationConfig.responseMimeType = 'application/json';
  }
  if (/^gemini-4/i.test(cleanModel)) {
    generationConfig.thinkingConfig = { thinkingLevel: 'low' };
  }

  const contents =
    Array.isArray(messages) && messages.length > 0
      ? messages
          .filter((m) => m && typeof m.content === 'string' && m.content.trim())
          .map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }]
          }))
      : [{ parts: [{ text: userPrompt || prompt || '' }] }];

  const body = {
    contents,
    generationConfig
  };
  if (systemPrompt) {
    body.systemInstruction = { parts: [{ text: systemPrompt }] };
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
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(body),
      signal: timeoutController.signal
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('Gemini HTTP error:', res.status, errText);
      const info = extractGeminiErrorInfo(res.status, errText, cleanModel);
      const err = new Error(info.message);
      err.status = info.status;
      err.apiStatus = info.apiStatus;
      err.hint = info.hint;
      err.model = cleanModel;
      err.provider = 'gemini';
      throw err;
    }

    const data = await res.json();
    return { data, model: cleanModel, provider: 'gemini' };
  } catch (err) {
    if (timedOut) {
      const timeoutErr = new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`);
      timeoutErr.status = 'TIMEOUT';
      timeoutErr.model = cleanModel;
      timeoutErr.provider = 'gemini';
      timeoutErr.hint = 'Check your internet connection or try a faster model like gemini-3.5-flash-lite.';
      throw timeoutErr;
    }
    if (err && !err.provider) err.provider = 'gemini';
    if (err && !err.model) err.model = cleanModel;
    throw err;
  } finally {
    clearTimeout(timerId);
    if (signal) signal.removeEventListener('abort', onExternalAbort);
  }
}

export async function fetchAvailableGeminiModels(apiKey) {
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      method: 'GET',
      headers: {
        'x-goog-api-key': apiKey
      },
      signal: controller.signal
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('Gemini ListModels HTTP error:', res.status, errText);
      const info = extractGeminiErrorInfo(res.status, errText, 'models.list');
      const err = new Error(info.message);
      err.status = info.status;
      err.apiStatus = info.apiStatus;
      err.hint = info.hint;
      err.provider = 'gemini';
      throw err;
    }

    const data = await res.json();
    const models = Array.isArray(data?.models) ? data.models : [];
    return models
      .filter(
        (m) =>
          typeof m.name === 'string' &&
          m.name.startsWith('models/gemini-') &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
      )
      .map((m) => {
        const id = m.name.replace(/^models\//, '');
        return {
          id,
          label: m.displayName ? `${m.displayName} (${id})` : id
        };
      });
  } finally {
    clearTimeout(timerId);
  }
}
