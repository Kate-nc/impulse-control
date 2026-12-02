export {
  callGeminiGenerateContent,
  extractGeminiErrorInfo,
  extractGeminiResponseText,
  fetchAvailableGeminiModels
} from './providers/gemini.js';

export {
  buildDebriefMessages,
  buildInventorySuggestionMessages,
  buildProfileSummaryMessages,
  buildRealityCheckMessages,
  buildRealityCheckPrompt,
  CATEGORY_INVENTORY_PROMPTS,
  normalizeAiVerdict,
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
