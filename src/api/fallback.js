import { SMART_ASSOCIATIONS } from '../data/catalog.js';
import { formatHours, formatMoney } from '../utils/format.js';
import { CATEGORY_INVENTORY_PROMPTS } from './prompt.js';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'new', 'old', 'mini', 'pro', 'max', 'plus', 'set',
  'pair', 'kit', 'pack', 'box', 'extra', 'small', 'large', 'big', 'cute', 'nice',
  'best', 'good', 'great', 'luxury', 'fancy', 'basic', 'everyday', 'daily', 'my',
  'replacement', 'portable', 'electric', 'wireless', 'smart', 'ceramic', 'glass',
  'metal', 'wooden', 'stainless', 'steel', 'plastic', 'cotton', 'leather', 'wool',
  'waterproof', 'ergonomic', 'vertical', 'compact', 'travel', 'home', 'desk', 'kitchen',
  'organic', 'natural', 'minimalist', 'modern', 'vintage', 'aesthetic', 'sleek', 'ultra'
]);

const FUNCTIONAL_CLUSTERS = [
  {
    id: 'coffee_brewer',
    terms: ['coffee', 'espresso', 'french press', 'moka', 'pour-over', 'pourover', 'dripper', 'kettle', 'aeropress', 'chemex'],
    hint: 'Already covers making hot coffee or tea without adding another counter appliance.'
  },
  {
    id: 'tea_brewer',
    terms: ['teapot', 'infuser'],
    hint: 'Already handles steeping tea at home.'
  },
  {
    id: 'water_filter',
    terms: ['water filter', 'brita'],
    hint: 'Already handles filtering drinking water at home.'
  },
  {
    id: 'drink_server',
    terms: ['pitcher', 'carafe'],
    hint: 'Already handles serving drinks at home.'
  },
  {
    id: 'milk_frother',
    terms: ['frother', 'milk steamer'],
    hint: 'Already handles frothed milk at home.'
  },
  {
    id: 'drinkware',
    terms: ['mug', 'tumbler', 'water bottle', 'flask', 'thermos', 'insulated bottle'],
    hint: 'Already serves the same daily drinkware job.'
  },
  {
    id: 'cookware',
    terms: ['skillet', 'pan', 'pot', 'wok', 'dutch oven', 'air fryer', 'casserole', 'saucepan'],
    hint: 'Can already handle this cooking method using cookware you own.'
  },
  {
    id: 'bakeware',
    terms: ['baking sheet', 'baking tray', 'cake tin', 'loaf pan', 'muffin tin', 'roasting tin'],
    hint: 'Already handles oven baking and roasting without crowding the cupboard.'
  },
  {
    id: 'kitchen_prep',
    terms: ['knife', 'peeler', 'grater', 'mandoline'],
    hint: 'Already covers kitchen prep—give it a quick sharpen or use it before adding single-use gadgets.'
  },
  {
    id: 'cutting_board',
    terms: ['cutting board', 'chopping board'],
    hint: 'Already provides a surface for chopping and slicing food.'
  },
  {
    id: 'kitchen_blend',
    terms: ['blender', 'food processor', 'chopper', 'mixer', 'nutribullet', 'immersion blender'],
    hint: 'Already covers blending or food prep without another single-use gadget.'
  },
  {
    id: 'food_storage',
    terms: ['food container', 'tupperware', 'lunchbox', 'lunch box', 'mason jar', 'storage jar'],
    hint: 'Already covers storing leftovers and meal prep.'
  },
  {
    id: 'footwear',
    terms: ['shoe', 'sneaker', 'trainer', 'boot', 'loafer', 'sandal', 'heel', 'slipper', 'clog'],
    hint: 'Give your existing pair a clean or wear-test before adding another pair.'
  },
  {
    id: 'outerwear',
    terms: ['jacket', 'coat', 'hoodie', 'cardigan', 'blazer', 'parka', 'trench', 'puffer', 'fleece'],
    hint: 'Already covers layering and warmth for the same outfits.'
  },
  {
    id: 'tops',
    terms: ['shirt', 't-shirt', 'tee', 'blouse', 'sweater', 'jumper', 'knitwear', 'pullover', 'sweatshirt'],
    hint: 'Restyle what is already hanging in your closet before adding another top.'
  },
  {
    id: 'bottoms',
    terms: ['jean', 'trouser', 'pant', 'legging', 'short', 'skirt', 'jogger', 'chino'],
    hint: 'Check how often you wear your current bottoms before adding another pair.'
  },
  {
    id: 'eyewear',
    terms: ['sunglass', 'glasses', 'eyewear', 'shades'],
    hint: 'Already protects your eyes—clean the lenses before buying another pair.'
  },
  {
    id: 'bags',
    terms: ['bag', 'tote', 'backpack', 'pouch', 'purse', 'crossbody', 'duffel', 'satchel', 'weekender'],
    hint: 'Already carries your essentials—repack this before buying another bag.'
  },
  {
    id: 'chargers',
    terms: ['charger', 'charging cable', 'power adapter', 'wall plug', 'usb-c cable', 'lightning cable'],
    hint: 'Check if this already delivers enough wattage before buying another charger.'
  },
  {
    id: 'power_bank',
    terms: ['power bank', 'portable battery', 'battery pack'],
    hint: 'Already provides portable backup power on the go.'
  },
  {
    id: 'usb_hub',
    terms: ['usb-c hub', 'usb hub', 'dongle', 'docking station', 'dock'],
    hint: 'Already expands your ports without adding another desk adapter.'
  },
  {
    id: 'desk_stand',
    terms: ['laptop stand', 'monitor stand', 'monitor arm', 'phone stand', 'tablet stand'],
    hint: 'Already elevates your screen or device.'
  },
  {
    id: 'desk_input',
    terms: ['mouse', 'trackpad', 'keyboard', 'wrist rest'],
    hint: 'Already handles your desk input—test posture or settings before upgrading.'
  },
  {
    id: 'audio',
    terms: ['headphone', 'earbud', 'airpod', 'earphone', 'headset', 'speaker'],
    hint: 'Already covers listening without duplicating audio gear.'
  },
  {
    id: 'wearables',
    terms: ['smartwatch', 'fitness tracker', 'watch', 'apple watch', 'garmin', 'fitbit'],
    hint: 'Already tracks time and workouts on your wrist.'
  },
  {
    id: 'gaming',
    terms: ['controller', 'gamepad', 'console', 'nintendo switch', 'steam deck'],
    hint: 'Already covers gaming sessions without extra hardware.'
  },
  {
    id: 'skincare',
    terms: ['cleanser', 'moisturizer', 'moisturiser', 'serum', 'sunscreen', 'spf', 'toner', 'balm', 'cream', 'lotion', 'exfoliant'],
    hint: 'Finish what is already open on your shelf before adding another product.'
  },
  {
    id: 'hair_tools',
    terms: ['hair dryer', 'hairdryer', 'straightener', 'curler', 'curling iron', 'hair brush', 'hair diffuser'],
    hint: 'Already handles styling your hair without another bulky tool.'
  },
  {
    id: 'fragrance',
    terms: ['perfume', 'cologne', 'fragrance', 'body mist', 'eau de parfum'],
    hint: 'Finish wearing the bottle already on your shelf before opening a new scent.'
  },
  {
    id: 'fitness_strength',
    terms: ['dumbbell', 'kettlebell', 'weight', 'resistance band', 'barbell', 'pull-up bar'],
    hint: 'Already supports strength workouts without needing new gear.'
  },
  {
    id: 'fitness_mat',
    terms: ['yoga mat', 'exercise mat', 'foam roller'],
    hint: 'Already covers floor workouts and recovery.'
  },
  {
    id: 'skipping_rope',
    terms: ['jump rope', 'skipping rope'],
    hint: 'Already covers skipping workouts without another rope.'
  },
  {
    id: 'reading',
    terms: ['book', 'kindle', 'e-reader', 'ereader', 'audiobook', 'novel'],
    hint: 'Dip into what you already have queued up before buying something new.'
  },
  {
    id: 'lighting',
    terms: ['lamp', 'candle', 'lantern', 'fairy light', 'reed diffuser', 'oil diffuser', 'aroma diffuser'],
    hint: 'Already sets the lighting and ambiance—try moving it to refresh the space.'
  },
  {
    id: 'soft_decor',
    terms: ['blanket', 'throw', 'cushion', 'pillow', 'rug'],
    hint: 'Already adds cozy texture—restyle or swap rooms for a free refresh.'
  },
  {
    id: 'plants_art',
    terms: ['vase', 'planter', 'houseplant', 'plant', 'wall art', 'frame', 'poster', 'print'],
    hint: 'Try swapping pieces between rooms before adding more decor.'
  },
  {
    id: 'organizers',
    terms: ['organizer', 'organiser', 'storage basket', 'storage bin', 'drawer divider', 'tray', 'caddy'],
    hint: 'Declutter first—organizing gear rarely fixes clutter on its own.'
  },
  {
    id: 'stationery',
    terms: ['notebook', 'journal', 'planner', 'pen', 'sketchbook', 'marker', 'fountain pen'],
    hint: 'Finish the pages and pens you already have before starting another one.'
  },
  {
    id: 'umbrella',
    terms: ['umbrella', 'raincoat', 'poncho'],
    hint: 'Already keeps you dry in the rain.'
  },
  {
    id: 'phone_case',
    terms: ['phone case'],
    hint: 'Already protects your phone unless the current one is actually broken.'
  },
  {
    id: 'screen_protector',
    terms: ['screen protector'],
    hint: 'Already protects your screen unless the current one is actually broken.'
  },
  {
    id: 'magsafe_wallet',
    terms: ['magsafe wallet'],
    hint: 'Already carries your cards on your phone.'
  }
];

