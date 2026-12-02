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
    triggers: ['skillet', 'pan', 'knife', 'air fryer', 'blender', 'pot', 'baking', 'oven', 'container', 'cutting board', 'bowl'],
    suggestions: [
      { name: 'Wooden cutting board', category: 'Kitchen & Home', reason: 'Often owned alongside cookware' },
      { name: 'Mixing bowls', category: 'Kitchen & Home', reason: 'Pairs with kitchen prep gear' },
      { name: 'Measuring cups & spoons', category: 'Kitchen & Home', reason: 'Common kitchen staple' },
      { name: 'Colander / strainer', category: 'Kitchen & Home', reason: 'Basic everyday cooking tool' },
      { name: 'Silicone spatula', category: 'Kitchen & Home', reason: 'Everyday pan & baking companion' },
      { name: 'Vegetable peeler', category: 'Kitchen & Home', reason: 'Standard kitchen drawer staple' },
      { name: 'Box grater', category: 'Kitchen & Home', reason: 'Commonly tucked in prep cupboards' },
      { name: 'Oven mitts', category: 'Kitchen & Home', reason: 'Pairs with oven & skillet cooking' },
      { name: 'Kitchen scissors', category: 'Kitchen & Home', reason: 'Common everyday prep tool' },
      { name: 'Baking parchment & foil', category: 'Kitchen & Home', reason: 'Usually kept alongside bakeware' }
    ]
  },
  {
    triggers: ['french press', 'kettle', 'coffee', 'espresso', 'moka', 'mug', 'tea', 'thermos'],
    suggestions: [
      { name: 'Ceramic mugs', category: 'Kitchen & Home', reason: 'Matches your coffee/tea setup' },
      { name: 'Milk frother', category: 'Kitchen & Home', reason: 'Common home barista item' },
      { name: 'Tea strainer / infuser', category: 'Kitchen & Home', reason: 'Often sits beside a kettle' },
      { name: 'Coffee scoop', category: 'Kitchen & Home', reason: 'Common coffee-making staple' },
      { name: 'Insulated travel mug', category: 'Everyday Carry', reason: 'Pairs with home coffee/tea gear' },
      { name: 'Coasters', category: 'Home Decor', reason: 'Usually paired with mugs & hot drinks' }
    ]
  },
  {
    triggers: ['running', 'yoga', 'resistance', 'dumbbell', 'weights', 'gym', 'foam roller', 'jump rope', 'bike', 'cycling', 'swim'],
    suggestions: [
      { name: 'Gym duffel bag', category: 'Hobbies & Fitness', reason: 'Goes with workout gear' },
      { name: 'Microfiber gym towel', category: 'Hobbies & Fitness', reason: 'Matches your fitness items' },
      { name: 'Athletic socks', category: 'Wardrobe & Shoes', reason: 'Everyday workout essential' },
      { name: 'Joggers / sweatpants', category: 'Wardrobe & Shoes', reason: 'Usually owned with active gear' },
      { name: 'Stretching strap', category: 'Hobbies & Fitness', reason: 'Common yoga & mobility companion' },
      { name: 'Spare shoelaces', category: 'Wardrobe & Shoes', reason: 'Often kept with running shoes' }
    ]
  },
  {
    triggers: ['laptop', 'keyboard', 'monitor', 'desk', 'macbook', 'headphone', 'usb', 'power bank', 'mouse', 'tablet', 'ipad', 'phone'],
    suggestions: [
      { name: 'Wireless mouse', category: 'Tech & Desk', reason: 'Pairs with your laptop/desk setup' },
      { name: 'External hard drive', category: 'Tech & Desk', reason: 'Common tech companion' },
      { name: 'Cable organizer pouch', category: 'Tech & Desk', reason: 'Matches your desk gear' },
      { name: 'Power strip / surge protector', category: 'Tech & Desk', reason: 'Standard desk & home essential' },
      { name: 'Spare USB-C cable', category: 'Tech & Desk', reason: 'Usually tucked in a desk drawer' },
      { name: 'Phone wall charger', category: 'Tech & Desk', reason: 'Everyday charging staple' },
      { name: 'Microfiber screen cloth', category: 'Tech & Desk', reason: 'Common companion for screens' },
      { name: 'Mousepad', category: 'Tech & Desk', reason: 'Everyday desk setup staple' }
    ]
  },
  {
    triggers: ['sneaker', 'trainer', 'boot', 'loafer', 'jacket', 'coat', 'hoodie', 'tee', 'shirt', 'jean', 'sweater', 'dress'],
    suggestions: [
      { name: 'Shoe cleaning kit', category: 'Wardrobe & Shoes', reason: 'Protects existing footwear' },
      { name: 'Lint roller', category: 'Wardrobe & Shoes', reason: 'Wardrobe care staple' },
      { name: 'Everyday belt', category: 'Wardrobe & Shoes', reason: 'Basic closet staple' },
      { name: 'Clothes hangers', category: 'Wardrobe & Shoes', reason: 'Already in most closets' },
      { name: 'Mesh laundry bags', category: 'Kitchen & Home', reason: 'Common garment care staple' },
      { name: 'Fabric shaver', category: 'Wardrobe & Shoes', reason: 'Keeps sweaters & knits looking fresh' }
    ]
  },
  {
    triggers: ['cleanser', 'moisturizer', 'serum', 'sunscreen', 'spf', 'lip', 'hair', 'perfume', 'makeup'],
    suggestions: [
      { name: 'Reusable cotton pads', category: 'Beauty & Skincare', reason: 'Pairs with daily skincare' },
      { name: 'Travel toiletry bag', category: 'Beauty & Skincare', reason: 'Keeps products organized' },
      { name: 'Nail clippers & file', category: 'Beauty & Skincare', reason: 'Basic bathroom drawer staple' },
      { name: 'Tweezers', category: 'Beauty & Skincare', reason: 'Common everyday grooming tool' },
      { name: 'Hairbrush / comb', category: 'Beauty & Skincare', reason: 'Daily haircare staple' },
      { name: 'Hand cream', category: 'Beauty & Skincare', reason: 'Often kept alongside skincare' },
      { name: 'Hair ties / clips', category: 'Beauty & Skincare', reason: 'Usually scattered in bathroom drawers' }
    ]
  },
  {
    triggers: ['candle', 'blanket', 'vase', 'plant', 'lamp', 'rug', 'pillow', 'frame', 'art'],
    suggestions: [
      { name: 'Cushion covers', category: 'Home Decor', reason: 'Easy room refresh without buying new decor' },
      { name: 'Coasters', category: 'Home Decor', reason: 'Common living-room staple' },
      { name: 'Long lighter / matches', category: 'Home Decor', reason: 'Usually kept near candles' },
      { name: 'Plant watering can', category: 'Home Decor', reason: 'Pairs with houseplants' },
      { name: 'Basic screwdriver / tool kit', category: 'Kitchen & Home', reason: 'Common household maintenance staple' },
      { name: 'Tape measure', category: 'Home Decor', reason: 'Handy drawer staple for home setups' },
      { name: 'Extension cord', category: 'Tech & Desk', reason: 'Usually already behind a desk or lamp' }
    ]
  },
  {
    triggers: ['water bottle', 'backpack', 'tote', 'notebook', 'umbrella', 'sunglasses', 'wallet', 'bag', 'pen'],
    suggestions: [
      { name: 'Zippered tech/toiletry pouch', category: 'Everyday Carry', reason: 'Fits your daily bag setup' },
      { name: 'Portable hand sanitizer', category: 'Everyday Carry', reason: 'Everyday carry essential' },
      { name: 'Foldable shopping bag', category: 'Everyday Carry', reason: 'Usually stuffed inside a tote or backpack' },
      { name: 'Pocket tissues', category: 'Everyday Carry', reason: 'Common everyday bag staple' },
      { name: 'Keychain / lanyard', category: 'Everyday Carry', reason: 'Everyday pocket or bag essential' },
      { name: 'Ballpoint pens & highlighters', category: 'Everyday Carry', reason: 'Pairs with notebooks' },
      { name: 'Spare lip balm', category: 'Beauty & Skincare', reason: 'Usually floating in a coat pocket or bag' }
    ]
  },
  {
    triggers: ['book', 'kindle', 'e-reader', 'streaming', 'library', 'sketchbook', 'marker', 'switch', 'console', 'playstation', 'xbox', 'camera'],
    suggestions: [
      { name: 'Bookmarks', category: 'Books & Media', reason: 'Pairs with physical books' },
      { name: 'Pencil case / sharpener', category: 'Hobbies & Fitness', reason: 'Pairs with sketchbooks & stationery' },
      { name: 'Spare HDMI cable', category: 'Tech & Desk', reason: 'Commonly owned with consoles or screens' },
      { name: 'Headphone adapter', category: 'Tech & Desk', reason: 'Often tucked away with media gear' },
      { name: 'SD card / memory card', category: 'Tech & Desk', reason: 'Common companion for cameras or consoles' },
      { name: 'Reading light', category: 'Home Decor', reason: 'Commonly owned alongside books' }
    ]
  }
];

