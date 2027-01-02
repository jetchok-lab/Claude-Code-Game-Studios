// Dresses the studio. Pure data: nothing here knows how the body parts are drawn.
// Every agent draws a few dozen candidate looks from their role's wardrobe, seeded by
// their id, and keeps the one least like everybody dressed before them. The same roster
// therefore always gives the same people.

/** Small stable hash, so appearance depends on the agent id alone. */
export function seedFrom(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return hash >>> 0;
}
export function randomFrom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- Colours ----------------------------------------------------------------------------
const SKIN = ['#dcae8d', '#d09f7a', '#c48c66', '#b07a55', '#94613f', '#744a31', '#583726'];
/** Studio cloth colours: muted, and mostly dark, so the office lighting still leads. */
const CLOTH = {
  ink: '#22252d', charcoal: '#34363d', graphite: '#50535c', stone: '#7f7a72', bone: '#a89f8d', navy: '#22304f',
  denim: '#456084', slate: '#456069', teal: '#2c6262', sage: '#6d7b62', olive: '#585b3b', camel: '#8d6b44',
  ochre: '#a17631', rust: '#8a432b', burgundy: '#672838', plum: '#55395c', lilac: '#7b7199', rose: '#9d646c',
};
/** [top, second colour, trousers]. Chosen by eye, so any draw is a sensible outfit. */
const COMBOS = [
  ['olive', 'bone', 'ink'], ['ink', 'stone', 'graphite'], ['camel', 'ink', 'navy'], ['burgundy', 'bone', 'charcoal'],
  ['teal', 'ink', 'stone'], ['bone', 'ink', 'olive'], ['plum', 'stone', 'ink'], ['rust', 'navy', 'charcoal'],
  ['denim', 'bone', 'camel'], ['sage', 'charcoal', 'ink'], ['lilac', 'ink', 'charcoal'], ['ochre', 'ink', 'denim'],
  ['stone', 'burgundy', 'ink'], ['navy', 'bone', 'stone'], ['rose', 'charcoal', 'navy'], ['slate', 'bone', 'graphite'],
  ['charcoal', 'rust', 'olive'], ['graphite', 'lilac', 'ink'], ['ink', 'bone', 'camel'], ['charcoal', 'teal', 'denim'],
];
const DIRECTOR_COMBOS = [['ink', 'bone', 'ink'], ['burgundy', 'ink', 'charcoal'], ['navy', 'stone', 'ink'], ['camel', 'ink', 'ink'], ['plum', 'ink', 'ink'], ['charcoal', 'burgundy', 'charcoal']];
const HAIR_COLORS = {
  black: '#16161c', soft: '#26201f', brown: '#4a2f22', chestnut: '#6b3c25', honey: '#8f6a42', blond: '#b09465',
  silver: '#6d7382', ash: '#54504e', indigo: '#2f4170', violet: '#5b4280', rose: '#9c5570', teal: '#2d6a6e', copper: '#9a4a26',
};
const NATURAL = ['black', 'black', 'soft', 'soft', 'brown', 'brown', 'chestnut', 'honey', 'ash'];
const DYED = ['blond', 'silver', 'indigo', 'violet', 'rose', 'teal', 'copper'];
const SHOES = ['#262932', '#4b4e57', '#6a4a33', '#8c887f', '#5a2b33', '#2b3a55'];

/** Restrained engine accents. The office has no fixed engine colours, so these are defined here. */
export const ENGINE_COLORS = { godot: '#4f9fd8', unity: '#b9c2d0', unreal: '#c98a55' };
export const engineOf = (id) => (/^godot/.test(id) ? 'godot' : /^unity/.test(id) ? 'unity' : /^(ue|unreal)-/.test(id) ? 'unreal' : null);

