# Studio Office specification

Read this file before changing anything in `studio-office/`, and update it in the same change.

**Stage 1 (this version): the empty office.** No people, agent characters, live data or agent activity.

## Ground rules

- Everything for this feature stays inside `studio-office/`. The server only reads files outside it.
- Three.js `0.160.0` and its addons load from jsdelivr through the import map in `public/index.html`. There is no build step.
- The server uses only the Node.js standard library and listens on `127.0.0.1:4000` (`PORT` overrides the port).
- There are no image, font or model files. Textures are drawn on canvases at start-up with a fixed random seed.

## Run and check

```bash
cd studio-office
npm start        # http://localhost:4000, needs Node 18+ and internet access for Three.js
npm run verify   # desks against .claude/agents/, overlaps, walking room, engine setting
node scripts/verify-office.mjs --table   # prints the desk table below
```

## Files

| File | Purpose |
|---|---|
| `server.js` | Static files from `public/`, plus `GET /api/engine` |
| `engine-config.js` | Reads the selected engine from the project's settings |
| `scripts/verify-office.mjs` | Checks the desk allocation and layout |
| `public/index.html` | Page, import map, view buttons |
| `public/js/config.js` | Room size, palette, zone bounds, camera and presets |
| `public/js/roster.js` | Departments, their agents, rug positions, provisional seats |
| `public/js/layout.js` | Desk positions (pure maths, shared by the browser and `verify`) |
| `public/js/textures.js` | All canvas textures |
| `public/js/kit.js` | Materials and instancing |
| `public/js/furniture.js` | Workstations, chairs, screens, signs, glass, plants |
| `public/js/shell.js` | Floor, walls, beams, services, city, rain |
| `public/js/zones.js` | The six areas and the details between them |
| `public/js/lighting.js` | Real lights, shadows, reflections |
| `public/js/camera.js` | Camera, orbit limits, preset transitions |
| `screenshots/overview.jpg` | The default view at this stage |
| `public/js/main.js` | Start-up, render loop, `window.studioOffice` |

## Scene

- 1 unit is about 0.8 m. `+x` is right, `+z` is front, `+y` is up. The origin is the centre of the floor.
- Room: 60 x 40, x from -30 to 30 and z from -20 to 20. Walls are 6.2 high and 0.5 thick. The slab is 1.4 thick.
- The back wall (z = -20) and left wall (x = -30) stand. The front and right walls are cut away.
- Windows run from y = 1 to y = 4.7. The entrance door is in the left wall at z = 14.8.
- Columns (x, z): (-12.4, -8.6), (5.6, -9.8), (-17.6, 8.4), (13.2, 8.6). In the default view no column or beam crosses the desks of a pod.
- There is no ceiling. Beams, duct and cable trays stay near the standing walls so the camera sees in.

### Zones

| Key | Zone | x range | z range | Notes |
|---|---|---|---|---|
| 1 | Director Suite | -30 to -13 | -20 to -10 | Floor raised 0.35; door gap x -18.6 to -15.9 |
| 2 | Department Pods | -28 to 17.3 | -18.3 to 18.3 | Eight round rugs |
| 3 | Engine Room | 21 to 30 | -9 to 5.4 | Racks at z = -7.2 and x = 22.9, 25.65, 28.4 |
| 4 | War Room | 15.5 to 30 | -20 to -10 | Door gap x 20.4 to 23; eight chairs |
| 5 | Playtest Lounge | 14 to 30 | 7 to 20 | Media wall at z = 7.1 |
| 6 | Entrance and Owner Desk | -30 to -14.5 | 9.2 to 20 | `YOU` desk at (-18.6, 14.4) |

Steel walkways are at z -9.9 to -8.45, z 7.65 to 9.25, and x 18.3 to 21. A ring walkway 1.5 wide runs around the Programming rug and joins them. Keep them all clear for walking characters.

### Camera

- Orthographic, 35 degrees down, azimuth 45 degrees (from the front right), 120 units from its target.
- At zoom 1 the view fits 77 x 50 units. Keys `0` to `6` and the on-screen buttons share `PRESETS` in `config.js`.
- Every preset uses the same angle. Transitions take 0.8 seconds with cubic ease in and out, and are instant when the system asks for reduced motion. Dragging or scrolling cancels one.
- Orbit limits: azimuth 4 to 86 degrees, 14 to 70 degrees above the horizon, zoom 0.8 to 7. The target stays inside the room with y from 0 to 4. This keeps the camera above the floor and in front of both walls.

