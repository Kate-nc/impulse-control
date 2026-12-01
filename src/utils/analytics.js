import { TRIGGERS } from '../data/catalog.js';

export const REGRET_OPTIONS = [
  { id: 'worth_it', label: 'Worth it', emoji: '👍' },
  { id: 'meh', label: 'Meh', emoji: '😐' },
  { id: 'regret', label: 'Regret', emoji: '😬' }
];

export function computeSkipStreak(history) {
  if (!Array.isArray(history) || history.length === 0) return 0;
  const sorted = [...history].sort((a, b) => (b.resolvedAt || 0) - (a.resolvedAt || 0));
  let streak = 0;
  for (const entry of sorted) {
    if (entry.outcome === 'skipped') streak += 1;
    else break;
  }
  return streak;
}

export function computeMonthlySpend(history, nowMs = Date.now()) {
  if (!Array.isArray(history) || history.length === 0) return 0;
  const nowDate = new Date(nowMs);
  const year = nowDate.getFullYear();
  const month = nowDate.getMonth();
  return history.reduce((sum, h) => {
    if (h.outcome !== 'bought' || !h.resolvedAt) return sum;
    const d = new Date(h.resolvedAt);
    if (d.getFullYear() === year && d.getMonth() === month) {
      return sum + (Number(h.price) || 0);
    }
    return sum;
  }, 0);
}

export function getPendingRegretCheckIns(history, nowMs = Date.now(), daysThreshold = 30) {
  if (!Array.isArray(history) || history.length === 0) return [];
  const cutoffMs = daysThreshold * 86400 * 1000;
  return history
    .filter((h) => h.outcome === 'bought' && !h.regretRating && h.resolvedAt && nowMs - h.resolvedAt >= cutoffMs)
    .sort((a, b) => (a.resolvedAt || 0) - (b.resolvedAt || 0));
}

export function computeHistoryInsights(history, category = '', nowMs = Date.now(), trigger = '') {
  const safeHistory = Array.isArray(history) ? history : [];
  const skipStreak = computeSkipStreak(safeHistory);
  const thisMonthSpent = computeMonthlySpend(safeHistory, nowMs);

  const bought = safeHistory.filter((h) => h.outcome === 'bought');
  const totalRegrets = bought.filter((h) => h.regretRating === 'regret').length;
  const categoryRegrets = category
    ? bought.filter((h) => h.category === category && h.regretRating === 'regret').map((h) => h.name)
    : [];
  const categoryWorthIts = category
    ? bought.filter((h) => h.category === category && h.regretRating === 'worth_it').map((h) => h.name)
    : [];

  // Find the trigger with the most bought/regret occurrences (or highest total count)
  let topTrigger = null;
  let triggerStats = null;
  for (const t of TRIGGERS) {
    const matching = safeHistory.filter((h) => h.trigger === t.id);
    if (matching.length === 0) continue;
    const boughtCount = matching.filter((h) => h.outcome === 'bought').length;
    const regretCount = matching.filter((h) => h.regretRating === 'regret').length;
    const score = boughtCount * 2 + regretCount * 3 + matching.length;
    const summary = {
      id: t.id,
      label: t.label,
      count: matching.length,
      boughtCount,
      regretCount,
      score
    };
    if (trigger && t.id === trigger) {
      triggerStats = summary;
    }
    if (!topTrigger || score > topTrigger.score) {
      topTrigger = summary;
    }
  }

  return {
    skipStreak,
    thisMonthSpent,
    totalRegrets,
    categoryRegrets: categoryRegrets.slice(0, 3),
    categoryWorthIts: categoryWorthIts.slice(0, 3),
    topTrigger,
    triggerStats
  };
}

export function mergeBackupData(prevState, parsed, mode, defaultSettings) {
  const mergeSettings = (base) => {
    if (!parsed.settings) return prevState.settings;
    const mergedModels = {
      ...(defaultSettings?.models || {}),
      ...(prevState.settings?.models || {}),
      ...(parsed.settings?.models || {})
    };
    if (parsed.settings?.model && !parsed.settings?.models?.gemini) {
      mergedModels.gemini = parsed.settings.model;
    }
    return {
      ...base,
      ...parsed.settings,
      models: mergedModels
    };
  };

  if (mode === 'replace') {
    return {
      ...prevState,
      inventory: Array.isArray(parsed.inventory) ? parsed.inventory : prevState.inventory,
      coolingList: Array.isArray(parsed.coolingList) ? parsed.coolingList : prevState.coolingList,
      history: Array.isArray(parsed.history) ? parsed.history : prevState.history,
      dismissedSuggestions: Array.isArray(parsed.dismissedSuggestions)
        ? parsed.dismissedSuggestions.filter((n) => typeof n === 'string' && n.trim()).map((n) => n.trim())
        : prevState.dismissedSuggestions || [],
      settings: mergeSettings({ ...defaultSettings, ...prevState.settings })
    };
  }

  const existingInvNames = new Set((prevState.inventory || []).map((i) => i.name.toLowerCase()));
  const mergedInv = [
    ...(prevState.inventory || []),
    ...(Array.isArray(parsed.inventory)
      ? parsed.inventory.filter((i) => i?.name && !existingInvNames.has(i.name.toLowerCase()))
      : [])
  ];

  const existingCoolIds = new Set((prevState.coolingList || []).map((c) => c.id));
  const mergedCool = [
    ...(prevState.coolingList || []),
    ...(Array.isArray(parsed.coolingList)
      ? parsed.coolingList.filter((c) => c?.id && !existingCoolIds.has(c.id))
      : [])
  ];

  const existingHistIds = new Set((prevState.history || []).map((h) => h.id));
  const mergedHist = [
    ...(prevState.history || []),
    ...(Array.isArray(parsed.history)
      ? parsed.history.filter((h) => h?.id && !existingHistIds.has(h.id))
      : [])
  ].sort((a, b) => (b.resolvedAt || 0) - (a.resolvedAt || 0));

  const prevDismissed = Array.isArray(prevState.dismissedSuggestions) ? prevState.dismissedSuggestions : [];
  const existingDismissedLower = new Set(prevDismissed.map((n) => n.toLowerCase()));
  const mergedDismissed = [
    ...prevDismissed,
    ...(Array.isArray(parsed.dismissedSuggestions)
      ? parsed.dismissedSuggestions
          .filter((n) => typeof n === 'string' && n.trim() && !existingDismissedLower.has(n.trim().toLowerCase()))
          .map((n) => n.trim())
      : [])
  ];

  return {
    ...prevState,
    inventory: mergedInv,
    coolingList: mergedCool,
    history: mergedHist,
    dismissedSuggestions: mergedDismissed,
    settings: mergeSettings(prevState.settings)
  };
}