export const PERSONAL_TRIGGER_PRESETS = [
  'Late-night scrolling',
  'Post-work decompression',
  'Payday splurge',
  'Fantasy-self / aspirational hobby',
  'Free-shipping threshold',
  'Sale / countdown urgency',
  'Social comparison / influencer haul',
  'Weekend boredom',
  'Treating myself after a win'
];

export const DANGER_ZONE_PRESETS = [
  'Phone in bed after 10pm',
  'Amazon / one-click checkout',
  'TikTok Shop / Instagram ads',
  'Secondhand apps (Vinted / Depop / eBay)',
  'Promo emails & flash sales',
  'Browsing in-store when tired'
];

export const REGRET_PATTERN_PRESETS = [
  'Novelty wore off within a week',
  'Bought for a fantasy version of myself',
  'Already owned something similar',
  "Didn't fit / wrong specs",
  'Too annoying to use or clean',
  'Clutter guilt / nowhere to store it',
  'Chasing a temporary mood boost',
  'Poor quality for the price'
];

export const WORTH_IT_TRAIT_PRESETS = [
  'Used daily or weekly',
  'Replaced something broken or worn out',
  'Researched & waited 2+ weeks',
  'Saves real time or daily friction',
  'Built to last / high quality',
  'Solved a recurring annoyance'
];