const SUBDOMAIN_INVENTORY_PROMPTS = [
  {
    terms: ['coffee', 'espresso', 'pour-over', 'pourover', 'dripper', 'kettle', 'frother', 'tea', 'mug'],
    prompt: 'Do you already own a mug, kettle, French press, or coffee maker you haven’t logged?'
  },
  {
    terms: ['pan', 'skillet', 'pot', 'air fryer', 'blender', 'mixer', 'knife', 'baking', 'chopper'],
    prompt: 'Do you already own a basic pan, pot, knife, or mixer in your cupboard that you haven’t logged?'
  },
  {
    terms: ['shoe', 'sneaker', 'trainer', 'boot', 'loafer', 'sandal', 'heel'],
    prompt: 'Do you already own a similar pair of shoes or trainers in your closet you haven’t logged?'
  },
  {
    terms: ['jacket', 'coat', 'hoodie', 'sweater', 'jumper', 'shirt', 'jean', 'trouser', 'dress'],
    prompt: 'Do you already have a similar coat, top, or staple piece hanging in your closet unlogged?'
  },
  {
    terms: ['cleanser', 'moisturizer', 'moisturiser', 'serum', 'cream', 'spf', 'sunscreen', 'balm', 'perfume', 'hair'],
    prompt: 'Do you already have an open skincare, haircare, or fragrance product on your shelf unlogged?'
  },
  {
    terms: ['mouse', 'keyboard', 'trackpad', 'stand', 'monitor', 'webcam', 'desk'],
    prompt: 'Do you already own a regular mouse, keyboard, wrist rest, or stand you haven’t logged?'
  },
  {
    terms: ['charger', 'cable', 'adapter', 'power bank', 'hub', 'dock', 'headphone', 'earbud', 'speaker'],
    prompt: 'Do you already have a spare charger, cable, power bank, or headphones in a drawer unlogged?'
  },
  {
    terms: ['book', 'kindle', 'e-reader', 'game', 'subscription'],
    prompt: 'Do you already have unread books, a library card, or a media backlog you haven’t logged?'
  },
  {
    terms: ['yoga', 'dumbbell', 'weight', 'kettlebell', 'running', 'gym', 'fitness', 'mat'],
    prompt: 'Do you already own basic workout gear, weights, or a mat at home you haven’t logged?'
  },
  {
    terms: ['lamp', 'candle', 'vase', 'plant', 'blanket', 'throw', 'cushion', 'frame', 'art', 'organizer', 'organiser'],
    prompt: 'Do you already own a lamp, candle, throw, or organizer in another room you haven’t logged?'
  },
  {
    terms: ['bag', 'tote', 'backpack', 'pouch', 'wallet', 'water bottle', 'notebook', 'pen', 'umbrella'],
    prompt: 'Do you already carry a spare bag, pouch, bottle, or notebook you haven’t logged?'
  }
];

const SUBDOMAIN_FREE_ALTERNATIVES = [
  {
    terms: ['coffee', 'espresso', 'pour-over', 'pourover', 'dripper', 'frother', 'kettle'],
    alternatives: [
      'Dial in grind size or brew ratio with your current coffee setup for 7 days',
      'Froth warm milk in a sealed jar by shaking for 30 seconds'
    ]
  },
  {
    terms: ['mouse', 'keyboard', 'stand', 'monitor', 'chair', 'ergonomic'],
    alternatives: [
      'Check if your employer covers ergonomic desk gear',
      'Prop your screen on a stack of books and test posture for 3 workdays first'
    ]
  },
  {
    terms: ['charger', 'cable', 'adapter', 'hub', 'dock'],
    alternatives: [
      'Check a spare USB-C phone/tablet brick at home for compatible wattage',
      'Borrow one from work or a friend before buying new'
    ]
  },
  {
    terms: ['book', 'novel', 'kindle', 'audiobook'],
    alternatives: [
      'Place a free hold at your local library or Libby app tonight',
      'Read the first chapter of an unread book already on your shelf'
    ]
  },
  {
    terms: ['shoe', 'sneaker', 'trainer', 'boot', 'loafer', 'jacket', 'coat', 'sweater', 'shirt', 'jean'],
    alternatives: [
      'Clean, steam, or restyle 2 existing pieces into 3 new outfits tonight',
      'Check secondhand (Vinted/Depop/charity shop) only after a 72h pause'
    ]
  },
  {
    terms: ['candle', 'lamp', 'vase', 'plant', 'blanket', 'cushion', 'art', 'frame', 'organizer', 'organiser'],
    alternatives: [
      'Clear one surface completely and swap decor from another room for £0',
      'Declutter 5 unused items from the space before buying anything to put in it'
    ]
  }
];