## Departments

49 agents have one desk each: 3 directors, 8 leads and 38 specialists. Each department also has one spare desk, and the lead's desk is part of the count.

| Department | Colour | Rug centre (x, z) | Radius | Agents | Spare | Desks |
|---|---|---|---|---|---|---|
| Programming | `#268BFF` | -1.5, -0.4 | 9.1 | 24 | 1 | 25 |
| Design | `#20D69A` | -23.2, -2.2 | 4.8 | 6 | 1 | 7 |
| Art | `#A66BFF` | -7, -15 | 3.3 | 2 | 1 | 3 |
| Audio | `#00D5C8` | 6, -15 | 3.3 | 2 | 1 | 3 |
| Narrative | `#FF568E` | 13.4, -1.5 | 3.9 | 3 | 1 | 4 |
| QA | `#B6F23A` | -15.5, 3.6 | 3.9 | 4 | 1 | 5 |
| Release & Ops | `#FF8738` | -7.5, 14.6 | 3.3 | 2 | 1 | 3 |
| Localization & Community | `#F5D547` | 3.5, 14.4 | 3.9 | 3 | 1 | 4 |

The three directors sit in the Director Suite and have no spare desk. Programming holds all 15 engine specialists because the three engine leads report through `lead-programmer`.

In a pod the lead sits at the head. Specialists sit in facing pairs, turned 14 degrees towards the lead (8 degrees in Programming).

### Walking room

- Programming is six blocks of four desks. Aisles between blocks are 1.6 wide from chair back to chair back, the cross aisle is 1.3, and the space in front of the lead is 1.3. Set these with `aisle`, `crossAisle`, `leadGap` and `offset` in `roster.js`.
- `npm run verify` walks a character 0.9 wide across the floor and fails if it cannot get behind every chair. It knows about desks and their chairs, not about walls, columns, plants or other furniture.
- Keep this check passing when you move desks.

### Reviewed agent assignments

**Unresolved assignments: none.** Seven agents had provisional seats, because their own definitions do not settle a department. The owner decided all seven on 2027-01-01.

| Agent | Department | Status | Why it was unclear |
|---|---|---|---|
| `security-engineer` | Programming | Confirmed | Names no department lead; reports critical findings to `technical-director` |
| `performance-analyst` | QA | Confirmed | Reports to `technical-director` |
| `accessibility-specialist` | QA | Confirmed | Reports blockers to `producer`; works with UX and QA |
| `prototyper` | Design | Confirmed | Reports to `creative-director` and `technical-director` |
| `ux-designer` | Design | Confirmed | Reports to `art-director` for visual UX and `game-designer` for gameplay UX |
| `analytics-engineer` | Programming | Moved from Release & Ops, confirmed | Reports to `technical-director` and `producer` |
| `live-ops-designer` | Localization & Community | Confirmed | Names no department lead; works with community and release |

Why `analytics-engineer` moved: it owns telemetry architecture, event tracking, data pipelines and player behaviour analytics, which fits Programming. It still works closely with the producer, Design and Release & Ops.

To move an agent, move its id in `roster.js`, run `npm run verify`, and update this file. If a new agent's department is unclear, add it to `PROVISIONAL` in `roster.js` and list it here until the owner decides. Programming's three benches are full, so another agent there needs a fourth bench or a larger rug.

## Desks

`studioOffice.desks` is a `Map` from desk id to record. An agent's desk id is its file name in `.claude/agents/` without `.md`. Spare desks are `spare-<department>`. Two desks belong to no agent: `owner` (labelled YOU) and `engine-maintenance`.

| Field | Meaning |
|---|---|
| `id`, `role`, `department` | `role` is `director`, `lead`, `specialist`, `spare`, `owner` or `utility` |
| `agent` | Agent id, or `null` for spare, owner and utility desks |
| `provisional` | `true` while an agent is listed in `PROVISIONAL` in `roster.js`; currently `false` for every desk |
| `position`, `seat` | World positions (`Vector3`) of the desk centre and chair, at floor level |
| `facing`, `rotationY` | Direction the sitter looks. `facing = (-sin r, 0, -cos r)` |
| `anchor`, `seatAnchor` | Empty objects `desk:<id>` and `seat:<id>`; attach characters to these |
| `monitors` | One entry per screen: `{ name, mesh, canvas, ctx, texture, update() }` |

