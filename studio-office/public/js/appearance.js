// Decides what each person looks like. Pure data: the same agent id always gives the
// same person, and nothing here knows how the body parts are drawn.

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

const SKIN = ['#d9aa88', '#cf9d78', '#cb9570', '#c58c66', '#a46e4b', '#7f5138', '#5f3b29'];
const HAIR_COLORS = [
  '#15151c', '#15151c', '#1d1a22', '#2a1f1f', '#3f2a22', '#5d3d2a', '#8a6242', '#545b6a',
  '#2c3a5e', '#493a61', '#6b3a50', '#2a535a', // muted dyes
];
const CLOTH = ['#2b303d', '#232838', '#1f2a44', '#343a47', '#3b3f4a', '#28323f']; // charcoal, navy, graphite
const TROUSERS = ['#1e222d', '#262b37', '#1c2438', '#31353f', '#2c2f33'];
const SHOES = ['#22252f', '#3a3f4d', '#1b2133', '#4b4f5c'];
const HAIR = ['short', 'medium', 'long', 'bun', 'curly', 'undercut', 'ponytail', 'cap'];
const PERSONAL = ['neckphones', 'lanyard', 'watch', 'strap', null];

/** Restrained engine accents. The office has no fixed engine colours, so these are defined here. */
export const ENGINE_COLORS = { godot: '#4f9fd8', unity: '#b9c2d0', unreal: '#c98a55' };
export const engineOf = (id) => (/^godot/.test(id) ? 'godot' : /^unity/.test(id) ? 'unity' : /^(ue|unreal)-/.test(id) ? 'unreal' : null);

/**
 * `order` is the agent's place among colleagues of the same department: neighbours
 * then never share a hair style, which pure chance would often produce.
 */
export function designPerson({ id, tier }, { color, order }) {
  const random = randomFrom(seedFrom(id));
  const pick = (list) => list[Math.floor(random() * list.length)];
  const engine = tier === 'engine' ? engineOf(id) : null;
  const style = HAIR[(order * 3 + Math.floor(random() * 2) * 4) % HAIR.length];
  const person = {
    id, tier, engine,
    accent: color, // department
    trim: engine ? ENGINE_COLORS[engine] : color, // accent on the clothing
    skin: pick(SKIN),
    hair: tier === 1 && style === 'cap' ? 'undercut' : style,
    hairColor: pick(HAIR_COLORS),
    height: 0.95 + random() * 0.1,
    build: 0.94 + random() * 0.12,
    cloth: pick(CLOTH),
    trousers: pick(TROUSERS),
    shoes: pick(SHOES),
    glasses: [null, null, 'roundGlasses', 'squareGlasses'][Math.floor(random() * 4)],
    outfit: 'hoodie',
    extras: [],
  };
  const roll = random();
  if (tier === 1) {
    Object.assign(person, { outfit: 'blazer', cloth: pick(['#20242f', '#1b2236', '#2a2733']), trousers: '#1b1e28', shoes: '#1d1a1c', extras: ['pin'] });
  } else if (tier === 2) {
    Object.assign(person, { outfit: roll < 0.6 ? 'jacket' : 'blazer', extras: ['badge', roll < 0.3 || person.hair === 'cap' || person.hair === 'bun' ? 'earpiece' : 'headset'] });
  } else if (tier === 'engine') {
    Object.assign(person, { outfit: roll < 0.6 ? 'utility' : 'hoodie', extras: ['shoulderPatch', random() < 0.6 ? 'toolPouch' : 'earpiece'] });
  } else {
    Object.assign(person, { outfit: ['hoodie', 'sweater', 'utility'][Math.floor(roll * 3)] });
    const own = pick(PERSONAL);
    if (own) person.extras.push(own);
  }
  return person;
}

/** Body part, bone, tint and material for everything one person wears. */
export function partsOf(person) {
  const { skin, hairColor, cloth, trousers, shoes, trim, accent, extras, outfit } = person;
  const list = [
    ['head', 'head', skin], ['neck', 'chest', skin], ['eyes', 'eyes', '#14161f'], ['brows', 'brows', hairColor],
    [`hair-${person.hair}`, 'head', hairColor],
    [`outfit-${outfit}`, 'torso', cloth], [`trim-${outfit}`, 'torso', trim, 'cloth', 0.62], ['hips', 'pelvis', trousers],
  ];
  for (const side of ['L', 'R']) {
    list.push(
      ['upperArm', `upperArm${side}`, cloth], ['foreArm', `foreArm${side}`, cloth], [`hand${side}`, `hand${side}`, skin],
      ['thigh', `thigh${side}`, trousers], ['shin', `shin${side}`, trousers], ['shoe', `foot${side}`, shoes],
    );
  }
  // Everyone carries the department colour on the sleeve, engine specialists included.
  list.push(['armBand', 'upperArmR', accent, 'cloth', 0.75], ['cuff', 'foreArmL', accent, 'cloth', 0.75]);
  if (person.hair === 'cap') list.push(['cap', 'head', cloth], ['capTrim', 'head', trim, 'cloth', 0.9]);
  if (person.glasses) list.push([person.glasses, 'head', person.tier === 1 ? '#8d7343' : '#11141c']);
  const wear = {
    pin: () => list.push(['pin', 'torso', '#ffffff', 'gold']),
    badge: () => list.push(['badge', 'torso', accent, 'led', 0.8]),
    headset: () => list.push(['headset', 'head', '#3a4150'], ['headsetLight', 'head', accent, 'led', 0.6]),
    earpiece: () => list.push(['earpiece', 'head', accent, 'led', 0.45]),
    neckphones: () => list.push(['neckphones', 'chest', '#4b5365']),
    lanyard: () => list.push(['lanyard', 'torso', accent, 'cloth', 0.7], ['idCard', 'torso', '#c9d3e2']),
    watch: () => list.push(['watch', 'foreArmL', '#3c4252']),
    strap: () => list.push(['strap', 'torso', '#4a4650']),
    shoulderPatch: () => list.push(['shoulderPatch', 'upperArmR', trim, 'led', 0.5]),
    toolPouch: () => list.push(['toolPouch', 'pelvis', '#4a4038']),
  };
  for (const extra of extras) wear[extra]();
  return list.map(([shape, bone, color, material = 'cloth', strength = 1]) => ({ shape, bone, color, material, strength }));
}