export const CHECK_IN_USAGE_OPTIONS = [
  { id: 'never', label: 'Never touched' },
  { id: 'rarely', label: '1–2 times' },
  { id: 'occasionally', label: 'Occasionally' },
  { id: 'regularly', label: 'Regularly' },
  { id: 'daily', label: 'Almost daily' }
];

export const CHECK_IN_REGRET_REASONS = [
  'Novelty wore off',
  'Bought for fantasy-self',
  'Already owned similar',
  "Didn't fit / wrong specs",
  'Too annoying to use/clean',
  'Clutter / nowhere to store',
  'Emotional impulse buy',
  'Poor quality'
];

export const CHECK_IN_WORTH_IT_REASONS = [
  'Use it constantly',
  'Replaced something broken',
  'Genuine daily upgrade',
  'Well-researched & planned',
  'Great value / durable',
  'Still brings real joy'
];

export const DEFAULT_PROFILE = {
  personalTriggers: [],
  dangerZones: [],
  regretPatterns: [],
  worthItTraits: [],
  personalRules: [],
  aiBaselineSummary: '',
  learnedTakeaways: [],
  updatedAt: null
};

export const DEFAULT_STATE = {
  apiKey: '',
  apiKeys: {
    anthropic: '',
    gemini: ''
  },
  onboardingDismissed: false,
  dismissedSuggestions: [],
  inventory: [
    { id: 'seed-1', name: 'Reusable water bottle', category: 'Everyday Carry', addedAt: Date.now() },
    { id: 'seed-2', name: 'Notebook & pens', category: 'Everyday Carry', addedAt: Date.now() }
  ],
  coolingList: [],
  history: [],
  profile: DEFAULT_PROFILE,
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