Every screen has its own canvas and `CanvasTexture`. Monitors are 256 pixels wide. To change one:

```js
const screen = studioOffice.desks.get('lead-programmer').monitors[0];
screen.ctx.fillText('Hello', 20, 60);
screen.update();
```

| Id | Role | Department | Position x, y, z | Rotation (deg) | Facing x, z | Monitors |
|---|---|---|---|---|---|---|
| `creative-director` | director | directors | -26.40, 0.35, -17.50 | 0 | 0.00, -1.00 | 2 |
| `technical-director` | director | directors | -21.50, 0.35, -17.50 | 0 | 0.00, -1.00 | 2 |
| `producer` | director | directors | -16.60, 0.35, -17.50 | 0 | 0.00, -1.00 | 2 |
| `lead-programmer` | lead | programming | -1.50, 0.00, 5.34 | 0 | 0.00, -1.00 | 2 |
| `gameplay-programmer` | specialist | programming | -7.56, 0.00, 2.57 | -98 | 0.99, 0.14 | 1 |
| `engine-programmer` | specialist | programming | -6.38, 0.00, 2.57 | 98 | -0.99, 0.14 | 1 |
| `ai-programmer` | specialist | programming | -7.56, 0.00, 0.69 | -98 | 0.99, 0.14 | 1 |
| `network-programmer` | specialist | programming | -6.38, 0.00, 0.69 | 98 | -0.99, 0.14 | 1 |
| `tools-programmer` | specialist | programming | -7.56, 0.00, -2.49 | -98 | 0.99, 0.14 | 1 |
| `ui-programmer` | specialist | programming | -6.38, 0.00, -2.49 | 98 | -0.99, 0.14 | 1 |
| `security-engineer` | specialist | programming | -7.56, 0.00, -4.37 | -98 | 0.99, 0.14 | 1 |
| `analytics-engineer` | specialist | programming | -6.38, 0.00, -4.37 | 98 | -0.99, 0.14 | 1 |
| `godot-specialist` | specialist | programming | -2.09, 0.00, 2.57 | -98 | 0.99, 0.14 | 1 |
| `godot-gdscript-specialist` | specialist | programming | -0.91, 0.00, 2.57 | 98 | -0.99, 0.14 | 1 |
| `godot-csharp-specialist` | specialist | programming | -2.09, 0.00, 0.69 | -98 | 0.99, 0.14 | 1 |
| `godot-shader-specialist` | specialist | programming | -0.91, 0.00, 0.69 | 98 | -0.99, 0.14 | 1 |
| `godot-gdextension-specialist` | specialist | programming | -2.09, 0.00, -2.49 | -98 | 0.99, 0.14 | 1 |
| `unity-specialist` | specialist | programming | -0.91, 0.00, -2.49 | 98 | -0.99, 0.14 | 1 |
| `unity-dots-specialist` | specialist | programming | -2.09, 0.00, -4.37 | -98 | 0.99, 0.14 | 1 |
| `unity-shader-specialist` | specialist | programming | -0.91, 0.00, -4.37 | 98 | -0.99, 0.14 | 1 |
| `unity-addressables-specialist` | specialist | programming | 3.38, 0.00, 2.57 | -98 | 0.99, 0.14 | 1 |
| `unity-ui-specialist` | specialist | programming | 4.56, 0.00, 2.57 | 98 | -0.99, 0.14 | 1 |
| `unreal-specialist` | specialist | programming | 3.38, 0.00, 0.69 | -98 | 0.99, 0.14 | 1 |
| `ue-gas-specialist` | specialist | programming | 4.56, 0.00, 0.69 | 98 | -0.99, 0.14 | 1 |
| `ue-blueprint-specialist` | specialist | programming | 3.38, 0.00, -2.49 | -98 | 0.99, 0.14 | 1 |
| `ue-replication-specialist` | specialist | programming | 4.56, 0.00, -2.49 | 98 | -0.99, 0.14 | 1 |
| `ue-umg-specialist` | specialist | programming | 3.38, 0.00, -4.37 | -98 | 0.99, 0.14 | 1 |
| `spare-programming` | spare | programming | 4.56, 0.00, -4.37 | 98 | -0.99, 0.14 | 1 |
| `game-designer` | lead | design | -23.20, 0.00, 0.45 | 0 | 0.00, -1.00 | 2 |
| `systems-designer` | specialist | design | -23.87, 0.00, -1.49 | -104 | 0.97, 0.24 | 1 |
| `level-designer` | specialist | design | -22.53, 0.00, -1.49 | 104 | -0.97, 0.24 | 1 |
| `economy-designer` | specialist | design | -23.87, 0.00, -3.42 | -104 | 0.97, 0.24 | 1 |
| `ux-designer` | specialist | design | -22.53, 0.00, -3.42 | 104 | -0.97, 0.24 | 1 |
| `prototyper` | specialist | design | -23.87, 0.00, -5.36 | -104 | 0.97, 0.24 | 1 |
| `spare-design` | spare | design | -22.53, 0.00, -5.36 | 104 | -0.97, 0.24 | 1 |
| `art-director` | lead | art | -6.28, 0.00, -15.00 | 90 | -1.00, -0.00 | 2 |
| `technical-artist` | specialist | art | -8.22, 0.00, -14.33 | -14 | 0.24, -0.97 | 1 |
| `spare-art` | spare | art | -8.22, 0.00, -15.67 | 194 | 0.24, 0.97 | 1 |
| `audio-director` | lead | audio | 6.00, 0.00, -14.28 | 0 | 0.00, -1.00 | 2 |
| `sound-designer` | specialist | audio | 5.33, 0.00, -16.23 | -104 | 0.97, 0.24 | 1 |
| `spare-audio` | spare | audio | 6.67, 0.00, -16.23 | 104 | -0.97, 0.24 | 1 |
| `narrative-director` | lead | narrative | 13.40, 0.00, 0.19 | 0 | 0.00, -1.00 | 2 |
| `writer` | specialist | narrative | 12.73, 0.00, -1.76 | -104 | 0.97, 0.24 | 1 |
| `world-builder` | specialist | narrative | 14.07, 0.00, -1.76 | 104 | -0.97, 0.24 | 1 |
| `spare-narrative` | spare | narrative | 12.73, 0.00, -3.69 | -104 | 0.97, 0.24 | 1 |
| `qa-lead` | lead | qa | -13.81, 0.00, 3.60 | 90 | -1.00, -0.00 | 2 |
| `qa-tester` | specialist | qa | -15.76, 0.00, 4.27 | -14 | 0.24, -0.97 | 1 |
| `performance-analyst` | specialist | qa | -15.76, 0.00, 2.93 | 194 | 0.24, 0.97 | 1 |
| `accessibility-specialist` | specialist | qa | -17.69, 0.00, 4.27 | -14 | 0.24, -0.97 | 1 |
| `spare-qa` | spare | qa | -17.69, 0.00, 2.93 | 194 | 0.24, 0.97 | 1 |
| `release-manager` | lead | release | -7.50, 0.00, 15.32 | 0 | 0.00, -1.00 | 2 |
| `devops-engineer` | specialist | release | -8.17, 0.00, 13.38 | -104 | 0.97, 0.24 | 1 |
| `spare-release` | spare | release | -6.83, 0.00, 13.38 | 104 | -0.97, 0.24 | 1 |
| `localization-lead` | lead | localization | 5.19, 0.00, 14.40 | 90 | -1.00, -0.00 | 2 |
| `community-manager` | specialist | localization | 3.24, 0.00, 15.07 | -14 | 0.24, -0.97 | 1 |
| `live-ops-designer` | specialist | localization | 3.24, 0.00, 13.73 | 194 | 0.24, 0.97 | 1 |
| `spare-localization` | spare | localization | 1.31, 0.00, 15.07 | -14 | 0.24, -0.97 | 1 |
| `owner` | owner | entrance | -18.60, 0.00, 14.40 | 0 | 0.00, -1.00 | 1 |
| `engine-maintenance` | utility | engine | 27.30, 0.00, 0.60 | 90 | -1.00, -0.00 | 1 |