// ---- Wardrobes --------------------------------------------------------------------------
/** What each role picks from. Repeats make an item more likely. `null` means none. */
const WARDROBES = {
  director: {
    tops: ['blazer', 'softBlazer', 'coat'], trousers: ['slim', 'straight'], shoes: ['loafer', 'boot'],
    hats: [null], ears: [null, 'earrings', 'earpiece'], carry: [null, null, 'scarf'],
  },
  programming: {
    tops: ['hoodie', 'hoodie', 'bomber', 'parka', 'tee', 'jacket', 'crop', 'utility', 'overshirt', 'knit'],
    trousers: ['slim', 'straight', 'wide', 'cargo', 'cropped'], shoes: ['sneaker', 'sneaker', 'boot'],
    hats: [null, null, null, null, null, null, 'beanie', 'cap', 'hoodUp'], ears: ['headphones', 'headphones', 'neckphones', 'catphones', null],
    carry: [null, null, 'backpack', 'strap', 'watch'],
  },
  engine: {
    tops: ['utility', 'bomber', 'jacket', 'hoodie', 'overshirt', 'vest', 'parka', 'tee'],
    trousers: ['cargo', 'cargo', 'straight', 'slim', 'wide'], shoes: ['boot', 'sneaker'],
    hats: [null, null, null, null, null, 'cap', 'beanie', 'headband'], ears: ['headphones', 'neckphones', 'earpiece', null],
    carry: [null, 'toolPouch', 'backpack', 'watch'],
  },
  design: {
    tops: ['haori', 'cardigan', 'knit', 'dungarees', 'crop', 'shirt', 'sweater'], trousers: ['wide', 'culotte', 'cropped', 'slim'],
    shoes: ['sneaker', 'loafer', 'boot'], hats: [null, null, null, null, 'beret', 'bucket'], ears: [null, 'earrings', 'neckphones'],
    carry: [null, 'scarf', 'strap', 'watch'],
  },
  art: {
    tops: ['dungarees', 'haori', 'knit', 'crop'], trousers: ['wide', 'cropped', 'culotte'], shoes: ['sneaker', 'boot'],
    hats: ['beret', 'headband', null, null], ears: [null, 'earrings'], carry: ['strap', 'scarf', null],
  },
  audio: {
    tops: ['bomber', 'tee', 'overshirt', 'crop'], trousers: ['slim', 'wide', 'cropped'], shoes: ['sneaker', 'boot'],
    hats: [null], ears: ['headphones', 'neckphones'], carry: [null, 'backpack', 'watch'],
  },
  narrative: {
    tops: ['cardigan', 'shirt', 'softBlazer', 'sweater', 'haori'], trousers: ['straight', 'culotte', 'slim', 'wide'], shoes: ['loafer', 'boot'],
    hats: [null, null, null, 'beret'], ears: [null, 'earrings'], carry: ['scarf', 'strap', null],
  },
  qa: {
    tops: ['utility', 'vest', 'overshirt', 'jacket'], trousers: ['cargo', 'cargo', 'straight'], shoes: ['boot', 'sneaker'],
    hats: [null, null, null, 'cap', 'beanie'], ears: ['headset', 'headset', 'neckphones'], carry: ['toolPouch', 'backpack', 'strap', null],
  },
  release: {
    tops: ['vest', 'utility', 'parka', 'overshirt'], trousers: ['cargo', 'straight'], shoes: ['boot'],
    hats: [null, null, 'cap', 'beanie'], ears: ['headset', 'earpiece'], carry: ['toolPouch', 'backpack', null],
  },
  localization: {
    tops: ['shirt', 'cardigan', 'sweater', 'jacket', 'knit'], trousers: ['straight', 'culotte', 'cropped', 'slim'], shoes: ['loafer', 'sneaker'],
    hats: [null, null, null, null, 'bucket'], ears: ['headset', 'earpiece', 'earrings', null], carry: ['lanyard', 'scarf', 'strap'],
  },
};
/** Leads keep their department's style with a layered top. */
const LEAD_TOPS = {
  programming: ['bomber', 'jacket', 'overshirt'], design: ['haori', 'cardigan'], art: ['haori', 'coat'], audio: ['bomber', 'coat'],
  narrative: ['softBlazer', 'coat'], qa: ['vest', 'jacket'], release: ['parka', 'vest'], localization: ['cardigan', 'softBlazer'],
};
const HAIR = {
  feminine: ['long', 'hime', 'bun', 'ponytail', 'twintails', 'halfup', 'braid', 'medium', 'pixie', 'curly'],
  masculine: ['short', 'undercut', 'slick', 'wolf', 'buzz', 'curly', 'afro', 'topknot', 'medium'],
  neutral: ['wolf', 'pixie', 'medium', 'afro', 'undercut', 'topknot', 'ponytail'],
};
/** Hair that fits under a hat. */
const UNDER_HAT = { feminine: ['long', 'medium', 'twintails'], masculine: ['flat', 'flat', 'medium'], neutral: ['medium', 'flat', 'long'] };
/** Tops with full sleeves. */
const ROOMY = new Set(['hoodie', 'bomber', 'parka', 'knit', 'utility', 'coat']);

