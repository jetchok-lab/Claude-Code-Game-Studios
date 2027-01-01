// Who sits where. Agent ids are the file names in .claude/agents/ without ".md".
// To move an agent, move its id to another department; the layout follows.
// `npm run verify` fails if an agent file has no desk, two desks, or no longer exists.

export const DIRECTORS = ['creative-director', 'technical-director', 'producer'];

export const DEPARTMENTS = [
  {
    id: 'programming',
    name: 'Programming',
    jp: 'プログラミング',
    color: '#268BFF',
    lead: 'lead-programmer',
    specialists: [
      // bench 1: general programmers, security and analytics
      'gameplay-programmer', 'engine-programmer', 'ai-programmer', 'network-programmer',
      'tools-programmer', 'ui-programmer', 'security-engineer', 'analytics-engineer',
      // bench 2: Godot, then the start of Unity
      'godot-specialist', 'godot-gdscript-specialist', 'godot-csharp-specialist',
      'godot-shader-specialist', 'godot-gdextension-specialist',
      'unity-specialist', 'unity-dots-specialist', 'unity-shader-specialist',
      // bench 3: the rest of Unity, Unreal, and the department's spare desk
      'unity-addressables-specialist', 'unity-ui-specialist',
      'unreal-specialist', 'ue-gas-specialist', 'ue-blueprint-specialist',
      'ue-replication-specialist', 'ue-umg-specialist', null,
    ],
    center: [-1.5, -0.4], radius: 9.1, rotationDeg: 0, benches: 3, toeDeg: 8,
    // Walking room, in units: between benches, across their middle, and in front of the lead.
    aisle: 1.6, crossAisle: 1.3, leadGap: 1.3, offset: 1.15,
  },
  {
    id: 'design',
    name: 'Design',
    jp: 'ゲームデザイン',
    color: '#20D69A',
    lead: 'game-designer',
    specialists: ['systems-designer', 'level-designer', 'economy-designer', 'ux-designer', 'prototyper', null],
    center: [-23.2, -2.2], radius: 4.8, rotationDeg: 0, benches: 1, toeDeg: 14,
  },
  {
    id: 'art',
    name: 'Art',
    jp: 'アート',
    color: '#A66BFF',
    lead: 'art-director',
    specialists: ['technical-artist', null],
    center: [-7, -15], radius: 3.3, rotationDeg: 90, benches: 1, toeDeg: 14,
  },
  {
    id: 'audio',
    name: 'Audio',
    jp: 'オーディオ',
    color: '#00D5C8',
    lead: 'audio-director',
    specialists: ['sound-designer', null],
    center: [6, -15], radius: 3.3, rotationDeg: 0, benches: 1, toeDeg: 14,
  },
  {
    id: 'narrative',
    name: 'Narrative',
    jp: 'シナリオ',
    color: '#FF568E',
    lead: 'narrative-director',
    specialists: ['writer', 'world-builder', null],
    center: [13.4, -1.5], radius: 3.9, rotationDeg: 0, benches: 1, toeDeg: 14,
  },
  {
    id: 'qa',
    name: 'QA',
    jp: '品質保証',
    color: '#B6F23A',
    lead: 'qa-lead',
    specialists: ['qa-tester', 'performance-analyst', 'accessibility-specialist', null],
    center: [-15.5, 3.6], radius: 3.9, rotationDeg: 90, benches: 1, toeDeg: 14,
  },
  {
    id: 'release',
    name: 'Release & Ops',
    jp: 'リリース・運用',
    color: '#FF8738',
    lead: 'release-manager',
    specialists: ['devops-engineer', null],
    center: [-7.5, 14.6], radius: 3.3, rotationDeg: 0, benches: 1, toeDeg: 14,
  },
  {
    id: 'localization',
    name: 'Localization & Community',
    jp: '翻訳・コミュニティ',
    color: '#F5D547',
    lead: 'localization-lead',
    specialists: ['community-manager', 'live-ops-designer', null],
    center: [3.5, 14.4], radius: 3.9, rotationDeg: 90, benches: 1, toeDeg: 14,
  },
];

/**
 * Agents seated provisionally, as { id: reason }. They have a desk, but the owner has
 * not confirmed the department. Empty since 2027-01-01, when the owner settled all
 * seven open cases (recorded in OFFICE-SPEC.md, "Reviewed agent assignments").
 */
export const PROVISIONAL = {};