## Other objects to attach to

- `studioOffice.surfaces`, same fields as a monitor: `war-whiteboard` (empty), `war-display-1`, `war-display-2`, `lounge-tv`, `arcade-screen`, `entrance-directory`, `corridor-monitor`.
- `studioOffice.racks`: `godot`, `unity`, `unreal`, each `{ id, active, mesh, position }`.
- `studioOffice.anchors`: `desk-bell`, as `{ object, offset }`.
- `studioOffice.tickers`: a `Set` of `(elapsedSeconds, delta) => void`, called every frame. Add animation here.
- `studioOffice.goTo(id)`: `all`, `directors`, `pods`, `engine`, `war`, `lounge`, `entrance`.
- `studioOffice.refreshShadows()`: shadows are drawn once. Call this after adding or moving something that casts a shadow. Moving characters should use soft blob shadows, not a refresh every frame.

### Names

`desk:<id>`, `seat:<id>`, `monitor:<desk id>:<index>`, `rug:<department>`, `sign:<place>`, `rack:<engine>`, `neon:<text>`, `light:<name>`, `inst:<geometry>|<material>`.

Repeated furniture is merged into `InstancedMesh` objects, so a single chair or mug is not an object of its own. For clickable things, use the anchors, screens and desk records.

## Engine racks

