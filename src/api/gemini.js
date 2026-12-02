export {
  callGeminiGenerateContent,
  extractGeminiErrorInfo,
  extractGeminiResponseText,
  fetchAvailableGeminiModels
} from './providers/gemini.js';

export {
  buildAlternativesChatMessages,
  buildDebriefMessages,
  buildExternalAlternativesPrompt,
  buildInventorySuggestionMessages,
  buildProfileSummaryMessages,
  buildRealityCheckMessages,
  buildRealityCheckPrompt,
  CATEGORY_INVENTORY_PROMPTS,
  MAX_ALTERNATIVES_CHAT_TURNS,
  normalizeAiVerdict,
  normalizeAlternativesChatResponse,
  normalizeDebriefResponse,
  normalizeInventorySuggestions,
  normalizeProfileSummary,
  parseAiJsonResponse
} from './prompt.js';

export {
  detectExcusePattern,
  findOwnedInventoryMatches,
  generateFallbackVerdict,
  generateLocalInventorySuggestions,
  getSmartFreeAlternatives,
  getSmartInventoryPrompt
} from './fallback.js';
