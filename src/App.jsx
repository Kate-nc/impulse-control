import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AI_PROVIDERS,
  DEFAULT_STATE,
  STORAGE_KEY
} from './data/catalog.js';
import {
  getConfiguredProviders,
  getProviderModel,
  migrateAppState,
  resolvePrimaryProvider,
  runProviderAlternativesChat,
  runProviderInventorySuggestions,
  runProviderProfileSummary,
  runProviderRealityCheck
} from './api/aiClient.js';
import {
  generateFallbackVerdict,
  generateLocalInventorySuggestions
} from './api/fallback.js';
import {
  buildAlternativesChatMessages,
  buildInventorySuggestionMessages,
  buildProfileSummaryMessages,
  buildRealityCheckMessages,
  MAX_ALTERNATIVES_CHAT_TURNS
} from './api/prompt.js';
import { computeHistoryInsights, getActionableRegretCheckIns, getPendingRegretCheckIns, getUpcomingRegretCheckIns, mergeBackupData, REGRET_OPTIONS } from './utils/analytics.js';
import { inferCategory } from './utils/category.js';
import { downloadThirtyDayCheckInIcs, formatHours, formatMoney, normalizeSafeUrl } from './utils/format.js';
import { mergeProfiles, normalizeProfile } from './utils/profileImport.js';
import { Icon } from './components/Icon.jsx';
import { RealityCheckTab } from './components/RealityCheckTab.jsx';
import { CoolingOffTab } from './components/CoolingOffTab.jsx';
import { InventoryTab } from './components/InventoryTab.jsx';
import { PatternsTab } from './components/PatternsTab.jsx';
import { StatsTab } from './components/StatsTab.jsx';
import { SettingsTab } from './components/SettingsTab.jsx';
import { RegretCheckInModal } from './components/RegretCheckInModal.jsx';