**Selected engine: Godot**, set by the owner on 2027-01-01 as `engine.name` in the root `project.yaml`. The Godot rack glows cyan; Unity and Unreal are dark. Only the name is set: version, language and specialists are for `/setup-engine`.

`GET /api/engine` returns `{ name, source, rack }`. It looks in `project.local.yaml`, then `project.yaml`, then `technical-preferences.md`, the same order as `_yh_engine_name` in `.claude/hooks/yaml-helper.sh`. After the engine changes, reload the page and the matching rack lights cyan. The Web engine has no rack, so all three stay dark.

## Colours and materials

The brief's palette is `PALETTE` in `config.js`. Department colours are in `roster.js`. Added tones: aluminium `#8D97A6` and gold `#D9A94E`.

Materials are in `createMaterials()` in `kit.js`. Some surfaces are lighter than the palette value, because the exact hex rendered almost black under night lighting:

| Material | Colour | Used for |
|---|---|---|
| `concrete` | `#6a6f7d` with texture | Walls, slab, columns |
| `charcoal` | `#2a3142` | Specialist desk tops, cabinets |
| `black` | `#1f2431` | Bezels, chair bases, trim |
| `steel` | `#343b4a` | Frames, beams, desk legs |
| `metal` | `#5b6577` | Racks, cooling units, panels |
| `walnut`, `walnutDark` | `#6a4936`, `#4b3428` | Senior desks, tables |
| `glass`, `window` | `#263653`, `#16233f` | Plain transparency, no transmission |
| `led` | tinted per instance | Visible light strips |
| `pool`, `wash` | tinted per instance | Light falling on floors, desks and walls |

## Lighting

- Renderer: ACES Filmic tone mapping at exposure 1.25, and `PCFSoftShadowMap`.
- Hemisphere light 2.3. Directional light 2.4 from (16, 38, 26), with one 4096 shadow map drawn once.
- Eight point lights without shadows: `directors`, `war-room`, `lounge-violet`, `lounge-cyan`, `entrance`, `owner`, `back-wall`, `engine`.
- Other coloured light is `pool` and `wash` planes, which cost almost nothing. Use these for new accents instead of adding point lights.
- Reflections come from a small generated environment map. The floor does not mirror the room.
- Bloom: strength 0.28, radius 0.55, threshold 0.82.
- Fog is light inside the room and strong across the city.

## Text

Japanese text uses system fonts: Hiragino on macOS, Yu Gothic or Meiryo on Windows, Noto or IPA on Linux. Posters are original and show no real games or brands. Wall clocks show real time: Tokyo by the vending machines and above the bookshelf, and Kuala Lumpur (the owner's time) below the first one. They are the only thing that changes besides the rain.

## Performance

- Measured in headless Chromium: about 245 draw calls and 240,000 triangles for the whole office.
- Pixel ratio is capped at 2. If two readings in a row are below 50 frames a second, the page lowers the resolution by an eighth, down to half. `studioOffice.fps` holds the last reading.
- Resizing the canvas erases it. Only call `resize()` at the start of a frame, before drawing, as `main.js` does. Resizing after drawing makes the screen flash black.
- **Not measured yet:** the frame rate on a MacBook Air. The build machine has no graphics card.

## Later stages

Not built yet: agent characters and animation, activity states, task and terminal monitoring, agent messages, QA results, pull request status, notifications, sprint board, clickable objects. The desk records, screens, anchors and tickers above are where they attach.
