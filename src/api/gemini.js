export {
  callGeminiGenerateContent,
  extractGeminiErrorInfo,
  extractGeminiResponseText,
  fetchAvailableGeminiModels
} from './providers/gemini.js';

export {
  buildInventorySuggestionMessages,
  buildRealityCheckMessages,
  buildRealityCheckPrompt,
  CATEGORY_INVENTORY_PROMPTS,
  normalizeAiVerdict,
  normalizeInventorySuggestions,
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