// ---- Drawing one look -------------------------------------------------------------------
function draw(agent, presentation, random) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const chance = (p) => random() < p;
  const { tier } = agent;
  const wardrobe = WARDROBES[tier === 1 ? 'director' : tier === 'engine' ? 'engine' : agent.department] ?? WARDROBES.design;
  const [main, second, bottom] = pick(tier === 1 ? DIRECTOR_COMBOS : COMBOS);
  const hat = pick(wardrobe.hats);
  const top = pick(tier === 2 ? LEAD_TOPS[agent.department] ?? wardrobe.tops : wardrobe.tops);
  let ears = pick(wardrobe.ears);
  if (hat && ['headphones', 'catphones', 'headset'].includes(ears)) ears = ears === 'headset' ? 'earpiece' : 'neckphones';
  if (tier === 2 && !['headset', 'headphones'].includes(ears)) ears = 'earpiece';
  let carry = pick(wardrobe.carry);
  if (carry === 'scarf' && ['parka', 'hoodie', 'vest'].includes(top)) carry = null;
  if (ears === 'neckphones' && carry === 'scarf') carry = null;
  let trousers = pick(wardrobe.trousers);
  if (trousers === 'culotte' && (presentation === 'masculine' || top === 'coat')) trousers = 'wide';
  const dyed = chance(tier === 1 ? 0.15 : 0.3);
  const hairColor = pick(dyed ? DYED : NATURAL);
  const face = random();
  return {
    presentation, main, second, bottom, top, hat, ears, carry, trousers, hairColor, dyed,
    hair: hat ? pick(UNDER_HAT[presentation]) : pick(HAIR[presentation]),
    shoes: pick(wardrobe.shoes),
    skin: Math.floor(random() * SKIN.length),
    eyewear: face < 0.2 ? 'roundGlasses' : face < 0.38 ? 'squareGlasses' : face < 0.41 && tier !== 1 ? 'visor' : null,
    beard: presentation === 'masculine' && chance(0.3),
    mask: tier !== 1 && !hat && chance(0.07),
    sleeves: top === 'tee' ? 'bare' : top === 'haori' ? 'wide' : top === 'shirt' && chance(0.5) ? 'bare' : 'long',
  };
}

/** How much each difference helps to tell two people apart at office distance. */
const WEIGHTS = { top: 4, main: 4, hair: 4, hat: 1, hairColor: 3, trousers: 2, ears: 2, carry: 2, bottom: 1, second: 1, eyewear: 1.5, presentation: 1, skin: 1, beard: 0.5, mask: 1, shoes: 0.5 };
export function difference(a, b) {
  let sum = 0;
  for (const [key, weight] of Object.entries(WEIGHTS)) if (a[key] !== b[key]) sum += weight;
  return sum;
}
const CANDIDATES = 60;
/** Points lost for each person who already wears the same thing, so nothing becomes a uniform. */
const CROWDING = { top: 0.5, hair: 0.7, main: 0.5, hat: 0.9, eyewear: 0.2 };

/**
 * Dresses everybody. `agents` must be in desk order, and `colorOf` maps a department id to
 * its colour. Returns one design per agent, in the same order.
 */
export function dressStudio(agents, colorOf) {
  const dressed = [];
  agents.forEach((agent, i) => {
    // Pairs of neighbours differ in presentation; every seventh person is in between.
    const swap = seedFrom(`${agents[i - (i % 2)].id}:pair`) % 2;
    const presentation = i % 7 === 4 ? 'neutral' : (i + swap) % 2 ? 'masculine' : 'feminine';
    const random = randomFrom(seedFrom(agent.id));
    let best = null;
    let bestScore = -Infinity;
    for (let n = 0; n < CANDIDATES; n++) {
      const look = draw(agent, presentation, random);
      let closest = Infinity;
      let total = 0;
      let crowd = 0;
      for (const other of dressed) {
        // Colleagues sit together, so likeness within a department counts for more.
        const gap = difference(look, other.look) - (other.department === agent.department ? 4 : 0);
        closest = Math.min(closest, gap);
        total += gap;
        for (const [key, points] of Object.entries(CROWDING)) if (look[key] && look[key] === other.look[key]) crowd += points;
      }
      const score = dressed.length ? closest + total / dressed.length - crowd : 0;
      if (score > bestScore) { best = look; bestScore = score; }
    }
    dressed.push({ look: best, department: agent.department });
  });
  return agents.map((agent, i) => finish(agent, dressed[i].look, colorOf(agent.department)));
}

