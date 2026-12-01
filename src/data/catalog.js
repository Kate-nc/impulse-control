export const STORAGE_KEY = 'holdon_v1_state';

// Default models per provider (change these strings to update app-wide defaults)
export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
export const DEFAULT_ANTHROPIC_MODEL = 'claude-haiku-5-5';

export const PRESET_GEMINI_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Default • Fast & Efficient)' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Higher Intelligence)' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (Flagship Reasoning)' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Ultra-Fast)' },
  { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite (Legacy)' }
];

export const PRESET_ANTHROPIC_MODELS = [
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (Default • Fast & Low-Cost)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (Balanced Speed & Depth)' },
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (Flagship Reasoning)' },
  { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5 (Previous Gen Fast)' }
];

export const AI_PROVIDER_IDS = ['anthropic', 'gemini'];

export const AI_PROVIDERS = {
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic Claude',
    shortName: 'Claude',
    keyPlaceholder: 'sk-ant-...',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    keyUrlLabel: 'console.anthropic.com/settings/keys',
    defaultModel: DEFAULT_ANTHROPIC_MODEL,
    presetModels: PRESET_ANTHROPIC_MODELS,
    fallbackModels: ['claude-haiku-4-5', 'claude-sonnet-5-5'],
    browserNote: 'Sent directly from your browser to Anthropic via CORS (stored only in localStorage).'
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Gemini',
    keyPlaceholder: 'AIzaSy...',
    keyUrl: 'https://aistudio.google.com/apikey',
    keyUrlLabel: 'aistudio.google.com/apikey',
    defaultModel: DEFAULT_GEMINI_MODEL,
    presetModels: PRESET_GEMINI_MODELS,
    fallbackModels: ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite'],
    browserNote: 'Sent directly from your browser to Google Gemini (stored only in localStorage).'
  }
};

export const CATEGORIES = [
  'Kitchen & Home',
  'Wardrobe & Shoes',
  'Beauty & Skincare',
  'Tech & Desk',
  'Books & Media',
  'Hobbies & Fitness',
  'Home Decor',
  'Everyday Carry',
  'Other'
];

export const TRIGGERS = [
  { id: 'boredom', label: 'Boredom scrolling', emoji: '🥱' },
  { id: 'stress', label: 'Stress / rough day', emoji: '😮‍💨' },
  { id: 'fomo', label: 'Sale / FOMO / Influencer', emoji: '🏷️' },
  { id: 'aesthetic', label: 'Aesthetic envy', emoji: '✨' },
  { id: 'problem', label: 'Solving a real problem', emoji: '🔧' }
];

export const QUICK_ADD_PACKS = {
  'Kitchen & Home': [
    'Cast iron skillet',
    "Chef's knife",
    'French press',
    'Air fryer',
    'Blender',
    'Glass food containers',
    'Baking sheet',
    'Electric kettle'
  ],
  'Wardrobe & Shoes': [
    'White sneakers',
    'Denim jacket',
    'Black boots',
    'Basic white tees',
    'Wool coat',
    'Canvas tote',
    'Everyday hoodie'
  ],
  'Beauty & Skincare': [
    'Daily cleanser',
    'Moisturizer',
    'SPF sunscreen',
    'Lip balm',
    'Hair dryer',
    'Everyday perfume'
  ],
  'Tech & Desk': [
    'Laptop',
    'Noise-cancelling headphones',
    'USB-C hub',
    'Mechanical keyboard',
    'Laptop stand',
    'Portable power bank',
    'Desk lamp'
  ],
  'Books & Media': [
    'Unread books stack',
    'E-reader / Kindle',
    'Streaming subscriptions',
    'Library card'
  ],
  'Hobbies & Fitness': [
    'Yoga mat',
    'Resistance bands',
    'Running shoes',
    'Dumbbells',
    'Sketchbook & markers',
    'Jump rope',
    'Foam roller'
  ],
  'Home Decor': [
    'Scented candles',
    'Throw blanket',
    'Ceramic vases',
    'Framed wall art',
    'Houseplants'
  ],
  'Everyday Carry': [
    'Reusable water bottle',
    'Tote bag',
    'Notebook & pens',
    'Travel coffee mug',
    'Compact umbrella',
    'Sunglasses',
    'Backpack'
  ]
};

