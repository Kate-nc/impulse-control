import { QUICK_ADD_PACKS, SMART_ASSOCIATIONS } from '../data/catalog.js';

const GENERIC_TOKENS = new Set([
  'the', 'and', 'for', 'with', 'new', 'old', 'mini', 'pro', 'max', 'plus', 'set',
  'pair', 'kit', 'pack', 'box', 'extra', 'small', 'large', 'big', 'cute', 'nice',
  'best', 'good', 'great', 'luxury', 'fancy', 'basic', 'everyday', 'daily', 'my',
  'replacement', 'portable', 'electric', 'wireless', 'smart', 'ceramic', 'glass',
  'metal', 'wooden', 'stainless', 'steel', 'plastic', 'cotton', 'leather', 'wool',
  'linen', 'silk', 'denim', 'canvas', 'beige', 'white', 'black', 'grey', 'gray',
  'blue', 'green', 'red', 'pink', 'brown', 'waterproof', 'ergonomic', 'vertical',
  'compact', 'travel', 'home', 'organic', 'natural', 'minimalist', 'modern',
  'vintage', 'aesthetic', 'sleek', 'ultra', 'reusable', 'scented', 'framed',
  'mechanical', 'insulated', 'foldable', 'zippered', 'spare', 'non-stick',
  'coated', 'light', 'warm', 'warmer', 'holder', 'cover', 'case', 'stand',
  'organizer', 'organiser', 'caddy', 'rack', 'tray', 'bin', 'basket', 'item',
  'gift', 'mystery', 'thing', 'stuff', 'voucher', 'card', 'box', 'bundle', 'set'
]);

// Explicit category mapping for SMART_ASSOCIATIONS triggers that span categories
const SMART_TRIGGER_CATEGORY_OVERRIDES = {
  book: 'Books & Media',
  kindle: 'Books & Media',
  'e-reader': 'Books & Media',
  streaming: 'Books & Media',
  library: 'Books & Media',
  sketchbook: 'Hobbies & Fitness',
  marker: 'Hobbies & Fitness',
  switch: 'Tech & Desk',
  console: 'Tech & Desk',
  playstation: 'Tech & Desk',
  xbox: 'Tech & Desk',
  camera: 'Tech & Desk'
};