/** Adds proportions and the details that follow from tier, department and engine. */
function finish(agent, look, color) {
  const random = randomFrom(seedFrom(`${agent.id}:body`));
  const pick = (list) => list[Math.floor(random() * list.length)];
  const engine = agent.tier === 'engine' ? engineOf(agent.id) : null;
  const feminine = look.presentation === 'feminine';
  const masculine = look.presentation === 'masculine';
  const frame = random(); // slight to broad
  return {
    id: agent.id, tier: agent.tier, engine, look,
    accent: color, // department
    trim: engine ? ENGINE_COLORS[engine] : color, // accent on the top
    height: (feminine ? 0.95 : masculine ? 0.98 : 0.96) + random() * 0.07,
    build: (feminine ? 0.88 : masculine ? 1 : 0.93) + frame * 0.11, // shoulders and chest
    hips: (feminine ? 1.02 : 0.96) + frame * 0.08,
    limbs: (feminine ? 0.84 : masculine ? 0.96 : 0.9) + frame * 0.14,
    shoeColor: pick(SHOES),
    soleColor: pick(['#a7a39a', '#a7a39a', '#2a2c33', color]),
    marks: pick([['armBand'], ['cuff'], ['armBand', 'cuff'], ['badge'], ['badge', 'cuff']]),
  };
}

