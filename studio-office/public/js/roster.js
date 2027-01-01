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
      // bench 1: general programmers, plus the department's spare desk
      'gameplay-programmer', 'engine-programmer', 'ai-programmer', 'network-programmer',
      'tools-programmer', 'ui-programmer', 'security-engineer', null,
      // bench 2: Godot, then the start of Unity
      'godot-specialist', 'godot-gdscript-specialist', 'godot-csharp-specialist',
      'godot-shader-specialist', 'godot-gdextension-specialist',
      'unity-specialist', 'unity-dots-specialist', 'unity-shader-specialist',
      // bench 3: the rest of Unity, then Unreal
      'unity-addressables-specialist', 'unity-ui-specialist',
      'unreal-specialist', 'ue-gas-specialist', 'ue-blueprint-specialist',
      'ue-replication-specialist', 'ue-umg-specialist',
    ],
    center: [-1.5, -0.4], radius: 7.9, rotationDeg: 0, benches: 3, toeDeg: 8,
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
    center: [-7, -14.3], radius: 3.3, rotationDeg: 90, benches: 1, toeDeg: 14,
  },
  {
    id: 'audio',
    name: 'Audio',
    jp: 'オーディオ',
    color: '#00D5C8',
    lead: 'audio-director',
    specialists: ['sound-designer', null],
    center: [6, -14.3], radius: 3.3, rotationDeg: 0, benches: 1, toeDeg: 14,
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
    center: [-14, 3], radius: 3.9, rotationDeg: 90, benches: 1, toeDeg: 14,
  },
  {
    id: 'release',
    name: 'Release & Ops',
    jp: 'リリース・運用',
    color: '#FF8738',
    lead: 'release-manager',
    specialists: ['devops-engineer', 'analytics-engineer', null],
    center: [-7.5, 13.4], radius: 3.9, rotationDeg: 0, benches: 1, toeDeg: 14,
  },
  {
    id: 'localization',
    name: 'Localization & Community',
    jp: '翻訳・コミュニティ',
    color: '#F5D547',
    lead: 'localization-lead',
    specialists: ['community-manager', 'live-ops-designer', null],
    center: [3.5, 13.4], radius: 3.9, rotationDeg: 90, benches: 1, toeDeg: 14,
  },
];

/**
 * Agents whose own definition does not settle the department. They have a desk,
 * but the placement is provisional until the owner confirms it.
 */
export const PROVISIONAL = {
  'security-engineer': 'Names no department lead and reports critical findings to technical-director. Seated with the programmers it reviews.',
  'performance-analyst': 'Reports to technical-director. Seated in QA because it measures quality and does not write game code.',
  'accessibility-specialist': 'Reports blockers to producer and works with both UX and QA. Seated in QA.',
  'prototyper': 'Reports to creative-director and technical-director. Seated in Design because it tests design ideas.',
  'ux-designer': 'Reports to art-director for visual UX and game-designer for gameplay UX. Seated in Design.',
  'analytics-engineer': 'Reports to technical-director and producer. Seated in Release & Ops.',
  'live-ops-designer': 'Names no department lead and works with both community-manager and release-manager. Seated in Localization & Community.',
};