export default function App() {
  const [state, setState] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return migrateAppState(parsed, DEFAULT_STATE);
      }
    } catch (err) {
      console.error('Failed to read localStorage:', err);
    }
    return DEFAULT_STATE;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.error('Failed to save localStorage:', err);
    }
  }, [state]);

  // Theme management
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = (e) => setSystemDark(e.matches);
    if (mq.addEventListener) mq.addEventListener('change', listener);
    else mq.addListener(listener);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', listener);
      else mq.removeListener(listener);
    };
  }, []);

  const isDark = state.settings.theme === 'dark' || (state.settings.theme === 'system' && systemDark);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', isDark ? '#0F1713' : '#E6EDE3');
  }, [isDark]);

  // Navigation, Toast, Clock
  const [activeTab, setActiveTab] = useState('check');
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const [now, setNow] = useState(Date.now());

  // Reality Check form & verdict state (kept at App level so switching tabs doesn't wipe drafts)
  const [itemName, setItemName] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemCategory, setItemCategory] = useState('');
  const [categoryPickedManually, setCategoryPickedManually] = useState(false);
  const [itemTrigger, setItemTrigger] = useState('');
  const [formErrors, setFormErrors] = useState({ category: '', trigger: '' });
  const [itemNote, setItemNote] = useState('');
  const [itemUrl, setItemUrl] = useState('');
  const [itemUsesPerYear, setItemUsesPerYear] = useState('');
  const [checkStep, setCheckStep] = useState(1);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [verdict, setVerdict] = useState(null);
  const [stashedVerdict, setStashedVerdict] = useState(null);
  const [keptMoment, setKeptMoment] = useState(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const keptMomentTimerRef = useRef(null);
  const verdictRef = useRef(null);
  const abortControllerRef = useRef(null);

  const dismissKeptMoment = () => {
    if (keptMomentTimerRef.current) {
      clearTimeout(keptMomentTimerRef.current);
      keptMomentTimerRef.current = null;
    }
    setKeptMoment(null);
  };

  useEffect(() => {
    return () => {
      if (keptMomentTimerRef.current) clearTimeout(keptMomentTimerRef.current);
    };
  }, []);

  // Alternatives Deep-Dive follow-up chat state (lifted so tab switches preserve conversation)
  const [alternativesChat, setAlternativesChat] = useState({ messages: [], isLoading: false, error: '' });
  const alternativesAbortRef = useRef(null);

  // 30-Day Accountability Modal & Post-Purchase Reminder Strip
  const [checkInModalState, setCheckInModalState] = useState(null);
  const [queuedRealityCheck, setQueuedRealityCheck] = useState(null);
  const [recentPurchaseBanner, setRecentPurchaseBanner] = useState(null);

  // Patterns AI summary synthesis state
  const [isSynthesizingSummary, setIsSynthesizingSummary] = useState(false);
  const summaryAbortRef = useRef(null);

  // Likely-Also-Owned suggestions state (kept at App level so tab switches preserve AI results)
  const [suggestionsBatch, setSuggestionsBatch] = useState(null);
  const [isRefreshingSuggestions, setIsRefreshingSuggestions] = useState(false);
  const suggestionsAbortRef = useRef(null);
  const seenSuggestionNamesRef = useRef([]);
  const localRefreshSeedRef = useRef(0);

  const configuredProviders = useMemo(() => getConfiguredProviders(state.apiKeys), [state.apiKeys]);
  const primaryProviderId = resolvePrimaryProvider(state.settings, state.apiKeys);
  const hasAnyApiKey = configuredProviders.length > 0;
  const activeProviderMeta = primaryProviderId ? AI_PROVIDERS[primaryProviderId] : null;
  const activeModel = primaryProviderId ? getProviderModel(state.settings, primaryProviderId) : '';
  const hourlyWage = Math.max(1, parseFloat(state.settings.hourlyWage) || 20);
  const goalName = (state.settings.goalName || '').trim();
  const goalTarget = Math.max(0, parseFloat(state.settings.goalTarget) || 0);
  const monthlyBudget = Math.max(0, parseFloat(state.settings.monthlyBudget) || 0);
  const userProfile = useMemo(() => normalizeProfile(state.profile), [state.profile]);

  const historyInsights = useMemo(
    () => computeHistoryInsights(state.history, itemCategory, now, itemTrigger),
    [state.history, itemCategory, now, itemTrigger]
  );

  const pendingRegretCheckIns = useMemo(
    () => getPendingRegretCheckIns(state.history, now, 30),
    [state.history, now]
  );

  const actionableRegretCheckIns = useMemo(
    () => getActionableRegretCheckIns(state.history, now, 30),
    [state.history, now]
  );

  const upcomingRegretCheckIns = useMemo(
    () => getUpcomingRegretCheckIns(state.history, now, 30),
    [state.history, now]
  );

  // 1s clock while viewing active Cooling-Off timers; 30s clock otherwise so monthly budget & 30-day check-ins stay fresh
  useEffect(() => {
    setNow(Date.now());
    const intervalMs = activeTab === 'cooling' && state.coolingList.length > 0 ? 1000 : 30000;
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [activeTab, state.coolingList.length]);

  const showToast = (msg, tone = 'dark', action = null) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ msg, tone, action });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, action ? 7500 : 3500);
  };

  const sortedCoolingList = useMemo(() => {
    return [...state.coolingList].sort((a, b) => {
      const aReady = a.endsAt <= now;
      const bReady = b.endsAt <= now;
      if (aReady !== bReady) return aReady ? -1 : 1;
      return a.endsAt - b.endsAt;
    });
  }, [state.coolingList, now]);

  const readyCoolingCount = useMemo(
    () => state.coolingList.filter((c) => c.endsAt <= now).length,
    [state.coolingList, now]
  );

  const allTimeSaved = useMemo(
    () =>
      state.history
        .filter((h) => !h.isBaselineSeed && h.outcome === 'skipped')
        .reduce((sum, h) => sum + (h.price || 0), 0),
    [state.history]
  );

  const buildCurrentSnapshot = () => {
    const price = Math.max(0, parseFloat(itemPrice) || 0);
    return {
      name: itemName.trim(),
      price,
      category: itemCategory,
      trigger: itemTrigger,
      note: itemNote.trim(),
      url: normalizeSafeUrl(itemUrl),
      estimatedUses: Math.max(0, parseInt(itemUsesPerYear, 10) || 0),
      hoursWorked: price / hourlyWage,
      currency: state.settings.currency
    };
  };

  const resetAlternativesChat = () => {
    if (alternativesAbortRef.current) {
      alternativesAbortRef.current.abort();
      alternativesAbortRef.current = null;
    }
    setAlternativesChat({ messages: [], isLoading: false, error: '' });
  };

  const cancelAlternativesChat = () => {
    if (alternativesAbortRef.current) {
      alternativesAbortRef.current.abort();
      alternativesAbortRef.current = null;
    }
    setAlternativesChat((prev) => {
      const trimmed =
        prev.isLoading && prev.messages.length > 0 && prev.messages[prev.messages.length - 1].role === 'user'
          ? prev.messages.slice(0, -1)
          : prev.messages;
      return { ...prev, messages: trimmed, isLoading: false, error: '' };
    });
  };

  const sendAlternativesChatMessage = async (userText, { isRetry = false } = {}) => {
    const cleaned = String(userText || '').trim();
    if ((!isRetry && !cleaned) || !verdict?.snapshot || !hasAnyApiKey) return;

    const completedTurns = alternativesChat.messages.filter((m) => m.role === 'assistant').length;
    if (completedTurns >= MAX_ALTERNATIVES_CHAT_TURNS) return;

    if (alternativesAbortRef.current) alternativesAbortRef.current.abort();
    const controller = new AbortController();
    alternativesAbortRef.current = controller;

    const nextMessages = isRetry
      ? [...alternativesChat.messages]
      : [...alternativesChat.messages, { role: 'user', content: cleaned }];
    if (nextMessages.length === 0) return;
    setAlternativesChat({ messages: nextMessages, isLoading: true, error: '' });

    const chatMessages = buildAlternativesChatMessages({
      snapshot: verdict.snapshot,
      verdict,
      inventory: state.inventory,
      profile: userProfile,
      bluntness: state.settings.bluntness,
      conversation: nextMessages
    });

    try {
      const result = await runProviderAlternativesChat({
        apiKeys: state.apiKeys,
        settings: state.settings,
        chatMessages,
        inventory: state.inventory,
        signal: controller.signal
      });

      if (controller.signal.aborted) return;

      if (result.ok && result.response) {
        setAlternativesChat({
          messages: [
            ...nextMessages,
            {
              role: 'assistant',
              content: result.response.reply,
              actionableStep: result.response.actionableStep,
              suggestedOwnedItems: result.response.suggestedOwnedItems,
              nudgeBack: result.response.nudgeBack
            }
          ],
          isLoading: false,
          error: ''
        });
        if (result.failedOverFrom) {
          const usedMeta = AI_PROVIDERS[result.providerUsed];
          showToast(
            `Primary model unavailable — continued with ${usedMeta?.shortName || result.providerUsed}.`,
            'dark'
          );
        }
      } else {
        setAlternativesChat({
          messages: nextMessages,
          isLoading: false,
          error: result.error?.message || 'Could not reach AI provider for follow-up.'
        });
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setAlternativesChat({
        messages: nextMessages,
        isLoading: false,
        error: err?.message || 'Could not reach AI provider for follow-up.'
      });
    } finally {
      if (alternativesAbortRef.current === controller) alternativesAbortRef.current = null;
    }
  };

  const handleItemNameChange = (nextName) => {
    setItemName(nextName);
    if (!categoryPickedManually) {
      const suggested = inferCategory(nextName);
      setItemCategory(suggested);
      if (suggested) {
        setFormErrors((prev) => (prev.category ? { ...prev, category: '' } : prev));
      }
    }
  };

  const handleSelectCategory = (cat) => {
    setItemCategory(cat);
    setCategoryPickedManually(true);
    setFormErrors((prev) => (prev.category ? { ...prev, category: '' } : prev));
  };

  const handleSelectTrigger = (triggerId) => {
    setItemTrigger(triggerId);
    setFormErrors((prev) => (prev.trigger ? { ...prev, trigger: '' } : prev));
  };

  const clearCheckForm = () => {
    setVerdict(null);
    setStashedVerdict(null);
    resetAlternativesChat();
    setItemName('');
    setItemPrice('');
    setItemCategory('');
    setCategoryPickedManually(false);
    setItemTrigger('');
    setFormErrors({ category: '', trigger: '' });
    setItemNote('');
    setItemUrl('');
    setItemUsesPerYear('');
    setCheckStep(1);
  };

  const runRealityCheck = async (snapshot) => {
    if (!snapshot.name) {
      showToast('Type what you want to buy first!', 'rose');
      return;
    }
    if (snapshot.price <= 0) {
      showToast('Enter a valid price above 0.', 'rose');
      return;
    }

    if (abortControllerRef.current) abortControllerRef.current.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    dismissKeptMoment();
    setIsAnalyzing(true);
    setVerdict(null);
    setStashedVerdict(null);
    resetAlternativesChat();

    const effectiveTone = state.settings.bluntness;

    const scrollToVerdict = () => {
      setTimeout(() => {
        const reduceMotion =
          typeof window !== 'undefined' &&
          window.matchMedia &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      }, 60);
    };

    const insightsForCheck = computeHistoryInsights(
      state.history,
      snapshot.category,
      Date.now(),
      snapshot.trigger
    );

    const buildLocalFallback = () =>
      generateFallbackVerdict({
        item: snapshot.name,
        price: snapshot.price,
        category: snapshot.category,
        trigger: snapshot.trigger,
        note: snapshot.note,
        url: snapshot.url,
        hoursWorked: snapshot.hoursWorked,
        currency: snapshot.currency,
        bluntness: effectiveTone,
        inventory: state.inventory,
        coolingList: state.coolingList,
        goalName,
        goalTarget,
        estimatedUses: snapshot.estimatedUses,
        monthlyBudget,
        thisMonthSpent: insightsForCheck.thisMonthSpent,
        skipStreak: insightsForCheck.skipStreak,
        categoryRegrets: insightsForCheck.categoryRegrets,
        categoryWorthIts: insightsForCheck.categoryWorthIts,
        categoryRegretDetails: insightsForCheck.categoryRegretDetails,
        topRegretReasons: insightsForCheck.topRegretReasons,
        profile: userProfile
      });

    if (!hasAnyApiKey) {
      await new Promise((r) => setTimeout(r, 320));
      if (controller.signal.aborted) return;
      const fallback = buildLocalFallback();
      setVerdict({ ...fallback, snapshot, toneUsed: effectiveTone });
      setIsAnalyzing(false);
      scrollToVerdict();
      return;
    }

    const promptMessages = buildRealityCheckMessages({
      snapshot,
      hourlyWage,
      bluntness: effectiveTone,
      inventory: state.inventory,
      coolingList: state.coolingList,
      goalName,
      goalTarget,
      monthlyBudget,
      insights: insightsForCheck,
      profile: userProfile
    });

    try {
      const result = await runProviderRealityCheck({
        apiKeys: state.apiKeys,
        settings: state.settings,
        promptMessages,
        snapshot,
        inventory: state.inventory,
        signal: controller.signal
      });

      if (result.ok) {
        setVerdict({
          ...result.verdict,
          isOfflineFallback: false,
          providerUsed: result.providerUsed,
          modelUsed: result.modelUsed,
          failedOverFrom: result.failedOverFrom,
          toneUsed: effectiveTone,
          snapshot
        });
        if (result.failedOverFrom) {
          const usedMeta = AI_PROVIDERS[result.providerUsed];
          showToast(
            `Primary model unavailable — auto-switched to ${usedMeta?.shortName || result.providerUsed} (${result.modelUsed}).`,
            'dark'
          );
        }
        scrollToVerdict();
        return;
      }

      const err = result.error || new Error('All configured AI providers failed.');
      console.error('AI request failed, falling back to local engine:', err, result.attempts);
      const fallback = buildLocalFallback();
      const failedProviderId = err.provider || primaryProviderId;
      const failedProviderName = AI_PROVIDERS[failedProviderId]?.name || 'AI Provider';
      const extraAttemptsNote =
        result.attempts && result.attempts.length > 1
          ? ` Tried ${result.attempts.length} model/provider attempt${result.attempts.length === 1 ? '' : 's'} before falling back.`
          : '';
      setVerdict({
        ...fallback,
        snapshot,
        toneUsed: effectiveTone,
        apiError: {
          provider: failedProviderId,
          providerName: failedProviderName,
          status: err.status || null,
          apiStatus: err.apiStatus || '',
          model: err.model || activeModel,
          message: err.message || 'Unknown error',
          hint: `${err.hint || 'Open Settings and click "Test Connection" to inspect the API response.'}${extraAttemptsNote}`
        }
      });
      const statusLabel = err.status ? `HTTP ${err.status}` : 'Error';
      showToast(`${failedProviderName} failed (${statusLabel}) — used the built-in coach.`, 'rose');
      scrollToVerdict();
    } catch (err) {
      if (err?.name === 'AbortError') {
        showToast('Check cancelled.', 'dark');
        return;
      }
      console.error('Unexpected AI error, falling back to local engine:', err);
      const fallback = buildLocalFallback();
      setVerdict({
        ...fallback,
        snapshot,
        toneUsed: effectiveTone,
        apiError: {
          provider: primaryProviderId,
          providerName: activeProviderMeta?.name || 'AI Provider',
          status: err?.status || null,
          apiStatus: err?.apiStatus || '',
          model: err?.model || activeModel,
          message: err?.message || 'Unknown error',
          hint: err?.hint || 'Open Settings and click "Test Connection" to inspect the API response.'
        }
      });
      showToast('AI check failed — used the built-in coach.', 'rose');
      scrollToVerdict();
    } finally {
      if (abortControllerRef.current === controller) abortControllerRef.current = null;
      setIsAnalyzing(false);
    }
  };

  const addInventoryItem = (name, category) => {
    const trimmed = name.trim();
    if (!trimmed) return false;
    const lower = trimmed.toLowerCase();
    const exists = state.inventory.some((i) => i.name.toLowerCase() === lower);
    if (exists) {
      showToast(`"${trimmed}" is already in Owned.`, 'dark');
      return false;
    }
    setState((prev) => ({
      ...prev,
      inventory: [
        {
          id: 'inv-' + Date.now() + Math.random().toString(36).slice(2, 6),
          name: trimmed,
          category: category || 'Other',
          addedAt: Date.now()
        },
        ...prev.inventory
      ],
      dismissedSuggestions: (prev.dismissedSuggestions || []).filter((n) => n.toLowerCase() !== lower)
    }));
    showToast(`Added "${trimmed}"`, 'emerald');
    return true;
  };

  const editInventoryItem = (id, patch) => {
    const trimmed = (patch.name || '').trim();
    if (!trimmed) return false;
    const duplicate = state.inventory.some(
      (i) => i.id !== id && i.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      showToast(`"${trimmed}" is already in Owned.`, 'rose');
      return false;
    }
    setState((prev) => ({
      ...prev,
      inventory: prev.inventory.map((i) =>
        i.id === id ? { ...i, name: trimmed, category: patch.category || i.category } : i
      )
    }));
    showToast(`Updated "${trimmed}"`, 'emerald');
    return true;
  };

  const removeInventoryItem = (item) => {
    setState((prev) => ({
      ...prev,
      inventory: prev.inventory.filter((i) => i.id !== item.id)
    }));
    showToast(`Removed "${item.name}".`, 'dark', {
      label: 'Undo',
      onClick: () => {
        setState((prev) => ({ ...prev, inventory: [item, ...prev.inventory] }));
      }
    });
  };

  const dismissedSuggestions = useMemo(
    () => (Array.isArray(state.dismissedSuggestions) ? state.dismissedSuggestions : []),
    [state.dismissedSuggestions]
  );

  const displayedInventorySuggestions = useMemo(() => {
    if (state.inventory.length === 0) return [];
    const ownedSet = new Set(state.inventory.map((i) => i.name.trim().toLowerCase()));
    const dismissedSet = new Set(dismissedSuggestions.map((n) => n.trim().toLowerCase()));

    if (suggestionsBatch && Array.isArray(suggestionsBatch.items)) {
      return suggestionsBatch.items.filter((sug) => {
        const key = sug.name.trim().toLowerCase();
        return !ownedSet.has(key) && !dismissedSet.has(key);
      });
    }

    return generateLocalInventorySuggestions({
      inventory: state.inventory,
      dismissedNames: dismissedSuggestions,
      limit: 6,
      seed: 0
    });
  }, [state.inventory, dismissedSuggestions, suggestionsBatch]);

  const dismissInventorySuggestion = (name) => {
    const trimmed = String(name || '').trim();
    if (!trimmed) return;
    const lower = trimmed.toLowerCase();

    setState((prev) => {
      const prevDismissed = Array.isArray(prev.dismissedSuggestions) ? prev.dismissedSuggestions : [];
      if (prevDismissed.some((n) => n.toLowerCase() === lower)) return prev;
      return {
        ...prev,
        dismissedSuggestions: [trimmed, ...prevDismissed].slice(0, 200)
      };
    });

    showToast(`Dismissed "${trimmed}".`, 'dark', {
      label: 'Undo',
      onClick: () => {
        setState((prev) => ({
          ...prev,
          dismissedSuggestions: (prev.dismissedSuggestions || []).filter((n) => n.toLowerCase() !== lower)
        }));
      }
    });
  };

  const resetDismissedSuggestions = () => {
    setState((prev) => ({ ...prev, dismissedSuggestions: [] }));
    seenSuggestionNamesRef.current = [];
    localRefreshSeedRef.current = 0;
    setSuggestionsBatch(null);
    showToast('Dismissed suggestions cleared.', 'dark');
  };

  const refreshInventorySuggestions = async () => {
    if (state.inventory.length === 0) {
      showToast('Add at least one item you own first so suggestions can match your stuff.', 'dark');
      return;
    }

    if (suggestionsAbortRef.current) {
      suggestionsAbortRef.current.abort();
    }

    const recordShown = (names) => {
      const merged = [...seenSuggestionNamesRef.current];
      const existing = new Set(merged.map((n) => n.toLowerCase()));
      for (const n of names) {
        const cleaned = String(n || '').trim();
        if (cleaned && !existing.has(cleaned.toLowerCase())) {
          existing.add(cleaned.toLowerCase());
          merged.push(cleaned);
        }
      }
      seenSuggestionNamesRef.current = merged.slice(-60);
      return seenSuggestionNamesRef.current;
    };

    const excludeNames = recordShown(displayedInventorySuggestions.map((s) => s.name));

    const applyLocalRefresh = () => {
      localRefreshSeedRef.current += 1;
      const nextSeed = localRefreshSeedRef.current;
      const nextItems = generateLocalInventorySuggestions({
        inventory: state.inventory,
        dismissedNames: dismissedSuggestions,
        excludeNames,
        limit: 6,
        seed: nextSeed
      });
      const prevSet = new Set(excludeNames.map((n) => n.toLowerCase()));
      const wrappedAround = nextItems.length > 0 && nextItems.every((s) => prevSet.has(s.name.toLowerCase()));
      if (wrappedAround) {
        seenSuggestionNamesRef.current = nextItems.map((s) => s.name);
      } else {
        recordShown(nextItems.map((s) => s.name));
      }
      setSuggestionsBatch({
        items: nextItems,
        source: 'local',
        providerUsed: null,
        modelUsed: null
      });
      return nextItems;
    };

    if (!hasAnyApiKey) {
      applyLocalRefresh();
      return;
    }

    const controller = new AbortController();
    suggestionsAbortRef.current = controller;
    setIsRefreshingSuggestions(true);

    const promptMessages = buildInventorySuggestionMessages({
      inventory: state.inventory,
      dismissedNames: dismissedSuggestions,
      excludeNames,
      count: 6
    });

    try {
      const result = await runProviderInventorySuggestions({
        apiKeys: state.apiKeys,
        settings: state.settings,
        promptMessages,
        inventory: state.inventory,
        dismissedNames: [...dismissedSuggestions, ...excludeNames],
        limit: 6,
        signal: controller.signal
      });

      if (result.ok) {
        recordShown(result.suggestions.map((s) => s.name));
        setSuggestionsBatch({
          items: result.suggestions,
          source: 'ai',
          providerUsed: result.providerUsed,
          modelUsed: result.modelUsed
        });
        if (result.failedOverFrom) {
          const usedMeta = AI_PROVIDERS[result.providerUsed];
          showToast(
            `Primary model unavailable — refreshed with ${usedMeta?.shortName || result.providerUsed}.`,
            'dark'
          );
        }
        return;
      }

      const err = result.error;
      const failedProviderId = err?.provider || primaryProviderId;
      const failedProviderName = AI_PROVIDERS[failedProviderId]?.name || 'AI Provider';
      const statusLabel = err?.status ? `HTTP ${err.status}` : 'Error';
      console.error('AI inventory suggestions failed, using offline fallback:', err, result.attempts);
      applyLocalRefresh();
      showToast(`${failedProviderName} failed (${statusLabel}) — refreshed with built-in suggestions.`, 'rose');
    } catch (err) {
      if (err?.name === 'AbortError') return;
      console.error('Unexpected AI inventory suggestion error:', err);
      applyLocalRefresh();
      showToast('AI refresh failed — used built-in suggestions.', 'rose');
    } finally {
      if (suggestionsAbortRef.current === controller) suggestionsAbortRef.current = null;
      setIsRefreshingSuggestions(false);
    }
  };

  const parkInCoolingList = (durationHours, useFormDirectly = false) => {
    const snap = !useFormDirectly && verdict?.snapshot ? verdict.snapshot : buildCurrentSnapshot();
    if (!snap.name || snap.price <= 0) {
      showToast('Enter an item name and price first.', 'rose');
      return;
    }
    // Quick wait allows saving without forcing category/trigger selection first;
    // fall back to the inferred category (else 'Other') and 'boredom' only at save time, never as a visible pre-selection.
    const resolvedCategory = snap.category || inferCategory(snap.name) || 'Other';
    const resolvedTrigger = snap.trigger || 'boredom';
    const addedAt = Date.now();
    const newEntry = {
      id: 'cool-' + addedAt + '-' + Math.random().toString(36).slice(2, 5),
      name: snap.name,
      price: snap.price,
      category: resolvedCategory,
      trigger: resolvedTrigger,
      note: snap.note || '',
      url: snap.url || '',
      estimatedUses: snap.estimatedUses || 0,
      hoursWorked: snap.hoursWorked,
      durationHours,
      addedAt,
      endsAt: addedAt + durationHours * 3600 * 1000,
      verdictSummary:
        !useFormDirectly && verdict
          ? {
              verdictTier: verdict.verdictTier || 'pause',
              headline: verdict.headline,
              realityCheck: verdict.realityCheck,
              triggerAction: verdict.triggerAction || '',
              deepDiveNote:
                [...alternativesChat.messages]
                  .reverse()
                  .find((m) => m.role === 'assistant' && m.actionableStep)?.actionableStep || '',
              ownedMatches: Array.isArray(verdict.ownedMatches) ? verdict.ownedMatches : [],
              thirtyDayForecast: verdict.thirtyDayForecast
            }
          : null
    };
    setState((prev) => ({ ...prev, coolingList: [newEntry, ...prev.coolingList] }));
    clearCheckForm();
    setActiveTab('cooling');
    const waitLabel = durationHours === 168 ? '7 days' : durationHours === 72 ? '3 days' : `${durationHours}h`;
    showToast(`Added to Waiting for ${waitLabel}!`, 'emerald');
  };

  const discardCoolingItem = (item) => {
    setState((prev) => ({
      ...prev,
      coolingList: prev.coolingList.filter((c) => c.id !== item.id)
    }));
    showToast(`Removed "${item.name}" from Waiting.`, 'dark', {
      label: 'Undo',
      onClick: () => {
        setState((prev) => ({ ...prev, coolingList: [item, ...prev.coolingList] }));
      }
    });
  };

  const handleSubmitRealityCheck = (snapshot) => {
    if (!snapshot.name) {
      setCheckStep(1);
      showToast('Type what you want to buy first!', 'rose');
      return;
    }
    if (snapshot.price <= 0) {
      setCheckStep(1);
      showToast('Enter a valid price above 0.', 'rose');
      return;
    }
    const missingCategory = !snapshot.category;
    const missingTrigger = !snapshot.trigger;
    if (missingCategory || missingTrigger) {
      setCheckStep(2);
      setFormErrors({
        category: missingCategory ? 'Pick the closest category' : '',
        trigger: missingTrigger ? "Be honest: what's behind this one?" : ''
      });
      return;
    }
    setFormErrors({ category: '', trigger: '' });
    const overdue = getActionableRegretCheckIns(state.history, Date.now(), 30);
    if (overdue.length > 0) {
      setCheckInModalState({
        entryId: overdue[0].id,
        queueIds: overdue.map((item) => item.id),
        isGate: true,
        pendingSnapshot: snapshot
      });
      return;
    }
    runRealityCheck(snapshot);
  };

  const logDecision = (outcome, itemObj = null) => {
    const target = itemObj || verdict?.snapshot || buildCurrentSnapshot();
    if (!target.name) return;

    const verdictSource = itemObj ? itemObj.verdictSummary : verdict;
    const record = {
      id: 'hist-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
      name: target.name,
      price: target.price,
      category: target.category,
      trigger: target.trigger,
      hoursWorked: target.hoursWorked,
      note: target.note || '',
      estimatedUses: Number(target.estimatedUses) || 0,
      verdictHeadline: verdictSource?.headline || '',
      thirtyDayForecast: verdictSource?.thirtyDayForecast || '',
      outcome,
      resolvedAt: Date.now()
    };

    setState((prev) => ({
      ...prev,
      history: [record, ...prev.history],
      coolingList: itemObj ? prev.coolingList.filter((c) => c.id !== itemObj.id) : prev.coolingList
    }));

    if (!itemObj) clearCheckForm();

    if (outcome === 'skipped') {
      if (!itemObj) {
        if (keptMomentTimerRef.current) clearTimeout(keptMomentTimerRef.current);
        const keptMoney = formatMoney(target.price, state.settings.currency);
        const keptTime = formatHours(target.hoursWorked);
        setLiveAnnouncement(`Passed on ${target.name}. Kept ${keptMoney}, ${keptTime} of your working life.`);
        setKeptMoment({
          price: target.price,
          hoursWorked: target.hoursWorked,
          currency: state.settings.currency,
          name: target.name
        });
        keptMomentTimerRef.current = setTimeout(() => {
          setKeptMoment(null);
          keptMomentTimerRef.current = null;
        }, 1600);
      } else {
        showToast(`Nice! You kept ${formatMoney(target.price, state.settings.currency)}!`, 'emerald');
      }
    } else {
      setRecentPurchaseBanner(record);
      const alreadyOwned = state.inventory.some((i) => i.name.toLowerCase() === target.name.toLowerCase());
      showToast(
        `Logged "${target.name}" — 30-day check-in set.`,
        'dark',
        alreadyOwned
          ? null
          : {
              label: '+ Add to Owned',
              onClick: () => addInventoryItem(target.name, target.category)
            }
      );
    }
  };

  const deleteHistoryItem = (entry) => {
    setState((prev) => ({
      ...prev,
      history: prev.history.filter((h) => h.id !== entry.id)
    }));
    showToast(`Deleted "${entry.name}" from log.`, 'dark', {
      label: 'Undo',
      onClick: () => {
        setState((prev) => ({
          ...prev,
          history: [entry, ...prev.history].sort((a, b) => (b.resolvedAt || 0) - (a.resolvedAt || 0))
        }));
      }
    });
  };

  const openCheckInModal = (entry) => {
    if (!entry?.id) return;
    setCheckInModalState({
      entryId: entry.id,
      queueIds: [entry.id],
      isGate: false,
      pendingSnapshot: null
    });
  };

  const saveStructuredCheckIn = (entryId, payload) => {
    const rating = payload?.regretRating || null;
    setState((prev) => ({
      ...prev,
      history: prev.history.map((h) =>
        h.id === entryId
          ? {
              ...h,
              regretRating: rating,
              regretRatedAt: rating ? Date.now() : null,
              checkInUsage: payload?.checkInUsage || '',
              checkInReasons: Array.isArray(payload?.checkInReasons) ? payload.checkInReasons : [],
              checkInNote: typeof payload?.checkInNote === 'string' ? payload.checkInNote : '',
              checkInDebrief: payload?.checkInDebrief ?? h.checkInDebrief ?? null,
              checkInSnoozedUntil: null
            }
          : h
      )
    }));

    if (rating) {
      const opt = REGRET_OPTIONS.find((r) => r.id === rating);
      showToast(`Check-in saved (${opt ? opt.label : rating}) — future checks updated!`, 'emerald');
    }

    const currentModal = checkInModalState;
    if (currentModal?.isGate) {
      const idx = currentModal.queueIds.indexOf(entryId);
      const nextId = idx >= 0 ? currentModal.queueIds[idx + 1] : null;
      if (nextId) {
        setCheckInModalState({ ...currentModal, entryId: nextId });
        return;
      }
      const pendingSnap = currentModal.pendingSnapshot;
      setCheckInModalState(null);
      if (pendingSnap) {
        setQueuedRealityCheck(pendingSnap);
      }
      return;
    }

    setCheckInModalState(null);
  };

  const snoozeGateCheckIns = () => {
    const currentModal = checkInModalState;
    if (!currentModal) return;
    const snoozeUntil = Date.now() + 24 * 3600 * 1000;
    const snoozedSet = new Set(currentModal.queueIds || []);
    setState((prev) => ({
      ...prev,
      history: prev.history.map((h) =>
        snoozedSet.has(h.id) ? { ...h, checkInSnoozedUntil: snoozeUntil } : h
      )
    }));
    const pendingSnap = currentModal.pendingSnapshot;
    setCheckInModalState(null);
    showToast('Snoozed overdue 30-day check-ins for 24h.', 'dark');
    if (pendingSnap) {
      setQueuedRealityCheck(pendingSnap);
    }
  };

  // Run queued post-gate Reality Check after React commits the updated history & profile state
  useEffect(() => {
    if (!queuedRealityCheck) return;
    const snap = queuedRealityCheck;
    setQueuedRealityCheck(null);
    runRealityCheck(snap);
  }, [queuedRealityCheck]);

  // Patterns / Profile handlers
  const updateProfile = (patch) => {
    setState((prev) => ({
      ...prev,
      profile: {
        ...normalizeProfile(prev.profile),
        ...patch,
        updatedAt: Date.now()
      }
    }));
  };

  const toggleProfileListItem = (field, value) => {
    const cleaned = String(value || '').trim();
    if (!cleaned) return;
    const lower = cleaned.toLowerCase();
    setState((prev) => {
      const current = normalizeProfile(prev.profile);
      const list = Array.isArray(current[field]) ? current[field] : [];
      const exists = list.some((item) => item.toLowerCase() === lower);
      const nextList = exists ? list.filter((item) => item.toLowerCase() !== lower) : [...list, cleaned];
      return {
        ...prev,
        profile: { ...current, [field]: nextList, updatedAt: Date.now() }
      };
    });
  };

  const addProfileListItem = (field, value) => {
    const cleaned = String(value || '').trim();
    if (!cleaned) return;
    const lower = cleaned.toLowerCase();
    const existingList = Array.isArray(userProfile[field]) ? userProfile[field] : [];
    if (existingList.some((item) => item.toLowerCase() === lower)) {
      showToast(`"${cleaned}" is already in Patterns.`, 'dark');
      return;
    }
    setState((prev) => {
      const current = normalizeProfile(prev.profile);
      const list = Array.isArray(current[field]) ? current[field] : [];
      if (list.some((item) => item.toLowerCase() === lower)) return prev;
      return {
        ...prev,
        profile: { ...current, [field]: [...list, cleaned], updatedAt: Date.now() }
      };
    });
    showToast(`Added "${cleaned}" to Patterns.`, 'emerald');
  };

  const removeProfileListItem = (field, value) => {
    const lower = String(value || '').trim().toLowerCase();
    setState((prev) => {
      const current = normalizeProfile(prev.profile);
      const list = Array.isArray(current[field]) ? current[field] : [];
      return {
        ...prev,
        profile: {
          ...current,
          [field]: list.filter((item) => item.toLowerCase() !== lower),
          updatedAt: Date.now()
        }
      };
    });
  };

  const addProfileTakeaway = (text, sourceItemName = '') => {
    const cleaned = String(text || '').trim();
    if (!cleaned) return;
    const lower = cleaned.toLowerCase();
    if (userProfile.learnedTakeaways.some((t) => t.text.toLowerCase() === lower)) {
      showToast('That lesson is already saved in Patterns.', 'dark');
      return;
    }
    setState((prev) => {
      const current = normalizeProfile(prev.profile);
      if (current.learnedTakeaways.some((t) => t.text.toLowerCase() === lower)) return prev;
      const nextItem = {
        id: 'tk-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
        text: cleaned,
        sourceItemName: String(sourceItemName || '').trim(),
        createdAt: Date.now()
      };
      return {
        ...prev,
        profile: {
          ...current,
          learnedTakeaways: [nextItem, ...current.learnedTakeaways].slice(0, 25),
          updatedAt: Date.now()
        }
      };
    });
    showToast('Lesson saved to Patterns!', 'emerald');
  };

  const removeProfileTakeaway = (id) => {
    setState((prev) => {
      const current = normalizeProfile(prev.profile);
      return {
        ...prev,
        profile: {
          ...current,
          learnedTakeaways: current.learnedTakeaways.filter((t) => t.id !== id),
          updatedAt: Date.now()
        }
      };
    });
  };

  const saveDebriefTakeaway = ({ takeaway, rule, regretPattern, sourceItemName }) => {
    setState((prev) => {
      const current = normalizeProfile(prev.profile);
      let nextTakeaways = current.learnedTakeaways;
      const cleanedTk = String(takeaway || '').trim();
      if (cleanedTk && !nextTakeaways.some((t) => t.text.toLowerCase() === cleanedTk.toLowerCase())) {
        nextTakeaways = [
          {
            id: 'tk-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
            text: cleanedTk,
            sourceItemName: String(sourceItemName || '').trim(),
            createdAt: Date.now()
          },
          ...nextTakeaways
        ].slice(0, 25);
      }

      let nextRules = current.personalRules;
      const cleanedRule = String(rule || '').trim();
      if (cleanedRule && !nextRules.some((r) => r.toLowerCase() === cleanedRule.toLowerCase())) {
        nextRules = [...nextRules, cleanedRule];
      }

      let nextPatterns = current.regretPatterns;
      const cleanedPattern = String(regretPattern || '').trim();
      if (cleanedPattern && !nextPatterns.some((p) => p.toLowerCase() === cleanedPattern.toLowerCase())) {
        nextPatterns = [...nextPatterns, cleanedPattern];
      }

      return {
        ...prev,
        profile: {
          ...current,
          learnedTakeaways: nextTakeaways,
          personalRules: nextRules,
          regretPatterns: nextPatterns,
          updatedAt: Date.now()
        }
      };
    });
    showToast('Debrief lesson added to Patterns!', 'emerald');
  };

  const applyExternalProfileImport = ({ profile: incomingProfile, pastPurchases = [], mode = 'merge' }) => {
    const existingBaselineKeys = new Set(
      state.history
        .filter((h) => h.isBaselineSeed)
        .map((h) => `${h.name.toLowerCase()}|${h.category}`)
    );
    const freshSeeds = Array.isArray(pastPurchases)
      ? pastPurchases.filter((p) => !existingBaselineKeys.has(`${p.name.toLowerCase()}|${p.category}`))
      : [];

    setState((prev) => {
      const mergedProfile = mergeProfiles(prev.profile, incomingProfile, mode);
      const prevBaselineKeys = new Set(
        prev.history
          .filter((h) => h.isBaselineSeed)
          .map((h) => `${h.name.toLowerCase()}|${h.category}`)
      );
      const seedsToAdd = Array.isArray(pastPurchases)
        ? pastPurchases.filter((p) => !prevBaselineKeys.has(`${p.name.toLowerCase()}|${p.category}`))
        : [];
      return {
        ...prev,
        profile: mergedProfile,
        history: seedsToAdd.length > 0 ? [...prev.history, ...seedsToAdd] : prev.history
      };
    });
    const seedNote =
      freshSeeds.length > 0 ? ` + ${freshSeeds.length} past purchase${freshSeeds.length === 1 ? '' : 's'}` : '';
    showToast(
      mode === 'replace'
        ? `Patterns replaced${seedNote}!`
        : `Patterns merged${seedNote}!`,
      'emerald'
    );
  };

  const synthesizeProfileSummary = async () => {
    if (!hasAnyApiKey) {
      showToast('Add a Claude or Gemini API key in Settings first.', 'rose');
      return;
    }
    if (summaryAbortRef.current) summaryAbortRef.current.abort();
    const controller = new AbortController();
    summaryAbortRef.current = controller;
    setIsSynthesizingSummary(true);

    const ratedPurchases = state.history.filter((h) => h.outcome === 'bought' && h.regretRating);
    const summaryMessages = buildProfileSummaryMessages({
      profile: userProfile,
      ratedPurchases,
      currency: state.settings.currency
    });

    try {
      const result = await runProviderProfileSummary({
        apiKeys: state.apiKeys,
        settings: state.settings,
        summaryMessages,
        signal: controller.signal
      });
      if (result.ok && result.summary) {
        updateProfile({ aiBaselineSummary: result.summary });
        showToast('Coaching summary updated!', 'emerald');
      } else {
        showToast(result.error?.message || 'Could not synthesize summary right now.', 'rose');
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        showToast(err?.message || 'Could not synthesize summary right now.', 'rose');
      }
    } finally {
      if (summaryAbortRef.current === controller) summaryAbortRef.current = null;
      setIsSynthesizingSummary(false);
    }
  };

  const addBaselinePurchase = (entryData) => {
    const record = {
      id: 'base-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
      name: entryData.name,
      price: Number(entryData.price) || 0,
      category: entryData.category || 'Other',
      trigger: entryData.trigger || 'boredom',
      hoursWorked: (Number(entryData.price) || 0) / hourlyWage,
      outcome: 'bought',
      resolvedAt: Date.now() - 45 * 86400 * 1000,
      isBaselineSeed: true,
      regretRating: entryData.regretRating || 'regret',
      regretRatedAt: Date.now(),
      checkInUsage: entryData.checkInUsage || '',
      checkInReasons: Array.isArray(entryData.checkInReasons) ? entryData.checkInReasons : [],
      checkInNote: entryData.checkInNote || ''
    };
    setState((prev) => ({
      ...prev,
      history: [record, ...prev.history]
    }));
    showToast(`Added "${record.name}" to your baseline!`, 'emerald');
  };

  const editCoolingItem = (id, patch) => {
    setState((prev) => ({
      ...prev,
      coolingList: prev.coolingList.map((item) =>
        item.id === id
          ? {
              ...item,
              ...patch,
              hoursWorked: (Number(patch.price) || item.price) / hourlyWage
            }
          : item
      )
    }));
    showToast(`Updated "${patch.name}"`, 'emerald');
  };

  const extendCoolingItem = (id, extraHours = 24) => {
    setState((prev) => ({
      ...prev,
      coolingList: prev.coolingList.map((item) =>
        item.id === id
          ? { ...item, endsAt: Math.max(Date.now(), item.endsAt) + extraHours * 3600 * 1000 }
          : item
      )
    }));
    showToast(`Extended timer by +${extraHours}h`, 'dark');
  };

  const handleExportBackup = () => {
    const exportPayload = {
      version: 3,
      exportedAt: new Date().toISOString(),
      app: 'Hold On.',
      inventory: state.inventory,
      coolingList: state.coolingList,
      history: state.history,
      profile: userProfile,
      dismissedSuggestions: state.dismissedSuggestions || [],
      settings: state.settings
    };
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hold-on-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup downloaded!', 'emerald');
  };

  const handleApplyImport = (parsed, mode) => {
    setState((prev) => mergeBackupData(prev, parsed, mode, DEFAULT_STATE.settings));
    showToast(mode === 'replace' ? 'Backup restored (replaced data).' : 'Backup merged cleanly!', 'emerald');
  };

  const handleResetAllData = () => {
    if (suggestionsAbortRef.current) {
      suggestionsAbortRef.current.abort();
      suggestionsAbortRef.current = null;
    }
    if (summaryAbortRef.current) {
      summaryAbortRef.current.abort();
      summaryAbortRef.current = null;
    }
    setState((prev) => ({
      ...DEFAULT_STATE,
      apiKey: prev.apiKey,
      apiKeys: prev.apiKeys,
      settings: {
        ...DEFAULT_STATE.settings,
        theme: prev.settings.theme,
        aiProvider: prev.settings.aiProvider,
        model: prev.settings.model,
        models: prev.settings.models,
        autoFailover: prev.settings.autoFailover
      }
    }));
    dismissKeptMoment();
    setLiveAnnouncement('');
    clearCheckForm();
    setCheckInModalState(null);
    setRecentPurchaseBanner(null);
    setSuggestionsBatch(null);
    seenSuggestionNamesRef.current = [];
    localRefreshSeedRef.current = 0;
    setIsRefreshingSuggestions(false);
    setIsSynthesizingSummary(false);
    showToast('All Owned items, Waiting timers, Patterns, and Kept history cleared (API keys kept).', 'dark');
  };

  const updateSettings = (patch) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch }
    }));
  };

  const saveProviderApiKey = (providerId, rawKey, notify = true) => {
    const cleaned = (rawKey || '').trim();
    setState((prev) => {
      const nextApiKeys = { ...prev.apiKeys, [providerId]: cleaned };
      const currentPrimaryHasKey = Boolean((prev.apiKeys?.[prev.settings.aiProvider] || '').trim());
      let nextProvider = prev.settings.aiProvider;
      // Default to whichever provider key the user saves first; if clearing primary, shift to remaining configured key
      if (cleaned && !currentPrimaryHasKey) {
        nextProvider = providerId;
      } else if (!cleaned && prev.settings.aiProvider === providerId) {
        const remaining = getConfiguredProviders(nextApiKeys);
        if (remaining.length > 0) nextProvider = remaining[0];
      }
      return {
        ...prev,
        apiKey: nextApiKeys.gemini || '',
        apiKeys: nextApiKeys,
        settings: {
          ...prev.settings,
          aiProvider: nextProvider
        }
      };
    });
    if (notify) {
      const label = AI_PROVIDERS[providerId]?.name || providerId;
      showToast(
        cleaned ? `${label} key saved locally in browser!` : `${label} key cleared.`,
        cleaned ? 'emerald' : 'dark'
      );
    }
  };

  const updateProviderModel = (providerId, modelId) => {
    const cleaned = (modelId || '').trim().replace(/^models\//, '');
    if (!cleaned) return;
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        model: providerId === 'gemini' ? cleaned : prev.settings.model,
        models: {
          ...prev.settings.models,
          [providerId]: cleaned
        }
      }
    }));
  };

  const navTabs = [
    { id: 'check', label: 'Check', icon: 'drop' },
    {
      id: 'cooling',
      label: 'Waiting',
      icon: 'sprout',
      badge: readyCoolingCount,
      badgeTone: 'leaf',
      badgeTitle: `${readyCoolingCount} ready to decide`
    },
    { id: 'owned', label: 'Owned', icon: 'box' },
    { id: 'patterns', label: 'Patterns', icon: 'compass' },
    {
      id: 'stats',
      label: 'Kept',
      icon: 'piggy',
      badge: pendingRegretCheckIns.length,
      badgeTone: 'apricot',
      badgeTitle: `${pendingRegretCheckIns.length} overdue 30-day check-in${pendingRegretCheckIns.length === 1 ? '' : 's'}`
    }
  ];

  const settingsLabel = hasAnyApiKey
    ? `Settings — ${activeProviderMeta?.name || 'AI'} live (${activeModel})${
        configuredProviders.length > 1 && state.settings.autoFailover ? ', auto-failover ready' : ''
      }`
    : 'Settings';

  const activeCheckInEntry = useMemo(() => {
    if (!checkInModalState?.entryId) return null;
    return state.history.find((h) => h.id === checkInModalState.entryId) || null;
  }, [checkInModalState, state.history]);

  const activeCheckInQueueInfo = useMemo(() => {
    if (!checkInModalState) return null;
    const total = Array.isArray(checkInModalState.queueIds) ? checkInModalState.queueIds.length : 1;
    const currentIndex = Math.max(0, (checkInModalState.queueIds || []).indexOf(checkInModalState.entryId));
    return {
      isGate: Boolean(checkInModalState.isGate),
      currentIndex,
      total
    };
  }, [checkInModalState]);

  return (
    <div className="min-h-screen flex flex-col pb-24 md:pb-12 bg-ground text-ink">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-ground/95 backdrop-blur-md border-b border-line">
        <div className="max-w-3xl mx-auto px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 shrink-0">
            <span
              aria-hidden="true"
              className="w-7 h-7 rounded-full border border-line bg-surface flex items-center justify-center text-moss shrink-0"
            >
              <Icon name="breath" className="w-4 h-4" />
            </span>
            <h1 className="font-display text-[22px] sm:text-2xl text-ink whitespace-nowrap">
              Hold on.
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('stats')}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface border border-line-strong text-moss text-[14px] font-bold hover:border-moss transition whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss focus-visible:ring-offset-2 focus-visible:ring-offset-ground"
            >
              <span>{formatMoney(allTimeSaved, state.settings.currency)} kept</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'settings' ? 'check' : 'settings')}
              aria-label={settingsLabel}
              aria-pressed={activeTab === 'settings'}
              title={settingsLabel}
              className={`min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss focus-visible:ring-offset-2 focus-visible:ring-offset-ground ${
                activeTab === 'settings'
                  ? 'bg-moss text-moss-ink border-moss'
                  : 'bg-surface text-ink border-line-strong hover:border-moss'
              }`}
            >
              <Icon name="settings" className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Desktop Navigation Tabs */}
        <nav className="hidden md:block max-w-3xl mx-auto px-4 pb-3" aria-label="Main navigation">
          <div
            role="tablist"
            className="grid grid-cols-5 gap-1.5 bg-surface p-1.5 rounded-2xl border border-line"
          >
            {navTabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative min-h-[44px] flex items-center justify-center gap-2 py-2 px-3 rounded-[14px] text-[14px] font-bold whitespace-nowrap transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                    isActive
                      ? 'bg-moss text-moss-ink'
                      : 'text-soft hover:text-ink hover:bg-ground/60'
                  }`}
                >
                  <Icon name={tab.icon} className="w-5 h-5 shrink-0" />
                  <span>{tab.label}</span>
                  {tab.badge > 0 && (
                    <>
                      <span
                        aria-hidden="true"
                        title={tab.badgeTitle}
                        style={
                          tab.badgeTone === 'leaf'
                            ? { backgroundColor: 'color-mix(in srgb, var(--leaf) 22%, var(--surface))' }
                            : undefined
                        }
                        className={`inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full text-[13px] font-extrabold leading-none shrink-0 ${
                          tab.badgeTone === 'apricot'
                            ? 'bg-apricot text-apricot-ink'
                            : 'border border-leaf text-moss'
                        }`}
                      >
                        {tab.badge > 99 ? '99+' : tab.badge}
                      </span>
                      <span className="sr-only">, {tab.badgeTitle}</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      {/* Persistent Screen-Reader Status Region (for non-toast confirmations like Kept moment) */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {liveAnnouncement}
      </div>

      {/* Bottom Snackbar Toast (floats above sticky verdict bar and modal) */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom)+var(--sticky-bar-offset,0px))] md:bottom-6 inset-x-3 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 z-[60] md:w-auto max-w-lg md:max-w-xl mx-auto px-4 py-2.5 rounded-[16px] text-[14px] font-semibold flex items-center justify-between gap-3 bg-ink text-ground border border-line"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <span
              aria-hidden="true"
              className={`w-2.5 h-2.5 rounded-full shrink-0 mt-1.5 ${
                toast.tone === 'emerald' ? 'bg-leaf' : toast.tone === 'rose' ? 'bg-clay' : 'bg-apricot'
              }`}
            />
            <span className="break-words leading-snug">{toast.msg}</span>
          </div>
          {toast.action && (
            <button
              type="button"
              onClick={() => {
                toast.action.onClick();
                setToast(null);
              }}
              className="shrink-0 min-h-[44px] px-3.5 py-2 rounded-xl bg-ground/15 hover:bg-ground/25 text-ground text-[14px] font-bold underline underline-offset-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apricot"
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-3xl w-full mx-auto px-4 pt-5 space-y-5">
        {activeTab === 'check' && (
          <RealityCheckTab
            state={state}
            hasAnyApiKey={hasAnyApiKey}
            hourlyWage={hourlyWage}
            activeModel={activeModel}
            activeProviderName={activeProviderMeta?.shortName || 'AI'}
            goalName={goalName}
            goalTarget={goalTarget}
            monthlyBudget={monthlyBudget}
            thisMonthSpent={historyInsights.thisMonthSpent}
            skipStreak={historyInsights.skipStreak}
            pendingRegretCheckIns={pendingRegretCheckIns}
            recentPurchaseBanner={recentPurchaseBanner}
            form={{
              itemName,
              setItemName: handleItemNameChange,
              itemPrice,
              setItemPrice,
              itemCategory,
              setItemCategory: handleSelectCategory,
              isCategorySuggested: Boolean(itemCategory) && !categoryPickedManually,
              itemTrigger,
              setItemTrigger: handleSelectTrigger,
              formErrors,
              itemNote,
              setItemNote,
              itemUrl,
              setItemUrl,
              itemUsesPerYear,
              setItemUsesPerYear,
              checkStep,
              setCheckStep
            }}
            isAnalyzing={isAnalyzing}
            verdict={verdict}
            verdictRef={verdictRef}
            hasStashedVerdict={Boolean(stashedVerdict?.verdict)}
            keptMoment={keptMoment}
            onDismissKeptMoment={dismissKeptMoment}
            onEditVerdictForm={() => {
              if (verdict) {
                setStashedVerdict({ verdict, alternativesChat });
              }
              setVerdict(null);
              setCheckStep(1);
            }}
            onRestoreVerdict={() => {
              if (!stashedVerdict?.verdict) return;
              setVerdict(stashedVerdict.verdict);
              setAlternativesChat(stashedVerdict.alternativesChat || { messages: [], isLoading: false, error: '' });
              setStashedVerdict(null);
            }}
            alternativesChat={alternativesChat}
            onSendAlternativesMessage={sendAlternativesChatMessage}
            onCancelAlternativesChat={cancelAlternativesChat}
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmitRealityCheck(buildCurrentSnapshot());
            }}
            onRecheckVerdict={(snapshot) => runRealityCheck(snapshot)}
            onCancelAnalysis={() => {
              if (abortControllerRef.current) {
                abortControllerRef.current.abort();
                abortControllerRef.current = null;
                setIsAnalyzing(false);
              }
            }}
            onQuickPause={() => parkInCoolingList(72, true)}
            onAddInventoryItem={addInventoryItem}
            onLogDecision={(outcome) => logDecision(outcome)}
            onParkVerdict={(hrs) => parkInCoolingList(hrs)}
            onOpenCheckIn={openCheckInModal}
            onDismissRecentPurchase={() => setRecentPurchaseBanner(null)}
            onDownloadThirtyDayReminder={() => showToast('Day-30 check-in calendar reminder (.ics) downloaded!', 'emerald')}
            onConfirmHourlyWage={(nextWage, { skipped = false } = {}) => {
              const parsed = parseFloat(nextWage);
              const valid = Number.isFinite(parsed) && parsed >= 1 ? parsed : hourlyWage;
              setState((prev) => ({
                ...prev,
                onboardingDismissed: true,
                settings: {
                  ...prev.settings,
                  hourlyWage: valid,
                  hourlyWageConfirmed: true
                }
              }));
              if (!skipped) {
                showToast(`Hourly wage saved (${state.settings.currency}${valid}/hr).`, 'emerald');
              }
            }}
            onOpenPatterns={() => setActiveTab('patterns')}
            onOpenSettings={() => setActiveTab('settings')}
            showToast={showToast}
          />
        )}

        {activeTab === 'cooling' && (
          <>
            {recentPurchaseBanner && (
              <div className="bg-surface border border-line rounded-[20px] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-[14px] space-y-0.5 min-w-0">
                  <div className="font-bold text-ink">
                    Logged “{recentPurchaseBanner.name}” — 30-day check-in scheduled
                  </div>
                  <p className="text-soft">
                    Hold On. will ask how it’s actually going in 30 days. Want a calendar nudge or to add it to Owned?
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      downloadThirtyDayCheckInIcs(recentPurchaseBanner, state.settings.currency);
                      showToast('Day-30 check-in calendar reminder (.ics) downloaded!', 'emerald');
                    }}
                    className="min-h-[44px] px-3.5 py-2 rounded-[16px] bg-surface border border-line-strong text-ink text-[14px] font-bold flex items-center gap-1.5 hover:border-moss transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
                  >
                    <Icon name="calendar" className="w-4 h-4" />
                    <span>Day-30 Reminder (.ics)</span>
                  </button>
                  {!state.inventory.some((i) => i.name.toLowerCase() === recentPurchaseBanner.name.toLowerCase()) && (
                    <button
                      type="button"
                      onClick={() => addInventoryItem(recentPurchaseBanner.name, recentPurchaseBanner.category)}
                      className="min-h-[44px] px-3.5 py-2 rounded-[16px] bg-moss text-moss-ink text-[14px] font-bold hover:opacity-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                    >
                      + Add to Owned
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Dismiss post-purchase strip"
                    onClick={() => setRecentPurchaseBanner(null)}
                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-soft hover:text-ink transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
                  >
                    <Icon name="x" className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
            <CoolingOffTab
              items={sortedCoolingList}
              readyCount={readyCoolingCount}
              now={now}
              currency={state.settings.currency}
              onLogDecision={logDecision}
              onExtend={extendCoolingItem}
              onEditItem={editCoolingItem}
              onDiscard={discardCoolingItem}
              onDownloadReminder={() => showToast('Calendar reminder (.ics) downloaded!', 'emerald')}
              onGoToCheck={() => setActiveTab('check')}
            />
          </>
        )}

        {activeTab === 'owned' && (
          <InventoryTab
            inventory={state.inventory}
            suggestions={displayedInventorySuggestions}
            suggestionsSource={suggestionsBatch?.source || 'local'}
            suggestionsProviderName={
              suggestionsBatch?.providerUsed
                ? AI_PROVIDERS[suggestionsBatch.providerUsed]?.shortName || suggestionsBatch.providerUsed
                : ''
            }
            hasAnyApiKey={hasAnyApiKey}
            activeProviderName={activeProviderMeta?.shortName || 'AI'}
            isRefreshingSuggestions={isRefreshingSuggestions}
            dismissedCount={dismissedSuggestions.length}
            onRefreshSuggestions={refreshInventorySuggestions}
            onDismissSuggestion={dismissInventorySuggestion}
            onResetDismissed={resetDismissedSuggestions}
            onAddItem={addInventoryItem}
            onEditItem={editInventoryItem}
            onRemoveItem={removeInventoryItem}
          />
        )}

        {activeTab === 'patterns' && (
          <PatternsTab
            profile={userProfile}
            history={state.history}
            currency={state.settings.currency}
            hasAnyApiKey={hasAnyApiKey}
            activeProviderName={activeProviderMeta?.shortName || 'AI'}
            isSynthesizingSummary={isSynthesizingSummary}
            onUpdateProfile={updateProfile}
            onToggleProfileListItem={toggleProfileListItem}
            onAddProfileListItem={addProfileListItem}
            onRemoveProfileListItem={removeProfileListItem}
            onAddTakeaway={addProfileTakeaway}
            onRemoveTakeaway={removeProfileTakeaway}
            onApplyExternalImport={applyExternalProfileImport}
            onSynthesizeSummary={synthesizeProfileSummary}
            onAddBaselinePurchase={addBaselinePurchase}
            onDeleteHistoryItem={deleteHistoryItem}
            onOpenSettings={() => setActiveTab('settings')}
            showToast={showToast}
          />
        )}

        {activeTab === 'stats' && (
          <StatsTab
            history={state.history}
            allTimeSaved={allTimeSaved}
            currency={state.settings.currency}
            goalName={goalName}
            goalTarget={goalTarget}
            monthlyBudget={monthlyBudget}
            thisMonthSpent={historyInsights.thisMonthSpent}
            skipStreak={historyInsights.skipStreak}
            pendingRegretCheckIns={pendingRegretCheckIns}
            upcomingRegretCheckIns={upcomingRegretCheckIns}
            onOpenCheckIn={openCheckInModal}
            onDownloadThirtyDayReminder={() => showToast('Day-30 check-in calendar reminder (.ics) downloaded!', 'emerald')}
            onDeleteHistoryItem={deleteHistoryItem}
            onOpenPatterns={() => setActiveTab('patterns')}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsTab
            state={state}
            primaryProviderId={primaryProviderId}
            configuredProviders={configuredProviders}
            onSaveProviderKey={saveProviderApiKey}
            onUpdateProviderModel={updateProviderModel}
            onUpdateSettings={updateSettings}
            onExportBackup={handleExportBackup}
            onApplyImport={handleApplyImport}
            onResetAllData={handleResetAllData}
            showToast={showToast}
          />
        )}
      </main>

      {/* 30-Day Accountability Check-In & Debrief Modal */}
      {activeCheckInEntry && (
        <RegretCheckInModal
          entry={activeCheckInEntry}
          queueInfo={activeCheckInQueueInfo}
          currency={state.settings.currency}
          profile={userProfile}
          hasAnyApiKey={hasAnyApiKey}
          activeProviderName={activeProviderMeta?.shortName || 'AI'}
          apiKeys={state.apiKeys}
          settings={state.settings}
          onSaveCheckIn={saveStructuredCheckIn}
          onSaveDebriefTakeaway={saveDebriefTakeaway}
          onSnoozeGate={snoozeGateCheckIns}
          onClose={() => setCheckInModalState(null)}
          onOpenSettings={() => setActiveTab('settings')}
          showToast={showToast}
        />
      )}

      {/* Mobile Sticky Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur-md border-t border-line px-1.5 pt-1.5 safe-bottom-nav"
      >
        <div role="tablist" className="grid grid-cols-5 gap-0.5">
          {navTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`relative min-h-[52px] flex flex-col items-center justify-center py-1 px-0.5 rounded-xl transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                  isActive ? 'text-moss' : 'text-soft hover:text-ink'
                }`}
              >
                <Icon name={tab.icon} className="w-6 h-6 shrink-0" />
                <span className="text-[13px] font-bold mt-0.5 leading-tight truncate max-w-full">
                  {tab.label}
                </span>
                {tab.badge > 0 && (
                  <>
                    <span
                      aria-hidden="true"
                      title={tab.badgeTitle}
                      style={
                        tab.badgeTone === 'leaf'
                          ? { backgroundColor: 'color-mix(in srgb, var(--leaf) 22%, var(--surface))' }
                          : undefined
                      }
                      className={`absolute top-0.5 right-1.5 min-w-[20px] h-[20px] px-1 rounded-full text-[13px] font-extrabold leading-none flex items-center justify-center ${
                        tab.badgeTone === 'apricot'
                          ? 'bg-apricot text-apricot-ink'
                          : 'border border-leaf text-moss'
                      }`}
                    >
                      {tab.badge > 99 ? '99+' : tab.badge}
                    </span>
                    <span className="sr-only">, {tab.badgeTitle}</span>
                  </>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