const DEFAULT_FREE_ALTERNATIVES = {
  'Kitchen & Home': ['Use a basic pot, pan, or bowl you already have for 7 days', 'Borrow one from a friend or neighbor first'],
  'Wardrobe & Shoes': ['Restyle two pieces already hanging in your closet', 'Clean or refresh your current go-to pair first'],
  'Beauty & Skincare': ['Finish the half-used bottles already on your shelf first', 'Stick to your core routine for 14 days'],
  'Tech & Desk': ['Check free built-in software or a quick posture/setup tweak', 'See if work or a spare cable at home covers it'],
  'Books & Media': ['Put a free hold on it at your local library or Libby app', 'Finish one book or series already in your backlog'],
  'Hobbies & Fitness': ['Test the habit for 3 sessions using free YouTube tutorials', 'Borrow gear before committing to owning it'],
  'Home Decor': ['Swap art, lamps, or plants between rooms for a free refresh', 'Clear and restyle one surface you already own'],
  'Everyday Carry': ['Empty, clean, and repack your current daily bag first', 'Use a spare pouch or notebook from around the house'],
  Other: ['Borrow one or check secondhand after a cooldown', 'Test a simple household workaround for a few days']
};

const BROKEN_REPLACEMENT_PATTERN =
  /\b(broke|broken|died|dead|frayed|stopped working|ripped|torn|leaking|cracked|ran out|out of|empty|replacement)\b/i;

const URGENT_NEED_PATTERN =
  /\b(broke|broken|died|dead|frayed|stopped working|ripped|torn|leaking|cracked|urgent|essential|tomorrow|need for work|emergency|ran out|out of|empty|replacement)\b/i;