// Functional cluster supplements (mirroring fallback.js clusters) for common items not already in SMART_ASSOCIATIONS triggers
const EXTRA_CATEGORY_TERMS = {
  'Kitchen & Home': [
    'pour-over', 'pourover', 'dripper', 'aeropress', 'chemex', 'teapot', 'infuser',
    'frother', 'milk steamer', 'pitcher', 'carafe', 'wok', 'dutch oven', 'casserole',
    'saucepan', 'frying pan', 'cake tin', 'loaf pan', 'muffin tin', 'roasting tin',
    'baking tray', 'chopping board', 'mandoline', 'food processor', 'chopper',
    'mixer', 'nutribullet', 'toaster', 'juicer', 'rice cooker', 'slow cooker',
    'crockpot', 'instant pot', 'steamer', 'tupperware', 'lunchbox', 'lunch box',
    'mason jar', 'storage jar', 'water filter', 'brita', 'tumbler', 'colander',
    'strainer', 'spatula', 'whisk'
  ],
  'Wardrobe & Shoes': [
    'shoe', 'sandal', 'heel', 'slipper', 'clog', 'cardigan', 'blazer', 'parka',
    'trench', 'puffer', 'fleece', 't-shirt', 'blouse', 'jumper', 'knitwear',
    'pullover', 'sweatshirt', 'trouser', 'pant', 'legging', 'short', 'skirt',
    'jogger', 'chino', 'sock', 'scarf', 'glove', 'beanie', 'hat', 'belt', 'pyjama',
    'pajama', 'lingerie', 'underwear', 'activewear'
  ],
  'Beauty & Skincare': [
    'moisturiser', 'toner', 'balm', 'cream', 'lotion', 'exfoliant', 'retinol',
    'mask', 'hairdryer', 'straightener', 'curler', 'curling iron', 'hair brush',
    'hair diffuser', 'cologne', 'fragrance', 'body mist', 'shampoo', 'conditioner',
    'lipstick', 'mascara', 'concealer', 'foundation', 'blush', 'eyeliner', 'skincare'
  ],
  'Tech & Desk': [
    'earbud', 'airpod', 'earphone', 'headset', 'speaker', 'charger', 'charging cable',
    'power adapter', 'usb-c', 'lightning cable', 'portable battery', 'battery pack',
    'dongle', 'docking station', 'monitor arm', 'phone stand', 'tablet stand',
    'trackpad', 'wrist rest', 'webcam', 'smartwatch', 'apple watch', 'garmin',
    'fitbit', 'gamepad', 'steam deck', 'phone case', 'screen protector', 'mousepad',
    'hard drive', 'ssd', 'router', 'microphone', 'desk mat', 'ergonomic mouse'
  ],
  'Books & Media': [
    'novel', 'audiobook', 'ereader', 'hardcover', 'paperback', 'manga', 'comic',
    'cookbook', 'magazine', 'vinyl', 'record', 'podcast', 'subscription', 'ebook'
  ],
  'Hobbies & Fitness': [
    'kettlebell', 'barbell', 'pull-up bar', 'exercise mat', 'skipping rope',
    'pilates', 'treadmill', 'walking pad', 'ab roller', 'stepper', 'reformer',
    'crochet', 'knitting', 'yarn', 'watercolor', 'watercolour', 'acrylic paint',
    'paintbrush', 'easel', 'guitar', 'ukulele', 'piano', 'sewing', 'embroidery',
    'camping', 'tent', 'sleeping bag', 'hiking', 'climbing', 'tennis', 'badminton'
  ],
  'Home Decor': [
    'lantern', 'fairy light', 'reed diffuser', 'oil diffuser', 'aroma diffuser',
    'cushion', 'curtain', 'poster', 'print', 'planter', 'mirror', 'coaster',
    'doormat', 'tapestry', 'bedding', 'duvet', 'bedsheet', 'clock', 'sculpture',
    'mood lamp', 'sunset lamp', 'table lamp', 'floor lamp'
  ],
  'Everyday Carry': [
    'pouch', 'purse', 'crossbody', 'satchel', 'weekender', 'duffel', 'fanny pack',
    'messenger bag', 'journal', 'planner', 'fountain pen', 'raincoat', 'poncho',
    'magsafe wallet', 'keychain', 'lanyard', 'cardholder', 'card holder', 'eyewear',
    'shades', 'flask'
  ]
};

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeToken(word) {
  let clean = String(word || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (clean.length > 4 && clean.endsWith('ies')) {
    clean = `${clean.slice(0, -3)}y`;
  } else if (clean.length > 3 && clean.endsWith('s') && !clean.endsWith('ss')) {
    clean = clean.slice(0, -1);
  }
  return clean;
}

function extractTokens(text, dropGeneric = true) {
  const rawParts = String(text || '').toLowerCase().split(/[^a-z0-9-]+/);
  const result = [];
  for (const part of rawParts) {
    if (!part) continue;
    const whole = normalizeToken(part);
    if (whole.length >= 2 && (!dropGeneric || !GENERIC_TOKENS.has(whole))) {
      result.push(whole);
    }
    if (part.includes('-')) {
      for (const sub of part.split('-')) {
        const subNorm = normalizeToken(sub);
        if (subNorm.length >= 2 && (!dropGeneric || !GENERIC_TOKENS.has(subNorm))) {
          result.push(subNorm);
        }
      }
    }
  }
  return [...new Set(result)];
}

function normalizePhrase(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9'-]+/)
    .map(normalizeToken)
    .filter(Boolean)
    .join(' ');
}

function hasWholeTermMatch(lowerText, normPhrase, tokenSet, term) {
  const cleanTerm = String(term || '').trim().toLowerCase();
  if (!cleanTerm) return false;
  if (cleanTerm.includes(' ')) {
    if (new RegExp(`\\b${escapeRegex(cleanTerm)}\\b`, 'i').test(lowerText)) return true;
    const normTerm = normalizePhrase(cleanTerm);
    return Boolean(normTerm) && new RegExp(`\\b${escapeRegex(normTerm)}\\b`, 'i').test(normPhrase);
  }
  const norm = normalizeToken(cleanTerm);
  return norm.length >= 2 && tokenSet.has(norm);
}

function getRulePrimaryCategory(rule) {
  const counts = new Map();
  for (const sug of rule.suggestions || []) {
    if (!sug?.category) continue;
    counts.set(sug.category, (counts.get(sug.category) || 0) + 1);
  }
  let best = '';
  let bestCount = 0;
  for (const [cat, count] of counts.entries()) {
    if (count > bestCount) {
      best = cat;
      bestCount = count;
    }
  }
  return best;
}

const ASSOCIATION_RULES_WITH_CATEGORY = SMART_ASSOCIATIONS.map((rule) => ({
  ...rule,
  primaryCategory: getRulePrimaryCategory(rule)
}));

/**
 * Pure helper that suggests a category from an item name by matching against
 * QUICK_ADD_PACKS, SMART_ASSOCIATIONS, and functional cluster keywords.
 * Returns a category string when there is a confident single winner, or '' otherwise.
 */
export function inferCategory(name) {
  const trimmed = String(name || '').trim();
  if (trimmed.length < 2) return '';

  const lower = trimmed.toLowerCase();
  const normPhrase = normalizePhrase(lower);
  const allTokens = new Set(extractTokens(lower, false));
  const meaningfulTokens = new Set(extractTokens(lower, true));

  const scores = new Map();
  const addScore = (category, points) => {
    if (!category || category === 'Other' || points <= 0) return;
    scores.set(category, (scores.get(category) || 0) + points);
  };

  // 1. Match against QUICK_ADD_PACKS
  for (const [category, items] of Object.entries(QUICK_ADD_PACKS)) {
    for (const packItem of items) {
      if (hasWholeTermMatch(lower, normPhrase, allTokens, packItem)) {
        addScore(category, packItem.includes(' ') ? 14 : 6);
        continue;
      }
      const packTokens = extractTokens(packItem, true);
      let overlap = 0;
      for (const tok of packTokens) {
        if (meaningfulTokens.has(tok)) overlap += 1;
      }
      if (overlap >= 2) {
        addScore(category, 6);
      } else if (overlap === 1 && packTokens.length === 1) {
        addScore(category, 5);
      }
    }
  }

  // 2. Match against SMART_ASSOCIATIONS triggers and suggestion names
  for (const rule of ASSOCIATION_RULES_WITH_CATEGORY) {
    for (const trigger of rule.triggers || []) {
      if (hasWholeTermMatch(lower, normPhrase, allTokens, trigger)) {
        const cat = SMART_TRIGGER_CATEGORY_OVERRIDES[trigger] || rule.primaryCategory;
        addScore(cat, trigger.includes(' ') ? 7 : 5);
      }
    }
    for (const sug of rule.suggestions || []) {
      if (sug?.name && hasWholeTermMatch(lower, normPhrase, allTokens, sug.name)) {
        addScore(sug.category, 8);
      }
    }
  }

  // 3. Match against supplemental functional cluster terms
  for (const [category, terms] of Object.entries(EXTRA_CATEGORY_TERMS)) {
    for (const term of terms) {
      if (hasWholeTermMatch(lower, normPhrase, allTokens, term)) {
        addScore(category, term.includes(' ') ? 7 : 4);
      }
    }
  }

  if (scores.size === 0) return '';

  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  const [topCategory, topScore] = ranked[0];
  const secondScore = ranked.length > 1 ? ranked[1][1] : 0;

  // Require a confident match and avoid guessing on ties
  if (topScore < 4 || topScore === secondScore) return '';
  return topCategory;
}
