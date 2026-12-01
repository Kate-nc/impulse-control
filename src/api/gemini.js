import { DEFAULT_GEMINI_MODEL } from '../data/catalog.js';
import { formatHours, formatMoney } from '../utils/format.js';

export function parseAiJsonResponse(rawText) {
  const cleaned = rawText
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1) {
    throw new Error('No JSON object found in response');
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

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
    hint = 'Quota exceeded or limit: 0 for this model/region. Try another model (e.g. a Flash-Lite variant) or verify billing/free-tier quota in Google AI Studio.';
  } else if (status === 403) {
    hint = 'Permission denied. Check API key restrictions (HTTP referrers) or ensure the Generative Language API is enabled for your key.';
  } else if (status === 400) {
    hint = 'Bad request or invalid API key. Re-copy your key from aistudio.google.com/apikey and check there are no extra spaces.';
  }

  return {
    status,
    apiStatus,
    model,
    message: apiMessage || `HTTP ${status}`,
    hint
  };
}

export function extractGeminiResponseText(data) {
  if (data?.promptFeedback?.blockReason) {
    const err = new Error(`Response blocked by Gemini safety filter (${data.promptFeedback.blockReason}).`);
    err.status = 'BLOCKED';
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
  temperature = 0.85,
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
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig
      }),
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
      throw err;
    }

    const data = await res.json();
    return { data, model: cleanModel };
  } catch (err) {
    if (timedOut) {
      const timeoutErr = new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`);
      timeoutErr.status = 'TIMEOUT';
      timeoutErr.model = cleanModel;
      timeoutErr.hint = 'Check your internet connection or try a faster model like gemini-3.5-flash-lite.';
      throw timeoutErr;
    }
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

export function generateFallbackVerdict({
  item,
  price,
  category,
  trigger,
  hoursWorked,
  currency,
  bluntness,
  inventory,
  goalName,
  goalTarget,
  estimatedUses,
  monthlyBudget = 0,
  thisMonthSpent = 0,
  skipStreak = 0,
  categoryRegrets = []
}) {
  const sameCategoryOwned = inventory
    .filter((i) => i.category === category)
    .map((i) => i.name);

  const goalLine =
    goalName && goalTarget > 0
      ? ` That's ${((price / goalTarget) * 100).toFixed(1)}% of your "${goalName}" goal.`
      : '';
  const costPerUseLine =
    estimatedUses > 0 ? ` At ${estimatedUses} uses/year, you're paying ${formatMoney(price / estimatedUses, currency)} per use.` : '';
  const budgetRemaining = monthlyBudget > 0 ? monthlyBudget - thisMonthSpent - price : null;
  const budgetLine =
    monthlyBudget > 0
      ? budgetRemaining < 0
        ? ` Buying this pushes you ${formatMoney(Math.abs(budgetRemaining), currency)} over your ${formatMoney(monthlyBudget, currency)} monthly fun budget.`
        : ` It would leave only ${formatMoney(budgetRemaining, currency)} of your ${formatMoney(monthlyBudget, currency)} monthly fun budget.`
      : '';
  const streakLine =
    skipStreak >= 2 ? ` You're on a ${skipStreak}-impulse skip streak—don't break it now!` : '';
  const regretLine =
    categoryRegrets.length > 0
      ? ` Remember: you already regretted buying ${categoryRegrets[0]} in ${category}.`
      : '';

  const extraContext = `${goalLine}${budgetLine}${costPerUseLine}${streakLine}${regretLine}`;

  const triggerRoasts = {
    boredom: `You're not shopping because you need "${item}"—you're just bored and letting an algorithm pick your pockets for ${formatMoney(price, currency)}.${extraContext}`,
    stress: `A rough day makes ${formatMoney(price, currency)} feel like therapy, but "${item}" won't fix what stressed you out—it'll just leave you ${formatHours(hoursWorked)} of work poorer.${extraContext}`,
    fomo: `A "sale" on "${item}" isn't saving money when you weren't planning to buy it yesterday. Spending ${formatMoney(price, currency)} is still spending ${formatMoney(price, currency)}.${extraContext}`,
    aesthetic: `You're buying "${item}" for a fantasy version of your life that has infinite shelf space and zero clutter.${extraContext}`,
    problem: `Even if "${item}" solves a real annoyance, it costs ${formatHours(hoursWorked)} of your life. Prove you can't solve it with what you already own first.${extraContext}`
  };

  const headlines = {
    gentle: `Pause for a breath: is "${item}" worth ${formatHours(hoursWorked)} of work?`,
    playful: `Put the card down. "${item}" is a ${formatHours(hoursWorked)} distraction.`,
    savage: `Stop funding billionaire yachts with ${formatHours(hoursWorked)} of your life.`
  };

  const defaultSubstitutes = {
    'Kitchen & Home': ['A standard pot, pan, or jar already in your cupboard', 'Borrowing from a neighbor or family member for a week'],
    'Wardrobe & Shoes': ['Restyling two pieces already hanging in your closet', 'Giving your current go-to pair a proper clean/refresh'],
    'Beauty & Skincare': ['Finishing the half-used bottles already on your shelf first', 'Sticking to your core cleanser + moisturizer + SPF routine for 14 days'],
    'Tech & Desk': ['Free built-in software or a browser extension', 'A stack of books or cable ties already in your drawer'],
    'Books & Media': ['Checking your local library or Libby app for free', 'Finishing one book or series already in your backlog first'],
    'Hobbies & Fitness': ['Bodyweight routines or free YouTube tutorials', 'Testing the habit for 14 days using basic household gear'],
    'Home Decor': ['Rearranging what is already on your shelves for a free refresh', 'Swapping art or plants between rooms before buying anything new'],
    'Everyday Carry': ['Reorganizing the bag or pouch you already carry daily', 'Using a spare notebook or container from around the house'],
    Other: ['Checking your drawers and cupboards for an item that already does 80% of this job', 'Borrowing one before committing to owning it forever']
  };

  const substitutes =
    sameCategoryOwned.length > 0
      ? [
          `From your "What I Own" list: ${sameCategoryOwned.slice(0, 3).join(', ')} — can one of these already cover this job?`,
          ...(defaultSubstitutes[category] || defaultSubstitutes.Other).slice(0, 1)
        ]
      : defaultSubstitutes[category] || defaultSubstitutes.Other;

  const diyTips = {
    'Kitchen & Home': 'Use a basic bowl, knife, or stovetop method you already have for the next 7 days. If it genuinely slows you down every single day, revisit it later.',
    'Wardrobe & Shoes': `Shop your own wardrobe tonight: lay out 3 outfits using what you already own to scratch the "something new" itch for ${currency}0.`,
    'Beauty & Skincare': 'Do a 5-minute bathroom shelf audit and put your oldest open product front and center until you finish it.',
    'Tech & Desk': 'Spend 10 minutes decluttering your desk or home screen—it gives the exact same "fresh upgrade" dopamine hit for free.',
    'Books & Media': 'Put it on your library hold list tonight. By the time it arrives free, you will know if you actually wanted it.',
    'Hobbies & Fitness': 'Complete 3 full sessions using zero new gear first. Earn the upgrade with consistency, not a checkout button.',
    'Home Decor': 'Clear one surface completely and restyle it using items from another room—instant refresh, zero spend.',
    'Everyday Carry': 'Empty your current daily bag, wipe it down, and repack only the essentials—instant reset, zero spend.',
    Other: 'Close the browser tab, drink a glass of water, and park this on your Cooling-Off List for 72 hours.'
  };

  return {
    headline: headlines[bluntness] || headlines.playful,
    realityCheck: triggerRoasts[trigger] || triggerRoasts.boredom,
    substitutes,
    diyWorkaround: diyTips[category] || diyTips.Other,
    thirtyDayForecast: `In 30 days, "${item}" will likely be sitting in a drawer or closet corner while you wish you still had that ${formatMoney(price, currency)}.`,
    isOfflineFallback: true
  };
}