export const SMART_ASSOCIATIONS = [
  {
    triggers: ['skillet', 'pan', 'knife', 'air fryer', 'blender', 'pot'],
    suggestions: [
      { name: 'Wooden cutting board', category: 'Kitchen & Home', reason: 'Often owned alongside cookware' },
      { name: 'Mixing bowls', category: 'Kitchen & Home', reason: 'Pairs with kitchen prep gear' },
      { name: 'Measuring cups & spoons', category: 'Kitchen & Home', reason: 'Common kitchen staple' }
    ]
  },
  {
    triggers: ['french press', 'kettle', 'coffee', 'espresso', 'moka', 'mug'],
    suggestions: [
      { name: 'Ceramic mugs', category: 'Kitchen & Home', reason: 'Matches your coffee/tea setup' },
      { name: 'Milk frother', category: 'Kitchen & Home', reason: 'Common home barista item' }
    ]
  },
  {
    triggers: ['running', 'yoga', 'resistance', 'dumbbell', 'weights', 'gym'],
    suggestions: [
      { name: 'Gym duffel bag', category: 'Hobbies & Fitness', reason: 'Goes with workout gear' },
      { name: 'Microfiber gym towel', category: 'Hobbies & Fitness', reason: 'Matches your fitness items' }
    ]
  },
  {
    triggers: ['laptop', 'keyboard', 'monitor', 'desk', 'macbook'],
    suggestions: [
      { name: 'Wireless mouse', category: 'Tech & Desk', reason: 'Pairs with your laptop/desk setup' },
      { name: 'External hard drive', category: 'Tech & Desk', reason: 'Common tech companion' },
      { name: 'Cable organizer pouch', category: 'Tech & Desk', reason: 'Matches your desk gear' }
    ]
  },
  {
    triggers: ['sneaker', 'trainer', 'boot', 'loafer', 'jacket', 'coat'],
    suggestions: [
      { name: 'Shoe cleaning kit', category: 'Wardrobe & Shoes', reason: 'Protects existing footwear' },
      { name: 'Lint roller', category: 'Wardrobe & Shoes', reason: 'Wardrobe care staple' }
    ]
  },
  {
    triggers: ['cleanser', 'moisturizer', 'serum', 'sunscreen', 'spf', 'lip'],
    suggestions: [
      { name: 'Reusable cotton pads', category: 'Beauty & Skincare', reason: 'Pairs with daily skincare' },
      { name: 'Travel toiletry bag', category: 'Beauty & Skincare', reason: 'Keeps products organized' }
    ]
  },
  {
    triggers: ['candle', 'blanket', 'vase', 'plant', 'lamp'],
    suggestions: [
      { name: 'Cushion covers', category: 'Home Decor', reason: 'Easy room refresh without buying new decor' },
      { name: 'Coasters', category: 'Home Decor', reason: 'Common living-room staple' }
    ]
  },
  {
    triggers: ['water bottle', 'backpack', 'tote', 'notebook', 'umbrella'],
    suggestions: [
      { name: 'Zippered tech/toiletry pouch', category: 'Everyday Carry', reason: 'Fits your daily bag setup' },
      { name: 'Portable hand sanitizer', category: 'Everyday Carry', reason: 'Everyday carry essential' }
    ]
  }
];

export const DEFAULT_STATE = {
  apiKey: '',
  apiKeys: {
    anthropic: '',
    gemini: ''
  },
  onboardingDismissed: false,
  inventory: [
    { id: 'seed-1', name: 'Reusable water bottle', category: 'Everyday Carry', addedAt: Date.now() },
    { id: 'seed-2', name: 'Notebook & pens', category: 'Everyday Carry', addedAt: Date.now() }
  ],
  coolingList: [],
  history: [],
  settings: {
    currency: '£',
    hourlyWage: 20,
    bluntness: 'playful',
    aiProvider: 'anthropic',
    model: DEFAULT_GEMINI_MODEL,
    models: {
      anthropic: DEFAULT_ANTHROPIC_MODEL,
      gemini: DEFAULT_GEMINI_MODEL
    },
    autoFailover: true,
    theme: 'light',
    goalName: '',
    goalTarget: 0,
    monthlyBudget: 0
  }
};