const EXCUSE_PATTERNS = [
  {
    id: 'broken',
    regex: BROKEN_REPLACEMENT_PATTERN
  },
  {
    id: 'gift',
    regex: /\b(gift|birthday|a present|as a present|christmas|anniversary|wedding|for my (mom|mum|dad|partner|friend|sister|brother|wife|husband))\b/i
  },
  {
    id: 'shipping',
    regex: /\b(free shipping|shipping threshold|minimum spend|add-on|bundle|cart minimum)\b/i
  },
  {
    id: 'sale',
    regex: /(\d+\s*%|percent off|\b(sale|discount|deal|promo|coupon|code|clearance|ends tonight|limited time|last chance|half price)\b)/i
  },
  {
    id: 'social',
    regex: /\b(tiktok|instagram|insta|reel|youtube|viral|influencer|trending|everyone has|saw online|reddit|hyped)\b/i
  },
  {
    id: 'comfort',
    regex: /\b(deserve|treat myself|bad day|rough day|rough week|stressed|tired|exhausted|reward|earned it|cheer me up)\b/i
  },
  {
    id: 'aspiration',
    regex: /\b(finally start|get into|more organized|more organised|aesthetic|vibe|upgrade|level up|motivate me|better routine|calmer)\b/i
  }
];

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hashSeed(text) {
  let h = 2166136261;
  const s = String(text || '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function pickVariant(seed, variants) {
  if (!Array.isArray(variants) || variants.length === 0) return '';
  return variants[hashSeed(seed) % variants.length];
}

function normalizeToken(word) {
  let clean = word.toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (clean.length > 4 && clean.endsWith('ies')) {
    clean = `${clean.slice(0, -3)}y`;
  } else if (clean.length > 3 && clean.endsWith('s') && !clean.endsWith('ss')) {
    clean = clean.slice(0, -1);
  }
  return clean;
}

function extractTokens(text) {
  const rawParts = (text || '').toLowerCase().split(/[^a-z0-9-]+/);
  const result = [];
  for (const part of rawParts) {
    if (!part) continue;
    const whole = normalizeToken(part);
    if (whole.length >= 3 && !STOP_WORDS.has(whole)) {
      result.push(whole);
    }
    if (part.includes('-')) {
      for (const sub of part.split('-')) {
        const subNorm = normalizeToken(sub);
        if (subNorm.length >= 3 && !STOP_WORDS.has(subNorm)) {
          result.push(subNorm);
        }
      }
    }
  }
  return [...new Set(result)];
}

function normalizePhraseForMatch(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9'-]+/)
    .map(normalizeToken)
    .filter(Boolean)
    .join(' ');
}

function matchesTermList(text, terms) {
  const lower = (text || '').toLowerCase();
  const tokens = new Set(extractTokens(lower));
  let normalizedPhrase = null;
  return terms.some((term) => {
    if (term.includes(' ')) {
      if (new RegExp(`\\b${escapeRegex(term)}\\b`, 'i').test(lower)) return true;
      if (normalizedPhrase === null) normalizedPhrase = normalizePhraseForMatch(lower);
      const normTerm = normalizePhraseForMatch(term);
      return Boolean(normTerm) && new RegExp(`\\b${escapeRegex(normTerm)}\\b`, 'i').test(normalizedPhrase);
    }
    const norm = normalizeToken(term);
    return tokens.has(norm);
  });
}

function getMatchingClusters(text) {
  return FUNCTIONAL_CLUSTERS.filter((cluster) => matchesTermList(text, cluster.terms));
}

export function detectExcusePattern(note = '', item = '') {
  const noteTrimmed = String(note || '').trim();
  const combined = `${item || ''} ${noteTrimmed}`.trim();
  if (!combined) return null;

  // Check broken/replacement across both item + note; other excuses primarily on note
  if (BROKEN_REPLACEMENT_PATTERN.test(combined)) return 'broken';
  if (!noteTrimmed) return null;

  for (const rule of EXCUSE_PATTERNS) {
    if (rule.id === 'broken') continue;
    if (rule.regex.test(noteTrimmed)) return rule.id;
  }
  return null;
}

export function getSmartInventoryPrompt(itemName = '', category = 'Other') {
  const match = SUBDOMAIN_INVENTORY_PROMPTS.find((entry) => matchesTermList(itemName, entry.terms));
  if (match) return match.prompt;
  return CATEGORY_INVENTORY_PROMPTS[category] || CATEGORY_INVENTORY_PROMPTS.Other;
}

export function getSmartFreeAlternatives(itemName = '', category = 'Other', currency = '£') {
  const match = SUBDOMAIN_FREE_ALTERNATIVES.find((entry) => matchesTermList(itemName, entry.terms));
  if (match) {
    return match.alternatives.map((alt) => alt.replace(/£/g, currency));
  }
  return (DEFAULT_FREE_ALTERNATIVES[category] || DEFAULT_FREE_ALTERNATIVES.Other).slice(0, 2);
}

function formatOwnedJoin(items) {
  if (!Array.isArray(items) || items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

const OWNED_ALTERNATIVE_RECIPES = [
  {
    id: 'diy_organiser_combo',
    group: 'organiser',
    targetTerms: [
      'organizer', 'organiser', 'planner', 'agenda', 'bullet journal',
      'habit tracker', 'daily planner', 'weekly planner', 'life planner', 'productivity planner'
    ],
    excludeTargetTerms: [
      'cable', 'cord', 'tech', 'drawer', 'closet', 'fridge', 'makeup', 'cosmetic',
      'shoe', 'pantry', 'kitchen', 'spice', 'wardrobe', 'desk', 'jewelry', 'jewellery',
      'pen', 'tool', 'toy', 'car', 'travel', 'packing'
    ],
    matchType: 'combo',
    requiredSlots: [
      ['notebook', 'journal', 'sketchbook'],
      ['pen', 'marker', 'highlighter']
    ],
    howToUse: (items, itemName) =>
      `Use your ${formatOwnedJoin(items)} to draw a simple weekly or monthly spread yourself for 7 days before buying "${itemName}".`
  },
  {
    id: 'diy_organiser_notebook',
    group: 'organiser',
    targetTerms: [
      'organizer', 'organiser', 'planner', 'agenda', 'bullet journal',
      'habit tracker', 'daily planner', 'weekly planner', 'life planner', 'productivity planner'
    ],
    excludeTargetTerms: [
      'cable', 'cord', 'tech', 'drawer', 'closet', 'fridge', 'makeup', 'cosmetic',
      'shoe', 'pantry', 'kitchen', 'spice', 'wardrobe', 'desk', 'jewelry', 'jewellery',
      'pen', 'tool', 'toy', 'car', 'travel', 'packing'
    ],
    matchType: 'repurpose',
    requiredSlots: [['notebook', 'journal', 'sketchbook']],
    howToUse: (items) =>
      `Start a rough weekly spread in your ${formatOwnedJoin(items)} first—prove you’ll stick with paper planning before buying a pre-made organiser.`
  },
  {
    id: 'diy_coffee_machine_combo',
    group: 'coffee_latte',
    targetTerms: [
      'coffee machine', 'espresso machine', 'espresso maker', 'coffee maker',
      'nespresso', 'pod machine', 'latte machine', 'cappuccino', 'barista'
    ],
    matchType: 'combo',
    requiredSlots: [
      ['kettle', 'french press', 'moka', 'aeropress', 'pour-over', 'pourover', 'dripper'],
      ['frother', 'milk steamer']
    ],
    howToUse: (items) =>
      `Pair your ${formatOwnedJoin(items)} to brew strong coffee and top it with hot frothed milk for café-style lattes at home first.`
  },
  {
    id: 'diy_coffee_jar_combo',
    group: 'coffee_latte',
    targetTerms: [
      'coffee machine', 'espresso machine', 'espresso maker', 'coffee maker',
      'nespresso', 'pod machine', 'latte machine', 'cappuccino', 'barista'
    ],
    matchType: 'combo',
    requiredSlots: [
      ['french press', 'moka', 'aeropress', 'pour-over', 'pourover', 'kettle'],
      ['mason jar', 'storage jar']
    ],
    howToUse: (items) =>
      items.length >= 2
        ? `Brew with your ${items[0]} and shake warm milk in your ${items[1]} for 30 seconds to make frothed lattes without a machine.`
        : `Use your ${items[0]} to brew coffee and shake warm milk for 30 seconds to make frothed lattes without a machine.`
  },
  {
    id: 'diy_cold_brew',
    group: 'cold_brew',
    targetTerms: ['cold brew', 'iced coffee maker', 'iced coffee machine'],
    matchType: 'repurpose',
    requiredSlots: [['french press', 'mason jar', 'pitcher', 'carafe']],
    howToUse: (items) =>
      `Steep coarse coffee grounds in cold water overnight in your ${formatOwnedJoin(items)}—makes smooth cold brew without another appliance.`
  },
  {
    id: 'diy_milk_frother',
    group: 'milk_frother',
    targetTerms: ['milk frother', 'frother', 'matcha whisk', 'matcha set'],
    matchType: 'repurpose',
    requiredSlots: [['french press', 'mason jar', 'blender', 'immersion blender']],
    howToUse: (items) =>
      `Pump or shake warm milk in your ${formatOwnedJoin(items)} for 20 seconds to whip up café-style foam using gear you already own.`
  },
  {
    id: 'diy_mug_warmer',
    group: 'mug_warmer',
    targetTerms: ['mug warmer', 'ember', 'heated mug', 'self-heating mug', 'cup warmer'],
    matchType: 'repurpose',
    requiredSlots: [['travel mug', 'travel coffee mug', 'insulated bottle', 'thermos', 'flask', 'tumbler']],
    howToUse: (items) =>
      `Pour your hot drink into your ${formatOwnedJoin(items)} at your desk—it stays hot for hours with zero cables.`
  },
  {
    id: 'diy_laptop_stand',
    group: 'laptop_stand',
    targetTerms: ['laptop stand', 'monitor stand', 'monitor riser'],
    matchType: 'repurpose',
    requiredSlots: [['book', 'novel', 'unread books']],
    howToUse: (items) =>
      `Stack a few books from your ${formatOwnedJoin(items)} under your screen for 3 workdays to test whether raising it actually helps.`
  },
  {
    id: 'diy_cable_organiser',
    group: 'cable_organiser',
    targetTerms: [
      'cable organizer', 'cable organiser', 'tech organizer', 'tech organiser',
      'cord organizer', 'cord organiser', 'charger case', 'tech pouch'
    ],
    matchType: 'repurpose',
    requiredSlots: [['pouch', 'toiletry bag', 'canvas tote', 'tote bag']],
    howToUse: (items) =>
      `Corral your cables and adapters inside your ${formatOwnedJoin(items)} first before buying a dedicated tech organiser.`
  },
  {
    id: 'diy_desk_caddy',
    group: 'desk_caddy',
    targetTerms: [
      'desk organizer', 'desk organiser', 'pen holder', 'brush holder',
      'makeup organizer', 'makeup organiser', 'drawer organizer', 'drawer organiser',
      'drawer divider', 'storage caddy'
    ],
    matchType: 'repurpose',
    requiredSlots: [['ceramic mug', 'mug', 'mason jar', 'storage jar', 'food container', 'tupperware', 'mixing bowl']],
    howToUse: (items) =>
      `Declutter first, then repurpose your ${formatOwnedJoin(items)} to hold pens, brushes, or small items instead of buying new bins.`
  },
  {
    id: 'diy_veggie_chopper',
    group: 'veggie_chopper',
    targetTerms: ['veggie chopper', 'vegetable chopper', 'food chopper', 'onion chopper', 'dicer', 'mandoline'],
    matchType: 'combo',
    requiredSlots: [
      ['knife', "chef's knife"],
      ['cutting board', 'chopping board']
    ],
    howToUse: (items) =>
      `Use your ${formatOwnedJoin(items)}—it takes 2 minutes and saves washing and storing a bulky single-use plastic gadget.`
  },
  {
    id: 'diy_steamer',
    group: 'steamer',
    targetTerms: ['food steamer', 'veggie steamer', 'vegetable steamer', 'steamer basket', 'bamboo steamer'],
    matchType: 'combo',
    requiredSlots: [
      ['pot', 'saucepan', 'dutch oven'],
      ['colander', 'strainer']
    ],
    howToUse: (items) =>
      items.length >= 2
        ? `Rest your ${items[1]} over a simmering ${items[0]} with a lid to steam veggies without adding another appliance.`
        : `Simmer water with your ${items[0]} and a lid to steam veggies without adding another appliance.`
  },
  {
    id: 'diy_home_workout',
    group: 'home_workout',
    targetTerms: ['pilates', 'ab roller', 'workout machine', 'stepper', 'walking pad', 'home gym', 'reformer', 'workout kit'],
    matchType: 'combo',
    requiredSlots: [
      ['yoga mat', 'exercise mat'],
      ['resistance band', 'dumbbell', 'kettlebell', 'jump rope', 'foam roller']
    ],
    howToUse: (items) =>
      `Combine your ${formatOwnedJoin(items)} with a free YouTube routine for 2 weeks first—prove the habit sticks before buying bulky gear.`
  },
  {
    id: 'diy_packing_cubes',
    group: 'packing_cubes',
    targetTerms: ['packing cube', 'compression cube', 'travel organizer', 'travel organiser'],
    matchType: 'repurpose',
    requiredSlots: [['mesh laundry bag', 'pouch', 'foldable shopping bag', 'tote bag']],
    howToUse: (items) =>
      `Pack your clothes using your ${formatOwnedJoin(items)} first—they separate and compress outfits just like packing cubes.`
  },
  {
    id: 'diy_smoothie_shaker',
    group: 'smoothie_shaker',
    targetTerms: ['protein shaker', 'shaker bottle', 'portable blender', 'personal blender', 'smoothie cup'],
    matchType: 'combo',
    requiredSlots: [
      ['blender', 'nutribullet', 'immersion blender'],
      ['water bottle', 'tumbler', 'mason jar', 'travel mug']
    ],
    howToUse: (items) =>
      items.length >= 2
        ? `Blend in your ${items[0]} and pour straight into your ${items[1]}—no extra portable gadget to charge or wash.`
        : `Use your ${items[0]} to blend and carry your drink—no extra portable gadget to charge or wash.`
  },
  {
    id: 'diy_library_reading',
    group: 'library_reading',
    targetTerms: ['book', 'novel', 'hardcover', 'paperback', 'audiobook'],
    matchType: 'combo',
    requiredSlots: [
      ['library card'],
      ['e-reader', 'kindle', 'laptop', 'tablet', 'ipad']
    ],
    howToUse: (items) =>
      `Pair your ${formatOwnedJoin(items)} (via Libby or your library app) to borrow it free before buying a copy.`
  },
  {
    id: 'diy_air_fryer_combo',
    group: 'air_fryer',
    targetTerms: ['air fryer', 'airfryer', 'countertop fryer', 'crisper'],
    matchType: 'combo',
    requiredSlots: [
      ['baking sheet', 'baking tray', 'roasting tin'],
      ['wire rack', 'cooling rack']
    ],
    howToUse: (items) =>
      items.length >= 2
        ? `Set your ${items[1]} on your ${items[0]} in a hot oven—elevated airflow gives similar crispiness without losing counter space.`
        : `Use your ${items[0]} in a hot oven—elevated airflow gives similar crispiness without losing counter space.`
  },
  {
    id: 'diy_air_fryer_sheet',
    group: 'air_fryer',
    targetTerms: ['air fryer', 'airfryer', 'countertop fryer', 'crisper'],
    matchType: 'repurpose',
    requiredSlots: [['baking sheet', 'baking tray', 'roasting tin', 'cast iron skillet']],
    howToUse: (items) =>
      `Roast at high heat on your ${formatOwnedJoin(items)} (spread in a single layer) to test whether you really need another countertop appliance.`
  },
  {
    id: 'diy_slow_cooker',
    group: 'slow_cooker',
    targetTerms: ['slow cooker', 'crockpot', 'crock pot', 'rice cooker', 'instant pot', 'multicooker', 'multi-cooker'],
    matchType: 'repurpose',
    requiredSlots: [['dutch oven', 'pot', 'saucepan', 'casserole']],
    howToUse: (items) =>
      `Simmer low-and-slow in your ${formatOwnedJoin(items)} on the stovetop or in the oven before dedicating cupboard space to a single-use cooker.`
  },
  {
    id: 'diy_mood_lighting',
    group: 'mood_lighting',
    targetTerms: [
      'mood lamp', 'sunset lamp', 'ambient lamp', 'ambient light',
      'led strip', 'neon sign', 'night light', 'galaxy projector', 'table lamp'
    ],
    matchType: 'combo',
    requiredSlots: [
      ['desk lamp', 'lamp', 'fairy light'],
      ['candle', 'throw blanket', 'blanket']
    ],
    howToUse: (items) =>
      `Restyle your corner with your ${formatOwnedJoin(items)} tonight for a cozy ambiance refresh before buying another light.`
  },
  {
    id: 'diy_sweater_refresh_combo',
    group: 'knitwear_refresh',
    targetTerms: ['sweater', 'jumper', 'knitwear', 'cardigan', 'pullover', 'wool coat', 'fleece'],
    matchType: 'combo',
    requiredSlots: [
      ['fabric shaver'],
      ['lint roller']
    ],
    howToUse: (items) =>
      `Revive your existing knits with your ${formatOwnedJoin(items)} first—depilling makes an old favourite look brand new for free.`
  },
  {
    id: 'diy_sweater_refresh_single',
    group: 'knitwear_refresh',
    targetTerms: ['sweater', 'jumper', 'knitwear', 'cardigan', 'pullover', 'wool coat', 'fleece'],
    matchType: 'repurpose',
    requiredSlots: [['fabric shaver', 'lint roller']],
    howToUse: (items) =>
      `Give the knits or wool coats already in your closet a quick pass with your ${formatOwnedJoin(items)} before buying a replacement.`
  }
];

function findRecipeMatches(itemName, inventory = []) {
  const matches = [];
  const matchedGroups = new Set();

  for (const recipe of OWNED_ALTERNATIVE_RECIPES) {
    if (recipe.group && matchedGroups.has(recipe.group)) continue;
    if (!matchesTermList(itemName, recipe.targetTerms)) continue;
    if (recipe.excludeTargetTerms && matchesTermList(itemName, recipe.excludeTargetTerms)) continue;

    const chosenNames = [];
    const chosenKeys = new Set();
    let allSlotsSatisfied = true;

    for (const slotTerms of recipe.requiredSlots) {
      const candidates = inventory.filter((owned) => owned?.name && matchesTermList(owned.name, slotTerms));
      if (candidates.length === 0) {
        allSlotsSatisfied = false;
        break;
      }
      // Prefer a distinct item not already chosen for an earlier slot, while still allowing bundled items like "Notebook & pens"
      const pick =
        candidates.find((c) => !chosenKeys.has(c.name.toLowerCase())) || candidates[0];
      const key = pick.name.toLowerCase();
      if (!chosenKeys.has(key)) {
        chosenKeys.add(key);
        chosenNames.push(pick.name);
      }
    }

    if (!allSlotsSatisfied || chosenNames.length === 0) continue;

    if (recipe.group) matchedGroups.add(recipe.group);
    matches.push({
      item: chosenNames.join(' + '),
      items: chosenNames,
      matchType: recipe.matchType || (chosenNames.length >= 2 ? 'combo' : 'repurpose'),
      howToUse: recipe.howToUse(chosenNames, itemName)
    });
  }

  return matches;
}

export function findOwnedInventoryMatches(itemName, category, inventory = []) {
  if (!itemName || !Array.isArray(inventory) || inventory.length === 0) return [];

  const recipeMatches = findRecipeMatches(itemName, inventory);
  const usedByRecipe = new Set(
    recipeMatches.flatMap((m) => m.items.map((name) => name.toLowerCase()))
  );

  const normalizedItemPhrase = normalizePhraseForMatch(itemName);
  const itemTokens = new Set(extractTokens(itemName));
  const itemClusters = getMatchingClusters(itemName);
  const itemClusterIds = new Set(itemClusters.map((c) => c.id));

  const scored = [];
  for (const owned of inventory) {
    if (!owned?.name) continue;
    if (usedByRecipe.has(owned.name.toLowerCase())) continue;

    const ownedTokens = extractTokens(owned.name);
    const sharedTokens = ownedTokens.filter((t) => itemTokens.has(t));
    const ownedClusters = getMatchingClusters(owned.name);
    const sharedCluster = ownedClusters.find((c) => itemClusterIds.has(c.id));

    if (sharedTokens.length === 0 && !sharedCluster) continue;

    const isStrongDuplicate =
      normalizePhraseForMatch(owned.name) === normalizedItemPhrase ||
      sharedTokens.length >= 2 ||
      (itemTokens.size === 1 && ownedTokens.length === 1 && sharedTokens.length === 1);

    const score =
      sharedTokens.length * 4 +
      (sharedCluster ? 3 : 0) +
      (owned.category === category ? 1 : 0);

    const howToUse = sharedCluster
      ? sharedCluster.hint
      : `Directly overlaps with "${itemName}"—see if your existing ${owned.name} already covers 80%+ of this job.`;

    scored.push({
      item: owned.name,
      items: [owned.name],
      matchType: 'duplicate',
      howToUse,
      score,
      isStrongDuplicate
    });
  }

  scored.sort((a, b) => b.score - a.score);
  const toMatch = ({ item, items, matchType, howToUse }) => ({ item, items, matchType, howToUse });
  const strongDuplicates = scored.filter((s) => s.isStrongDuplicate).map(toMatch);
  const otherDuplicates = scored.filter((s) => !s.isStrongDuplicate).map(toMatch);

  return [...strongDuplicates, ...recipeMatches, ...otherDuplicates].slice(0, 3);
}

const PROFILE_MATCH_STOP_WORDS = new Set([
  'after', 'before', 'when', 'with', 'from', 'into', 'over', 'under', 'until',
  'only', 'just', 'that', 'this', 'them', 'then', 'than', 'have', 'been', 'will',
  'never', 'always', 'wait', 'days', 'hours', 'week', 'weeks', 'month', 'months',
  'buying', 'shopping', 'spend', 'spending', 'money', 'price', 'cost', 'worth',
  'item', 'items', 'thing', 'things', 'anything', 'something', 'without', 'really',
  'apps', 'store', 'shop', 'phone', 'online', 'late', 'night', 'click', 'checkout'
]);

function extractProfileMatchTokens(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 4 && !PROFILE_MATCH_STOP_WORDS.has(t));
}

function findMatchingProfileSignal(profile, { item, note, url, category }) {
  if (!profile || typeof profile !== 'object') return { matchedDangerZone: '', matchedRule: '' };
  const haystack = `${item || ''} ${note || ''} ${url || ''} ${category || ''}`.toLowerCase();
  const hasToken = (tok) => new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(haystack);

  let matchedDangerZone = '';
  if (Array.isArray(profile.dangerZones)) {
    for (const zone of profile.dangerZones) {
      const cleaned = String(zone || '').trim();
      if (!cleaned) continue;
      const tokens = extractProfileMatchTokens(cleaned);
      if (tokens.some(hasToken)) {
        matchedDangerZone = cleaned;
        break;
      }
    }
  }

  let matchedRule = '';
  if (Array.isArray(profile.personalRules)) {
    for (const rule of profile.personalRules) {
      const cleaned = String(rule || '').trim();
      if (!cleaned) continue;
      const tokens = extractProfileMatchTokens(cleaned);
      if (tokens.some(hasToken)) {
        matchedRule = cleaned;
        break;
      }
    }
  }

  return { matchedDangerZone, matchedRule };
}

export function generateFallbackVerdict({
  item,
  price,
  category,
  trigger,
  note = '',
  url = '',
  hoursWorked,
  currency,
  bluntness,
  inventory = [],
  coolingList = [],
  goalName = '',
  goalTarget = 0,
  estimatedUses = 0,
  monthlyBudget = 0,
  thisMonthSpent = 0,
  skipStreak = 0,
  categoryRegrets = [],
  categoryWorthIts = [],
  categoryRegretDetails = [],
  topRegretReasons = [],
  profile = null
}) {
  const rawOwnedMatches = findOwnedInventoryMatches(item, category, inventory);
  const hasOwnedOverlap = rawOwnedMatches.length > 0;
  const combinedItemNote = `${item} ${note}`;
  const excusePattern = detectExcusePattern(note, item);
  const isReplacingBroken = trigger === 'problem' && excusePattern === 'broken';
  const isGift = excusePattern === 'gift';
  const hasUrgentCue = trigger === 'problem' && URGENT_NEED_PATTERN.test(combinedItemNote);

  const ownedMatches = isReplacingBroken
    ? rawOwnedMatches.map((m) => {
        const matchType = m.matchType || 'duplicate';
        return {
          item: m.item,
          items: Array.isArray(m.items) && m.items.length > 0 ? m.items : [m.item],
          matchType,
          howToUse:
            matchType === 'duplicate'
              ? 'Confirm whether your existing one can be safely repaired or covered under warranty before replacing.'
              : m.howToUse
        };
      })
    : rawOwnedMatches;

  const budgetRemaining = monthlyBudget > 0 ? monthlyBudget - thisMonthSpent - price : null;
  const isOverBudget = monthlyBudget > 0 && budgetRemaining < 0;
  const goalPct = goalName && goalTarget > 0 ? (price / goalTarget) * 100 : 0;
  const costPerUse = estimatedUses > 0 ? price / estimatedUses : 0;
  const safeCooling = Array.isArray(coolingList) ? coolingList : [];
  const sameCategoryCooling = safeCooling.filter((c) => c.category === category);
  const totalCoolingSpend = safeCooling.reduce((sum, c) => sum + (Number(c.price) || 0), 0);
  const hasCategoryRegret = Array.isArray(categoryRegrets) && categoryRegrets.length > 0;
  const hasCategoryWorthIt = Array.isArray(categoryWorthIts) && categoryWorthIts.length > 0;
  const isEmotionalTrigger = trigger !== 'problem';
  const { matchedDangerZone, matchedRule } = findMatchingProfileSignal(profile, {
    item,
    note,
    url,
    category
  });

  const hasRedFlag =
    hasOwnedOverlap ||
    isOverBudget ||
    hasCategoryRegret ||
    sameCategoryCooling.length > 0 ||
    Boolean(matchedDangerZone) ||
    Boolean(matchedRule) ||
    goalPct >= 10 ||
    costPerUse >= 10 ||
    excusePattern === 'shipping' ||
    excusePattern === 'social';

  let verdictTier = 'pause';
  let recommendedPauseHours = 72;

  if (
    trigger === 'problem' &&
    hasUrgentCue &&
    (!hasOwnedOverlap || isReplacingBroken) &&
    !isOverBudget &&
    hoursWorked <= 5
  ) {
    verdictTier = 'reasonable';
    recommendedPauseHours = 0;
  } else if (
    !isGift &&
    ((isEmotionalTrigger && hasRedFlag) || (trigger === 'problem' && hasOwnedOverlap && !hasUrgentCue))
  ) {
    verdictTier = 'skip';
    recommendedPauseHours = hoursWorked > 5 || isOverBudget ? 168 : 72;
  } else {
    verdictTier = 'pause';
    if (hoursWorked > 5 || isOverBudget || hasCategoryRegret) {
      recommendedPauseHours = 168;
    } else if (hoursWorked < 1.5 && (trigger === 'problem' || isGift) && sameCategoryCooling.length === 0) {
      recommendedPauseHours = 24;
    } else {
      recommendedPauseHours = 72;
    }
  }

  const seed = `${item}|${category}|${trigger}|${verdictTier}`;
  const headlinesByTier = {
    skip: {
      gentle: [
        `Good moment to pass on "${item}" for now.`,
        `You can safely skip "${item}" today.`
      ],
      playful: [
        `Put the card down—"${item}" is a distraction.`,
        `Close the tab—"${item}" isn't worth the clutter.`
      ],
      savage: [
        `Skip "${item}" and stop funding billionaire yachts.`,
        `Hard pass—"${item}" is textbook checkout bait.`
      ]
    },
    pause: {
      gentle: [
        `Not urgent—park "${item}" and check back later.`,
        `Sleep on "${item}" before spending a penny.`
      ],
      playful: [
        `Pause first—let "${item}" earn its spot.`,
        `Cool off first—see if "${item}" survives the wait.`
      ],
      savage: [
        `Park "${item}"—if it's real, it'll survive a cooldown.`,
        `Wait it out—"${item}" isn't running away.`
      ]
    },
    reasonable: {
      gentle: [
        `Seems genuinely needed—just keep it simple.`,
        `Fair necessity—stick to a practical option.`
      ],
      playful: [
        `Fair buy—grab what you need and skip the extras.`,
        `This one checks out—just dodge the upsells.`
      ],
      savage: [
        `Annoyingly reasonable—buy the basic version, nothing else.`,
        `Fine, you win this one—no checkout add-ons.`
      ]
    }
  };

  const tierHeadlines = headlinesByTier[verdictTier] || headlinesByTier.pause;
  const headline = pickVariant(seed, tierHeadlines[bluntness] || tierHeadlines.playful);

  // Priority-ranked context signals: pick at most 2 sharp signals so the card stays concise
  const rankedSignals = [];
  if (matchedRule) {
    rankedSignals.push(`Remember your own rule: "${matchedRule}".`);
  }
  if (matchedDangerZone) {
    rankedSignals.push(`Heads up: this hits one of your danger zones (${matchedDangerZone}).`);
  }
  if (isOverBudget) {
    rankedSignals.push(
      `This pushes you ${formatMoney(Math.abs(budgetRemaining), currency)} over your ${formatMoney(monthlyBudget, currency)} monthly fun budget.`
    );
  }
  if (sameCategoryCooling.length > 0) {
    const parkedNames = sameCategoryCooling
      .slice(0, 2)
      .map((c) => c.name)
      .join(' & ');
    rankedSignals.push(`You already have ${parkedNames} cooling off in ${category}.`);
  } else if (safeCooling.length >= 3) {
    rankedSignals.push(
      `You already have ${safeCooling.length} items (${formatMoney(totalCoolingSpend, currency)}) cooling off—would you pick this over them?`
    );
  }
  if (hasCategoryRegret) {
    const detail = Array.isArray(categoryRegretDetails) ? categoryRegretDetails[0] : null;
    const reasonSuffix =
      detail && Array.isArray(detail.reasons) && detail.reasons.length > 0
        ? ` (${detail.reasons[0].toLowerCase()})`
        : '';
    rankedSignals.push(`You already regretted buying ${categoryRegrets[0]} in ${category}${reasonSuffix}.`);
  }
  if (goalPct >= 3) {
    rankedSignals.push(`That's ${goalPct.toFixed(1)}% of your "${goalName}" goal.`);
  }
  if (costPerUse > 0) {
    rankedSignals.push(`At ${estimatedUses} uses/yr, that's ${formatMoney(costPerUse, currency)} per use.`);
  }
  if (verdictTier !== 'reasonable' && skipStreak >= 2) {
    rankedSignals.push(`You're on a ${skipStreak}-impulse skip streak—protect it.`);
  }
  if (rankedSignals.length === 0 && Array.isArray(topRegretReasons) && topRegretReasons.length > 0 && verdictTier !== 'reasonable') {
    rankedSignals.push(`Your #1 past regret pattern is "${topRegretReasons[0].reason}"—check if this fits it.`);
  }
  if (rankedSignals.length === 0 && hasCategoryWorthIt && verdictTier === 'pause') {
    rankedSignals.push(`You've been happy with ${categoryWorthIts[0]} before, so a short pause will tell if this measures up.`);
  }
  if (rankedSignals.length === 0 && monthlyBudget > 0 && budgetRemaining !== null) {
    rankedSignals.push(
      `It would leave ${formatMoney(budgetRemaining, currency)} in your ${formatMoney(monthlyBudget, currency)} monthly fun budget.`
    );
  }

  const topSignals = rankedSignals.slice(0, 2).join(' ');

  let baseReality = '';
  if (verdictTier === 'reasonable') {
    baseReality = `Replacing an urgent essential isn't impulse shopping—just pick a practical version without paying a hype markup.`;
  } else if (isGift) {
    baseReality = `Thoughtful gifts are lovely, just park "${item}" briefly to confirm it fits your budget and isn't a last-minute panic buy.`;
  } else if (excusePattern === 'shipping') {
    baseReality = `Spending ${formatMoney(price, currency)} on "${item}" just to unlock free shipping is still losing money.`;
  } else if (excusePattern === 'social') {
    baseReality = `You're paying ${formatMoney(price, currency)} for a viral clip engineered to make a normal life feel incomplete.`;
  } else if (excusePattern === 'sale') {
    baseReality = `A discount on "${item}" isn't saving money if you weren't planning to buy it yesterday—you're still spending ${formatMoney(price, currency)}.`;
  } else if (excusePattern === 'comfort') {
    baseReality = `You do deserve a break—just not one that drains ${formatMoney(price, currency)} and leaves clutter behind tomorrow.`;
  } else if (excusePattern === 'aspiration') {
    baseReality = `Buying "${item}" feels like starting the habit, but the routine has to come before the gear.`;
  } else if (hasOwnedOverlap) {
    const primaryMatch = ownedMatches[0];
    if (primaryMatch.matchType === 'combo') {
      baseReality = `You can already combine your ${primaryMatch.item} to cover most of what "${item}" does.`;
    } else if (primaryMatch.matchType === 'repurpose') {
      baseReality = `You can repurpose your ${primaryMatch.item} first before spending ${formatMoney(price, currency)} on "${item}".`;
    } else {
      baseReality = `You already own ${primaryMatch.item}, which covers most of what "${item}" promises to do.`;
    }
  } else if (hoursWorked < 0.75 && isEmotionalTrigger) {
    baseReality = `Small ${formatMoney(price, currency)} buys feel painless individually, which is exactly how they quietly drain your budget.`;
  } else {
    const triggerLines = {
      boredom: `Boredom makes scrolling look like a shopping list—"${item}" is chasing a quick hit, not a real gap.`,
      stress: `A rough day makes spending feel like relief, but "${item}" won't fix what stressed you out.`,
      fomo: `A sale on "${item}" isn't saving money if you weren't planning to buy it yesterday.`,
      aesthetic: `You're picturing a fantasy version of your routine—"${item}" won't magically create the vibe by itself.`,
      problem: `Even for a real annoyance, wait to prove you can't solve it with a free tweak first.`
    };
    baseReality = triggerLines[trigger] || triggerLines.boredom;
    if (hoursWorked >= 3 && !topSignals) {
      baseReality += ` At ${formatHours(hoursWorked)} of work, it deserves a real cooldown.`;
    }
  }

  const realityCheck = [baseReality, topSignals].filter(Boolean).join(' ');
  const freeAlternatives = getSmartFreeAlternatives(item, category, currency);
  const inventoryPrompt = hasOwnedOverlap ? '' : getSmartInventoryPrompt(item, category);

  let triggerAction = '';
  if (verdictTier === 'reasonable') {
    triggerAction = 'Buy only this essential item and close the tab before upsells sneak in.';
  } else if (excusePattern === 'shipping') {
    triggerAction = 'Pay the shipping fee or drop the extra item—it is almost always cheaper overall.';
  } else if (isGift) {
    triggerAction = 'Sleep on it 24h and double-check if a handmade, shared, or simpler gift would mean more.';
  } else if (
    hasOwnedOverlap &&
    !isReplacingBroken &&
    trigger === 'problem' &&
    ownedMatches[0].matchType !== 'duplicate'
  ) {
    triggerAction = `Test your ${ownedMatches[0].item} workaround for 3 days first—only revisit "${item}" if it genuinely falls short.`;
  } else {
    const actionsByTrigger = {
      boredom: 'Close the tab and take a 10-minute screen break—see if you even remember it later.',
      stress: `Step away from checkout and do one ${currency}0 decompress ritual first.`,
      fomo: 'Let this sale expire—if you would still pay full price next week, revisit it then.',
      aesthetic: `Clear and restyle one existing space or outfit tonight for a ${currency}0 refresh.`,
      problem: 'Track how many times this actually slows you down over the next 3 days before buying.'
    };
    triggerAction = actionsByTrigger[trigger] || actionsByTrigger.boredom;
  }

  const forecastVariants = {
    reasonable: [
      `You'll use "${item}" regularly and forget the price—as long as you stick to just this.`,
      `Quietly doing its job every week with zero buyer's remorse.`
    ],
    pause: [
      `If you still miss "${item}" after cooling off, buy guilt-free; if not, you keep ${formatMoney(price, currency)}.`,
      `By day 30 you'll either forget it existed or know for certain it earned the spend.`
    ],
    skip: [
      `Likely sitting untouched in a drawer while you wish you still had that ${formatMoney(price, currency)}.`,
      `The novelty fades by next weekend, leaving clutter where ${formatMoney(price, currency)} used to be.`
    ]
  };
  const thirtyDayForecast = pickVariant(`${seed}|forecast`, forecastVariants[verdictTier] || forecastVariants.pause);

  return {
    verdictTier,
    recommendedPauseHours,
    headline,
    realityCheck,
    ownedMatches,
    inventoryPrompt,
    freeAlternatives,
    triggerAction,
    thirtyDayForecast,
    isOfflineFallback: true
  };
}

function hashSuggestionKey(str, seed) {
  let h = 2166136261 ^ (seed * 16777619);
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function generateLocalInventorySuggestions({
  inventory = [],
  dismissedNames = [],
  excludeNames = [],
  limit = 6,
  seed = 0
} = {}) {
  const safeInventory = Array.isArray(inventory) ? inventory : [];
  if (safeInventory.length === 0) return [];

  const ownedSet = new Set(
    safeInventory
      .map((i) => String(i?.name || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const ownedCategories = new Set(
    safeInventory
      .map((i) => i?.category)
      .filter(Boolean)
  );
  const dismissedSet = new Set(
    (Array.isArray(dismissedNames) ? dismissedNames : [])
      .map((n) => String(n || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const excludedSet = new Set(
    (Array.isArray(excludeNames) ? excludeNames : [])
      .map((n) => String(n || '').trim().toLowerCase())
      .filter(Boolean)
  );

  const tier1 = [];
  const tier2 = [];
  const tier3 = [];
  const seenKeys = new Set();

  const tryAdd = (bucket, sug) => {
    const key = sug.name.toLowerCase();
    if (ownedSet.has(key) || dismissedSet.has(key) || seenKeys.has(key)) return;
    seenKeys.add(key);
    bucket.push({ ...sug });
  };

  for (const rule of SMART_ASSOCIATIONS) {
    const hasTrigger = safeInventory.some((owned) => {
      const lower = String(owned?.name || '').toLowerCase();
      return rule.triggers.some((t) => lower.includes(t));
    });
    if (hasTrigger) {
      for (const sug of rule.suggestions) {
        tryAdd(tier1, sug);
      }
    }
  }

  for (const rule of SMART_ASSOCIATIONS) {
    for (const sug of rule.suggestions) {
      if (ownedCategories.has(sug.category)) {
        tryAdd(tier2, sug);
      }
    }
  }

  for (const rule of SMART_ASSOCIATIONS) {
    for (const sug of rule.suggestions) {
      tryAdd(tier3, sug);
    }
  }

  const orderTier = (items) => {
    if (seed <= 0) return items;
    return [...items].sort(
      (a, b) => hashSuggestionKey(a.name.toLowerCase(), seed) - hashSuggestionKey(b.name.toLowerCase(), seed)
    );
  };

  // Prioritize trigger matches -> category matches -> general household staples
  const prioritized = [...orderTier(tier1), ...orderTier(tier2)];
  const includeGeneral = seed > 0 || prioritized.length < limit;
  const fullPool = includeGeneral ? [...prioritized, ...orderTier(tier3)] : prioritized;

  const unseen = fullPool.filter((s) => !excludedSet.has(s.name.toLowerCase()));
  const previouslySeen = fullPool.filter((s) => excludedSet.has(s.name.toLowerCase()));

  const result = [];
  for (const item of unseen) {
    result.push(item);
    if (result.length >= limit) return result;
  }
  for (const item of previouslySeen) {
    result.push(item);
    if (result.length >= limit) return result;
  }

  return result;
}