// ---- Parts ------------------------------------------------------------------------------
/** Body part, bone, tint and material for everything one person wears. */
export function partsOf(person, hasPart) {
  const { look, accent, trim, tier } = person;
  const skin = SKIN[look.skin];
  const hair = HAIR_COLORS[look.hairColor];
  const main = CLOTH[look.main];
  const second = CLOTH[look.second];
  const trousers = CLOTH[look.bottom];
  const list = [];
  const add = (shape, bone, color, { material = 'cloth', strength = 1, wide = 1 } = {}) => list.push({ shape, bone, color, material, strength, wide });
  const lit = (strength) => ({ material: 'led', strength });
  const gold = tier === 1;

  // Head
  const jaw = { feminine: 'headSoft', masculine: 'headSquare', neutral: 'head' }[look.presentation];
  add(jaw, 'head', skin);
  add('neck', 'chest', skin, { wide: look.presentation === 'feminine' ? 0.88 : 1.04 });
  add('eyes', 'eyes', '#14161f');
  add('brows', 'brows', look.dyed ? '#2b2422' : hair);
  if (look.presentation === 'feminine') add('lashes', 'head', '#14161f');
  if (look.hat !== 'hoodUp') add(`hair-${look.hair}`, 'head', hair);
  else add('hair-flat', 'head', hair);
  if (look.beard) add('beard', 'head', look.dyed ? '#2b2422' : hair);
  if (look.dyed && !look.hat && ['long', 'medium', 'pixie', 'hime'].includes(look.hair)) add('streak', 'head', accent, { strength: 0.8 });
  if (look.hat) {
    // A hood matches the top; other hats take an outfit colour.
    add(look.hat, 'head', look.hat === 'hoodUp' ? main : look.hat === 'headband' ? accent : look.hat === 'beret' ? second : trousers, { strength: look.hat === 'headband' ? 0.7 : 1.15 });
    if (look.hat === 'cap' || look.hat === 'beanie') add(`${look.hat}Trim`, 'head', trim, { strength: 0.9 });
  }
  if (look.eyewear === 'visor') {
    add('visor', 'head', '#1b2836');
    add('visorLight', 'head', accent, lit(0.55));
  } else if (look.eyewear) add(look.eyewear, 'head', gold ? '#8d7343' : '#14171f');
  if (look.mask) add('mask', 'head', look.main === 'ink' ? '#8d8a84' : '#22242b');
  if (['headphones', 'catphones', 'headset'].includes(look.ears)) {
    add('headphones', 'head', look.ears === 'catphones' ? '#a89f8d' : look.ears === 'headset' ? '#3a3e48' : '#565a66');
    add('headphoneLight', 'head', accent, lit(0.6));
    if (look.ears === 'headset') add('microphone', 'head', '#3a3e48');
    if (look.ears === 'catphones') add('catEars', 'head', accent, { strength: 0.85 });
  } else if (look.ears === 'neckphones') add('neckphones', 'chest', '#565a66');
  else if (look.ears === 'earpiece') add('earpiece', 'head', accent, lit(0.45));
  else if (look.ears === 'earrings') add('earrings', 'head', gold ? '#ffffff' : accent, gold ? { material: 'gold' } : { strength: 1 });

  // Top
  const { top } = look;
  const sleeveColor = { vest: second, dungarees: second }[top] ?? main;
  add(`top-${top}`, 'torso', top === 'dungarees' ? trousers : main);
  if (hasPart(`inner-${top}`)) add(`inner-${top}`, 'torso', second);
  add(`trim-${top}`, 'torso', trim, { strength: 0.62 });
  const sleeve = person.limbs * (ROOMY.has(top) ? 1.16 : 1);

  // Trousers and shoes
  const leg = person.limbs * (look.trousers === 'slim' ? 0.9 : 1.04);
  add('hips', 'pelvis', trousers, { wide: person.hips });
  for (const side of ['L', 'R']) {
    add('upperArm', `upperArm${side}`, sleeveColor, { wide: sleeve });
    if (look.sleeves === 'bare') {
      add('sleeveEnd', `upperArm${side}`, sleeveColor, { wide: sleeve });
      add('foreArmBare', `foreArm${side}`, skin, { wide: person.limbs });
    } else add(look.sleeves === 'wide' ? 'foreArmWide' : 'foreArm', `foreArm${side}`, sleeveColor, { wide: sleeve });
    add(`hand${side}`, `hand${side}`, skin, { wide: 0.5 + person.limbs * 0.5 });

    const thigh = { wide: 'thighWide', culotte: 'culotte' }[look.trousers] ?? 'thigh';
    add(thigh, `thigh${side}`, trousers, { wide: leg });
    if (look.trousers === 'culotte') add('shinBare', `shin${side}`, CLOTH.ink, { wide: leg });
    else if (look.trousers === 'cropped') {
      add('shinCropped', `shin${side}`, trousers, { wide: leg });
      add('shinBare', `shin${side}`, skin, { wide: leg });
    } else add(look.trousers === 'wide' ? 'shinWide' : look.shoes === 'boot' ? 'shinTucked' : 'shin', `shin${side}`, trousers, { wide: leg });
    if (look.trousers === 'cargo') {
      add(`cargo${side}`, `thigh${side}`, trousers, { wide: leg });
      if (tier === 'engine') add('kneePad', `shin${side}`, '#2a2c33');
    }
    if (top === 'coat') add('coatTail', `thigh${side}`, main);

    add(look.shoes, `foot${side}`, person.shoeColor);
    add(look.shoes === 'boot' ? 'lugSole' : 'sole', `foot${side}`, look.shoes === 'loafer' ? '#22242b' : person.soleColor, { strength: 0.9, wide: look.shoes === 'loafer' ? 0.88 : 1 });
    if (look.shoes === 'loafer') add('ankle', `foot${side}`, CLOTH.ink);
  }

  // Department details: each person has one or two, in different places.
  const marks = new Set(person.marks);
  if (tier === 1) { marks.clear(); add('pin', 'torso', '#ffffff', { material: 'gold' }); }
  if (tier === 2) marks.add('badge');
  if (tier === 'engine') {
    marks.delete('badge');
    marks.add('cuff');
    add('shoulderPatch', 'upperArmR', trim, { ...lit(0.5), wide: sleeve });
  }
  if (marks.has('badge')) add('badge', 'torso', accent, lit(tier === 2 ? 0.8 : 0.5));
  if (marks.has('armBand')) add('armBand', 'upperArmR', accent, { strength: 0.75, wide: sleeve });
  if (marks.has('cuff') && look.sleeves === 'long') add('cuff', 'foreArmL', accent, { strength: 0.75, wide: sleeve });

  // Carried
  if (look.carry === 'backpack') {
    add('backpack', 'torso', second === CLOTH.bone ? CLOTH.graphite : second);
    add('backpackLight', 'torso', accent, lit(0.5));
  } else if (look.carry === 'scarf') add('scarf', 'chest', accent, { strength: 0.42 });
  else if (look.carry === 'lanyard') {
    add('lanyard', 'torso', accent, { strength: 0.7 });
    add('idCard', 'torso', '#a9b1be');
  } else if (look.carry === 'strap') add('strap', 'torso', '#5a4636');
  else if (look.carry === 'toolPouch') add('toolPouch', 'pelvis', '#4a4038');
  else if (look.carry === 'watch') {
    add('watch', 'foreArmL', '#3c4252', { wide: Math.max(1.05, sleeve * 1.15) });
    add('watchFace', 'foreArmL', accent, { ...lit(0.5), wide: Math.max(1.05, sleeve * 1.15) });
  }
  return list;
}
