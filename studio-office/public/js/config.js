// Shared constants. No Three.js import, so Node scripts can load this file too.
// World axes: +x = right, +z = front (towards the viewer), +y = up. 1 unit is about 0.8 m.

export const ROOM = {
  width: 60, // x: -30 .. 30
  depth: 40, // z: -20 .. 20
  wallHeight: 6.2,
  wallThickness: 0.5,
  slabThickness: 1.4,
  platformHeight: 0.35, // Director Suite step
};

export const PALETTE = {
  background: '#080B14',
  charcoal: '#151923',
  charcoal2: '#202635',
  concrete: '#292D38',
  metal: '#414957',
  cyan: '#00E5FF',
  magenta: '#FF2D95',
  violet: '#9B5CFF',
  amber: '#FFB347',
  white: '#DCE8F5',
  // Material tones the brief names without a hex value.
  aluminium: '#8D97A6',
  gold: '#D9A94E',
};

/** Rectangular areas: [minX, maxX, minZ, maxZ]. */
export const ZONES = {
  directors: { name: 'Director Suite', bounds: [-30, -13, -20, -10] },
  pods: { name: 'Department Pods', bounds: [-28, 17.7, -17.6, 17.3] },
  engine: { name: 'Engine Room', bounds: [21, 30, -9, 5.4] },
  war: { name: 'War Room', bounds: [15.5, 30, -20, -10] },
  lounge: { name: 'Playtest Lounge', bounds: [14, 30, 7, 20] },
  entrance: { name: 'Entrance and Owner Desk', bounds: [-30, -14.5, 9.2, 20] },
};

/** Viewing angle shared by every preset. Azimuth 45 puts the camera front-right. */
export const CAMERA = {
  elevationDeg: 35,
  azimuthDeg: 45,
  distance: 120,
  viewWidth: 77, // world units that must fit across the screen at zoom 1
  viewHeight: 50,
  transitionSeconds: 0.8,
  minZoom: 0.8,
  maxZoom: 7,
};

/** Keyboard key -> camera preset. `size` is the [width, height] to fit on screen. */
export const PRESETS = [
  { key: '0', id: 'all', label: 'Whole office', target: [0, 1.2, 0], size: [77, 50] },
  { key: '1', id: 'directors', label: 'Director Suite', target: [-21.5, 1.6, -15], size: [22, 15] },
  { key: '2', id: 'pods', label: 'Department Pods', target: [-3.5, 1.2, -0.5], size: [52, 33] },
  { key: '3', id: 'engine', label: 'Engine Room', target: [25.5, 1.6, -2.4], size: [19, 14] },
  { key: '4', id: 'war', label: 'War Room', target: [22.7, 1.8, -15], size: [20, 14] },
  { key: '5', id: 'lounge', label: 'Playtest Lounge', target: [22, 1.4, 12.6], size: [22, 15] },
  { key: '6', id: 'entrance', label: 'Entrance and Owner Desk', target: [-22.5, 1.6, 14], size: [21, 15] },
];
