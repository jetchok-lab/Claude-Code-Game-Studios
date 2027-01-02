# Studio Office specification

Read this file before changing anything in `studio-office/`, and update it in the same change.

- **Stage 1, done: the empty office.**
- **Stage 2, done: the people.** One character per agent, moved only through `agents.js`.
- **Stage 3, done: live activity.** Claude Code hooks record what really happens, the server works out each agent's state, and the characters show it. See [Live activity](#live-activity).
- **Stage 4, done: people act out the live events.** Hand-overs, tools, results, the War Room, screenshots and sleep, plus clicking on people. See [Acting out events](#acting-out-events).
- **Stage 5 (this version): every screen shows real data.** Monitors, wall screens, the header, `Needs you` and the floor plan, with project facts read from the game's own repository. See [Screens](#screens) and [Game project](#game-project).

## Ground rules

- **[PRIVACY-POLICY.md](PRIVACY-POLICY.md) comes first**, for every person and agent who works here. See [Privacy and Git safety](#privacy-and-git-safety).
- Everything for this feature stays inside `studio-office/`, except the hook and deny entries in `.claude/settings.json`, the policy import in `CLAUDE.md` and the private entries in `.gitignore`. The server only reads files outside it, and never writes to the game repository. It writes `nav.json` and the files in `data/`.
- **The game repository may be private while this one is public.** Never copy its texts, or screenshots that show them, into this repository. Tests use made-up projects.
- **Never show a number, state or event that was not recorded or read from a real file.** Unknown is `null` in the data and `—` on screen.
- **No work animation without a recorded event.** Every order to a person names its event in `agents.journal`. Idle habits must never look like work, and history is never acted out as new.
- **Never record** prompts, answers, file contents, command arguments, error output, environment variables or credentials. The words of a question or notification to you are shown while it is open, with anything secret-looking hidden. They never enter the log and are deleted once it is settled. Only the short launch label of an agent is kept.
- Three.js `0.160.0` and its addons load from jsdelivr through the import map in `public/index.html`. There is no build step.
- The server uses only the Node.js standard library and listens on `127.0.0.1:4000` (`PORT` overrides the port).
- There are no image, font or model files. Textures are drawn on canvases at start-up with a fixed random seed.

## Run and check

```bash
cd studio-office
npm start        # http://localhost:4000, needs Node 18+ and internet access for Three.js
npm run game     # starts Claude Code in the game's folder, seen by the office
npm run studio   # starts Claude Code here with the game's folder added, so the 49 agents can work on it
npm run check-setup  # checks this computer and what the running office has seen
npm run protect  # installs the privacy check for commits and pushes on this computer. Run it yourself, once, and after it changes
npm run approve  # add `-- <file>`: you looked at a blocked file and it may be public
npm run check-privacy  # checks every file of the last commit
npm run project  # shows which game repository the office reads; add `-- <folder>` to choose one
npm run org      # rebuilds org.json from the agent files and prints the roster
npm run verify   # desks, looks, overlaps, walking room, org.json, nav.json routes, engine setting, live activity, screens
node scripts/verify-office.mjs --table   # prints the desk table below
```

## Files

| File | Purpose |
|---|---|
| `server.js` | Static files from `public/`, plus the endpoints listed under [API](#server-api) |
| `hooks/emit.js` | **The recorder.** A Claude Code hook that adds one line to `data/events.jsonl` |
| `hooks/sanitise.js` | Turns payload values into text that is safe to store |
| `hooks/words.js` | Keeps the words of an open question in `data/asks/` and deletes them |
| `hooks/guard.js`, `privacy/command.js` | Refuses publishing, switching safeguards off, and writing game text here |
| `hooks/privacy-context.js` | Gives the policy to every session and agent |
| `privacy/check.js`, `rules.js`, `private-text.js` | The check behind the Git hooks |
| `scripts/protect.mjs`, `privacy/installed.js` | `npm run protect` and `npm run approve` |
| `scripts/verify-privacy.mjs` | Tests of all safeguards, in temporary repositories |
| `hooks/sample.js` | Development tool: records the shape of a payload without its text. Not registered |
| `hooks/settings.backup.json` | `.claude/settings.json` as it was before this stage |
| `status/engine.js` | Events in, agent states and counts out. Pure, no files |
| `status/store.js` | Follows `events.jsonl`, writes session logs and `team-status.json` |
| `status/board.js` | Reads sprint, stories, decisions, evidence and checks from the project |
| `status/game-project.js` | Reads title, pillars, roadmap, decisions, risks and engine version of the game |
| `status/project.js` | Joins both readers and cleans every text |
| `status/project-path.js`, `project.json` | Finds the game repository. `project.local.json` is the choice on this computer; Git ignores it |
| `scripts/set-project.mjs` | `npm run project` |
| `scripts/claude.mjs`, `status/recorder-hooks.js` | `npm run game` and `npm run studio` |
| `scripts/check-setup.mjs` | `npm run check-setup`. Changes nothing |
| `data/` | Recorded activity. Git ignores all of it except `raw-sample.jsonl` |
| `scripts/verify-live.mjs` | Tests of the recorder, engine, board and endpoints, in a temporary folder |
| `scripts/verify-screens.mjs` | Tests of what the screens say |
| `scripts/verify-choreography.mjs` | Tests of who does what for which event, with stand-in people |
| `engine-config.js` | Reads the selected engine from the project's settings |
| `org.json` | Generated roster: one entry per agent |
| `nav.json` | Generated walking map |
| `scripts/build-org.mjs` | Writes `org.json` |
| `scripts/verify-office.mjs` | Checks desks, layout, roster and walking routes |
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
| `screenshots/` | `overview.jpg` is stage 1; `people.jpg` is the Programming pod and `line-up.jpg` shows 21 of the people at stage 2; `live.jpg` is a test run at stage 3; `events.jpg` is a test run at stage 4 |
| `public/agents.js` | **The API for controlling people.** Knows nothing about meshes |
| `public/js/cast.js` | Runs each person: sitting, standing up, walking, chairs, idle habits |
| `public/js/poses.js` | Every pose and gesture as numbers, no Three.js |
| `public/js/people.js` | Draws the people: bones, arm and leg bending, instancing |
| `public/js/people-geometry.js` | Body parts and the register of every shape |
| `public/js/people-clothes.js` | Tops, trousers, sleeves, shoes, bags and badges |
| `public/js/people-hair.js` | Hairstyles, hats, glasses, headphones |
| `public/js/people-shapes.js` | Modelling helpers and the skull outline that head items fit |
| `public/js/appearance.js` | Who wears what: wardrobes, palette, casting. No Three.js |
| `public/js/navigation.js` | Walking map and path finding, no Three.js |
| `public/js/labels.js` | Name labels, speech bubbles, symbols |
| `public/js/test-panel.js` | The hidden panel behind the T key |
| `public/js/live.js` | Connection to the server: stream, polling, stale and offline |
| `public/js/screen-content.js` | **What each screen says** for a status. Pure, no canvas |
| `public/js/screens.js` | Paints the monitors and wall screens |
| `public/js/overlay.js` | Header, numbers, `Needs you` panel, floor plan, legend |
| `public/js/choreographer.js` | **Decides who does what for which event.** No Three.js, no page |
| `public/js/props.js` | Folders, paper, bell, red light, camera flash, new pictures on the lounge TV, whiteboard, dimming |
| `public/js/panels.js` | Clicking and hovering on people and wall screens, side card, event log, Follow |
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
- The view is centred in the part that the event log leaves free.
- `rig.overShoulder(point, yaw)` is the only view outside these limits. Dragging is off until `rig.leave()` or another view. `rig.track(getPoint)` keeps a moving point in the picture until a drag.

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

Every screen has its own canvas and `CanvasTexture`. Monitors are 512 pixels wide. `screens.js` owns what they show; to change that, edit `screen-content.js`. For a quick experiment:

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

## People

### Roster: `org.json`

`npm run org` reads `.claude/agents/*.md` and `.claude/docs/agent-roster.md`. Never edit `org.json` by hand. Each entry has `id`, `displayName`, `tier` (1, 2, 3 or `"engine"`), `department`, `reportsTo`, `reportsToSource`, `reportsToEvidence` (the file it came from), `alsoReportsTo`, `model`, `oneLineRole` and `deskId`. Anything that does not fit, such as an agent without a desk, goes in `issues`; there are none now.

- `reportsTo` is the first manager named under "Reports to" in the agent's own file. Where the file says "via `lead-programmer`", it is that lead. Otherwise it is the agent that lists it under "Delegates to".
- `reportsToSource` is `documented`, `top-level` (the three directors) or `inferred` (the department lead, because no document names a manager). Four are inferred: `security-engineer`, `accessibility-specialist`, `community-manager`, `live-ops-designer`.

### API: `public/agents.js`

`studioOffice.agents` in the browser console is the same module.

| Call | Effect |
|---|---|
| `setState(id, state, message)` | Status dot, matching behaviour, optional speech bubble |
| `mark(id, state)` | Status dot only; the choreographer orders the behaviour itself |
| `walkTo(id, deskId, { carry })` | Walks to stand beside a desk, with a folder in that colour if given. Promise of `{ arrived }`, false if interrupted |
| `returnToDesk(id)` | Walks back and sits down. Same promise |
| `say(id, text, seconds)` | Speech bubble |
| `focus(id)` | Camera flies to the person |
| `play(id, activity)` | One animation without a status: `idle`, `typing`, `stand`, `sit`, `raise`, `slump`, `sleep`, `celebrate` |
| `joinMeeting(id)` | Walks to a free War Room seat. `returnToDesk` leaves it |
| `act(id, name, { towards })` | `give`, `take` or `review`, turned to another person |
| `settle(id, place, activity)` | Puts somebody at the desk or in the War Room at once, without walking |
| `hold(id, color)`, `showTool(id, icon)`, `hush(id)`, `isHome(id)` | Folder in the hand; tool symbol; end the bubble; seated at the own desk? |
| `journal` | The last orders: `{ time, agent, action, cause }` |
| `list()`, `get(id)`, `ready`, `settings` | Roster with current states; start-up promise; `sleepAfterSeconds` (600) |

| State | Colour | Behaviour |
|---|---|---|
| `idle` | grey `#8A94A6` | Sits or stands at ease |
| `working` | green `#35E08B` | Goes to the desk and types |
| `handoff` | blue `#3FA0FF` | At ease; the caller adds `walkTo` with a folder |
| `waiting` | amber `#FFB347` | Raises a hand, with a question mark |
| `rejected` | red `#FF4D5E` | Head down, short shake of the head |
| `done` | white `#F4F8FF` | Two hops, then settles |

The orders take `{ cause }`: the id of the recorded event. `cause: null` means by hand, from the T panel or the console.

A new order interrupts the old one safely at any moment. When every agent has been idle and nothing was called for `sleepAfterSeconds`, all go to sleep at their desks; any call wakes them. The live connection sets `sleepAfterSeconds` to 0, because then the server decides when the office sleeps.

### Looks

- About 2.1 units tall, height varied by 5% either way. At most 1,500 triangles each; `people.js` logs an error above that.
- **One studio, 49 individuals.** Everybody shares the same build, palette (`CLOTH`, 18 muted colours in matched `COMBOS`) and department details. They differ in top (18 kinds), trousers (6), hairstyle (18), hair colour, hat, glasses, headphones, bag, height, shoulders, hips and limbs.
- `WARDROBES` in `appearance.js` says what each role picks from. Directors: blazers, roll-necks, long coats, gold pin. Leads: layered jackets and a lit badge. Programming: hoodies, technical jackets, headphones. Engine specialists: utility and cargo wear with a lit shoulder patch. Design, art and narrative: haori, cardigans, knits, dungarees, berets, scarves. QA and release: utility jackets, vests, cargo trousers, tool pouches, headsets. Localization: smart casual with lanyards.
- Presentation is mixed on purpose: about 22 feminine, 20 masculine and 7 neutral.
- `dressStudio()` dresses people in desk order. Each agent id seeds 60 candidate looks, and the one least like everybody already dressed wins. There is no randomness, so looks never change between restarts. Moving a desk or changing the roster or wardrobes can change the looks of the people after it in desk order.
- `npm run verify` fails if two people look too much alike.
- To add a garment, hairstyle or hat, add its shape to `GARMENTS`, `HAIR` or `HEADWEAR`, then name it in a wardrobe. Keep tops clear of the legs with `hem()`.
- Everybody has the department colour on one sleeve and one cuff. Engine specialists also wear the engine's colour: Godot `#4f9fd8`, Unity `#b9c2d0`, Unreal `#c98a55`. The palette had no engine colours, so these were added.
- People cast a soft blob shadow and never trigger a shadow refresh.

### Engine Room team

Chosen by the owner: the selected engine's specialists (now the five Godot agents) start standing at the lit rack. Unity and Unreal specialists sit at their desks. All 15 keep their Programming desks; `returnToDesk` and `working` send the Godot team there. Spots are in `ENGINE_ROOM` in `cast.js`.

### Walking map: `nav.json`

- 300 x 200 cells of 0.2 units, `.` open and `#` blocked, for a walker 0.6 wide. It is measured from the bounding boxes of the real furniture, glass walls and columns when the page opens.
- If the furniture changed, the page uses the new map at once and saves it over `nav.json`. The server accepts that only from its own page and only if the data is exactly a walking map.
- Chairs count as furniture where they normally stand. People get in and out sideways, beside the chair, after it has rolled back 0.5.
- When two people meet, the one later in the roster waits. After 4 seconds it looks for a way around, and if there is none it squeezes past. Nobody waits forever.
- Without a free route the walk ends with `arrived: false`. Somebody who cannot get home is put back at the desk.
- People outside the picture are moved but not drawn.
- The Engine Room's low pipe wall was shortened from 8.8 to 7 units, because it blocked the War Room door.

### Labels

HTML above the canvas, scaled with zoom. Below 25 screen pixels per unit idle labels hide. When space is short a label moves up, and an idle one shrinks to a dot in the department colour. Labels never cover a hanging sign unless the person is active.

## Other objects to attach to

- `studioOffice.surfaces`, same fields as a monitor: `war-whiteboard`, `war-display-1`, `war-display-2`, `lounge-tv`, `arcade-screen`, `entrance-directory`, `corridor-monitor`.
- `studioOffice.racks`: `godot`, `unity`, `unreal`, each `{ id, active, mesh, position }`.
- `studioOffice.anchors`: `desk-bell`, as `{ object, offset }`.
- `studioOffice.tickers`: a `Set` of `(elapsedSeconds, delta) => void`, called every frame. Add animation here.
- `studioOffice.goTo(id)`: `all`, `directors`, `pods`, `engine`, `war`, `lounge`, `entrance`.
- `studioOffice.refreshShadows()`: shadows are drawn once. Call this after adding or moving something that casts a shadow. Moving characters use soft blob shadows, not a refresh every frame.
- `studioOffice.rig.focusOn(point, [width, height])`: flies the camera to any point.
- `studioOffice.cast` and `studioOffice.labels`: the people's internals. Use `agents.js` instead.
- Each desk record also has `chair` and `mug`: instances that can be moved after the scene is built.

### Names

`desk:<id>`, `seat:<id>`, `monitor:<desk id>:<index>`, `rug:<department>`, `sign:<place>`, `rack:<engine>`, `neon:<text>`, `light:<name>`, `inst:<geometry>|<material>`.

Repeated furniture is merged into `InstancedMesh` objects, so a single chair or mug is not an object of its own. For clickable things, use the anchors, screens and desk records.

## Engine racks

**Selected engine: Godot**, set by the owner on 2027-01-01 as `engine.name` in the root `project.yaml`. The Godot rack glows cyan; Unity and Unreal are dark. Only the name is set: version, language and specialists are for `/setup-engine`.

`GET /api/engine` returns `{ name, source, rack }`. The engine that the game itself was made with (`project.godot` or Unity's `ProjectVersion.txt`) comes first. Without one it looks in this repository's `project.local.yaml`, then `project.yaml`, then `technical-preferences.md`, the same order as `_yh_engine_name` in `.claude/hooks/yaml-helper.sh`. After the engine changes, reload the page and the matching rack lights cyan. The Web engine has no rack, so all three stay dark.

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

Japanese text uses system fonts: Hiragino on macOS, Yu Gothic or Meiryo on Windows, Noto or IPA on Linux. Posters are original and show no real games or brands. Wall clocks show real time: Tokyo by the vending machines and above the bookshelf, and Kuala Lumpur (the owner's time) below the first one. 

## Performance

- Measured in headless Chromium: about 401 draw calls and 312,000 triangles for the whole office. The 49 people are 142 of those draw calls, one for each kind of body part, garment or accessory.
- Animating all 49 people takes about 0.16 ms of processor time a frame on the build machine, and 0.32 ms while all 49 walk at once (slowest frame 3.2 ms). Each body part is one `InstancedMesh` shared by everybody.
- Pixel ratio is capped at 2. If two readings in a row are below 50 frames a second, the page lowers the resolution by an eighth, down to half. `studioOffice.fps` holds the last reading.
- Resizing the canvas erases it. Only call `resize()` at the start of a frame, before drawing, as `main.js` does. Resizing after drawing makes the screen flash black.
- **Not measured yet:** the frame rate on a MacBook Air. The build machine has no graphics card.

## Live activity

```
Claude Code -> hooks/emit.js -> data/events.jsonl -> server (status/) -> /events -> live.js -> choreographer.js -> agents.js
```

### Hooks

The recorder is registered in `.claude/settings.json` **beside** the existing hooks. No existing entry was changed; restore `hooks/settings.backup.json` to undo it. It runs with `async: true` where a short delay does not matter, so Claude Code does not wait. `Stop`, `StopFailure`, `Interrupt` and `SessionEnd` are not async, because an async hook is killed when Claude Code exits right after them. It prints nothing, always exits 0 and has a 5 second timeout. Without Node or without this folder it does nothing.

**Sessions in the game's folder.** Claude Code loads these hooks only for a session started in this repository. `npm run game` starts one in the game's folder and passes the entries of the recorder and the privacy guard, and no others, with `--settings` for that session only. Nothing is written to the game repository or to your personal settings. The studio's agents and skills do not exist there; for those use `npm run studio`. Options after `--` go to Claude Code. `sessions[].place` is `game`, `studio`, `other`, or `null` when unknown.

Checked against the official hooks reference and real payloads of Claude Code 2.1.358 (`data/raw-sample.jsonl`).

| Event | Used for | Fields read |
|---|---|---|
| `SessionStart`, `SessionEnd` | Session time | `source`, `cwd`; `reason` |
| `UserPromptSubmit` | Activity, first slash command | Whether `prompt` starts with a command of this project, or is a background agent's report (then only its run id and status word) |
| `PreToolUse`, `PostToolUse`, `PostToolUseFailure` | Current tool and file, files changed, launches | `tool_name`, `tool_use_id`, path, program names, `subagent_type`, `description` of a launch, the name of a `Skill` if it is a command of this project, `agentId` and `status` of its result, exit code, whether the command is a test or build |
| `PostToolBatch` | Calls that were blocked. Claude Code reports these nowhere else | The fixed first words of `tool_response` |
| `PermissionRequest`, `Notification` | Who waits for you, and for what | `tool_name`, path, program names, the first question of `AskUserQuestion` (never its choices or your answer); `notification_type`, `message` |
| `PermissionDenied` | Calls blocked by auto mode | Rule name in square brackets |
| `SubagentStart`, `SubagentStop` | An agent starts and stops | `agent_id`, `agent_type` |
| `Stop`, `StopFailure`, `Interrupt` | End of a turn, agents that were cut off | `background_tasks` ids; `error`; `source`, `reason` |

Existing logging that stays as it was: `log-agent.sh` and `log-agent-stop.sh` write agent starts and stops to `production/session-logs/agent-audit.log`, without tools, files or tasks. There is no conflict.

### Event format

One JSON object per line. Always present: `id`, `ts`, `sessionId`, `hook`, `agent`, `tool`, `filePath`, `command`, `ok`, `message`, `attributed`, `run`. Unavailable values are `null`. A blocked call has the hook name `ToolBlocked`. Some events add `toolUseId`, `target`, `task`, `startedRun`, `background`, `openRuns`, `source`, `reason`, `status`, `reportedRun`, `notification`, `folder`, `check`, `checkResult` or `interrupted`.

- `command` holds program names, such as `git commit, npm run`. Arguments are never kept.
- `filePath` is relative to the project. Outside it, the home folder is written as `~`.
- `message` is at most 120 characters. `task` is the short label given when an agent is launched, at most 100 characters, with anything that looks like a credential or email address hidden.
- What Claude asks you is never in this file; see `data/asks/` under [Files written](#files-written). The launch label is the only free text that is stored.
- `check` is `test` or `build` for a known runner (npm, Godot, pytest, cargo and others). `checkResult` is `pass` or `fail` only if the outcome of the whole command line settles it: not behind a pipe, `;` or `||`, not in the background, not for a program that is missing. Else `null`.

### Who did what

1. The payload's `agent_type` names the agent. `attributed` is true.
2. A payload without agent fields belongs to the main session, `you+claude`. Claude Code always sends the fields for a subagent.
3. `Notification` has no agent fields at all. It goes to the one agent with an open `PermissionRequest` in that session. If there is not exactly one, it stays `unknown` and no character raises a hand. `attributed` is false either way.

### Live status

| Change | Rule |
|---|---|
| `working` | `SubagentStart`. The message is the launch label |
| `handoff` | The manager from `org.json`, for 12 seconds after their agent starts, unless busy. **`handoffSource: "org-chart"`**: in reality the main session launched the agent. The three directors have no manager, so they get no hand-over |
| `done`, then `idle` | `SubagentStop`, for 20 seconds, with a hand-over back to the manager |
| `rejected` | The launch failed, a background agent reported failure, the agent stopped right after a blocked call, or it stopped while its permission request was open. The message is the reason, for example `Blocked by a permission rule: rm`. Stays until the agent starts again, or 20 seconds after the session ended. Other tool errors are only recorded |
| `waiting`, `needs-you` | A `permission_prompt` or `elicitation_dialog` notification. Claude Code sends it about 6 seconds after asking. Ends with the agent's next event. `needs-you` also stands for an API error (`StopFailure`) until the session goes on or ends. Waiting for your next prompt (`idle_prompt`) is not a request |
| `idle` without `done` | The agent was cut off: Esc, an API error, the session ended, or Claude Code no longer lists it as running |
| `sleeping` | No event for 3 minutes. Agents keep their own state. When every session has ended, the page shows `Session ended` until then |

**Sessions.** Each run, file list and count belongs to one session.

- A session is `open`, `ended`, or `unknown` after 30 silent minutes without an end event.
- The header and the session counts describe the selected session. It stays selected until it ends, or is silent for 3 minutes while another works. Then the open session with the latest event takes over.
- Each agent appears once, from one session, named in its `sessionId`. An active state wins over idle, then the selected session wins.
- `/status.json?session=<id>` shows one session only.

| Count | Source | Scope |
|---|---|---|
| `handoffs` | Recorded hand-overs, out and back | Selected session |
| `rejects` | Changes to `rejected` | Selected session |
| `blockedCommands` | Calls refused by a hook, a permission rule, auto mode or you | Selected session |
| `filesChanged` | Different files of this repository or the game with a successful Write, Edit or NotebookEdit. Changes made by shell commands are not visible | Selected session |
| `storiesDone` | Stories whose file says done | Project |
| `screenshots` | Pictures in the evidence folder | Project |
| `agentsActiveNow` | Agents in `working` | All sessions |
| `eventsPerMinute` | Events of the last 30 minutes / 30 | All sessions |

`toolCount` counts an agent's finished calls, and `filesTouched` its successful file calls.

**Fields that the screens need:**

| Field | Meaning |
|---|---|
| `requests[]` | What waits for you: `kind` (`permission`, `question`, `error`), `agent`, `tool`, `detail` (program, file or question), `message` (the notification's own text), `since`, `sessionId` |
| `tiers` | `{ active, total }` for directors, leads, specialists and engine specialists. The active ones add up to `agentsActiveNow` |
| `activity[]` | Events per clock minute and tier for the last 30 minutes. `claude` is the main session, `other` is unknown or helpers. Empty minutes are left out |
| `agents[].recentTools` | The last 5 finished calls: `tool`, `file`, `command`, `time`, `ok` |
| `agents[].lastTaskEndedAt` | When the last task ended, in any session |
| `lastCheck` | The newest test or build command: `kind`, `result`, `command`, `agent`, `time` |
| `project` | See [Game project](#game-project) |

**Fields that the animations need**, all taken from recorded events:

| Field | Meaning |
|---|---|
| `agents[].eventId` | The event behind the current state |
| `agents[].team` | The `/team-…` command that this agent was started under, else `null` |
| `agents[].filesEdited` | Different files written or edited with success |
| `events[].tool`, `filePath`, `run` | As recorded |
| `events[].danger` | `true` if a hook, a permission rule or auto mode blocked a shell command. Not when you declined it yourself |
| `events[]` with hook `office:screenshot` | A new picture in the evidence folder, with `url`. Agent `unknown`, because no hook says who made it |

A picture is new if it appeared while the server was running, kept its size and date for two checks a second apart, and starts like a real picture. Renamed pictures are not new. Everything in the folder when the server starts is history.

### Files written

- `data/events.jsonl`: everything the recorder wrote. Never cleaned up automatically. You may delete it while no session runs.
- `data/sessions/<date-time>-<session id>.jsonl`: the same events per session, only ever added to. At start the server reads these and `events.jsonl`; the event `id` stops repeats.
- `data/asks/<session>~<run>~<event id>.json`: the words of one open question (200 characters) or notification (160), readable only by you. The recorder deletes them when the question is answered, at your next prompt, and when the turn or session ends; the office deletes them as soon as nobody waits. After a crash they go within a day, once the office runs or a new session starts. Words that an earlier version wrote into the logs are removed when the office starts.
- `data/team-status.json`: the latest status, replaced in one step. It holds those words too while the question is open. Its clock values are from the time of writing.
- `data/.recorder.lock`: only one server writes. A second one on another port only shows, and takes over if the first disappears.

### Game project

The game lives in its own repository. Only real files there count, and nothing is ever written to it. The folder is, in this order:

1. `STUDIO_OFFICE_PROJECT`
2. `project.local.json`, written by `npm run project -- <folder>`
3. The folder named in `project.json`, looked for beside this repository and in `~/Documents/GitHub`, `~/Projects`, `~/GitHub`, `~/Developer`, `~/Documents`, `~/Desktop` and `~`. Of several copies, the one that Git used last

A chosen folder that is missing is never replaced by another. The files are read again every 5 seconds. What cannot be read then is `null`, never the older value; `project.readAt` is the time of the last reading. `project.branch` is the branch that is checked out, because the office shows whatever is on that branch.

| Part | Read from |
|---|---|
| `project.name`, `version`, `pillars` | `docs/design/game_design.json`: `project`, and `high_concept.direction_pillars`, else `design_pillars` |
| `project.engine` | `config/features` in `project.godot`, or Unity's `ProjectVersion.txt` |
| `board.mission` | The first roadmap stage with unfinished steps in a direction that is in development. `goal` is its `done_when`. The screens call it a stage, not a sprint |
| `board.stories` | The steps of all roadmap stages. First words of the status: completed, done → `done`; (in) review → `review`; in progress, in development → `in progress`; planned, to do → `backlog`. **Anything else has the status `null` and is shown as unclassified.** `statusText` is the original |
| `board.decisions`, `project.questions` | Tables in `docs/design/DECISIONS.md`: rows with a date and a decision, and the questions below a heading with "open" |
| `board.risks` | `production/risk-register/*.md` |

Studio files in the same repository (below) are more exact, so a sprint or story file there replaces the roadmap. Owners and departments are shown only if the file names them.

### Project board

These are the files that the studio's own commands write, looked for in the game repository.

| Part | Read from | Found in this repository on 2027-01-01 |
|---|---|---|
| Sprint, goal, stories, owners | `production/sprint-status.yaml`; else the newest `production/sprints/sprint-*.md` and the story files `production/epics/*/story-*.md` | No |
| Slash command | First prompt of the selected session | Live |
| Decisions | `docs/architecture/adr-*.md` | No |
| Evidence | `production/qa/evidence/`, with subfolders | No such folder |
| Checks | `production/qa/smoke-*.md` verdicts, and test results in `reports/` and `test-results/` | No |

The paths come from the studio's own skills and templates. Missing sources are listed in `board.missing`. A result without a clear verdict, or with no tests run, has `result: null`. `blocked` stories keep that status. The newest picture has `result: pass` or `fail` if an evidence document beside it names the picture and every criterion is filled in.

### Server API

| Endpoint | Answer |
|---|---|
| `GET /status.json` | The complete status now |
| `GET /events` | Server-sent events named `status`: the full status on connecting, then one for each real change. Running clocks are not a change; `eventsPerMinute` alone is sent at most every 30 seconds. An event named `alive` every 5 seconds confirms that the data is still right |
| `GET /evidence/<file>` | A picture from the evidence folder. 404 for anything else, including links that lead out |
| `GET /api/engine`, `GET /api/org`, `GET`/`PUT /api/nav` | Engine, roster, walking map |

The activity endpoints answer only requests addressed to `localhost` or `127.0.0.1`, so another website cannot read them.

### Acting out events

`choreographer.js` turns each status into orders. Each person has a posture (from the state) and a queue of errands (walks). A new posture interrupts an errand; errands run one at a time and only while the person has no work.

| Recorded event | What happens |
|---|---|
| `office:handoff-out` (after `SubagentStart`) | The manager takes a folder, gold for directors, else the department colour, walks over, gives it, says the task (8 words at most) and goes home. The agent looks up, takes it, then types. It starts without the folder after 20 seconds or at its first tool. A busy manager goes later |
| `SubagentStart` | Typing. The ring on the name label fills over 10 minutes |
| `PreToolUse` | Symbol for 1.5 seconds: pencil (Edit, Write), magnifier (Read, Grep, Glob), terminal (Bash), globe (web), puzzle piece (anything else) |
| `PostToolUse` of an edit | A sheet of paper lands on the desk for each different file, 6 at most |
| `SubagentStop`, `done` | Celebrates, carries the folder back, sits down |
| `office:rejected` | The folder turns red, the person slumps, a red bubble gives the reason, and the manager comes to review |
| `ToolBlocked` with `danger` | Red light above the entrance |
| `Notification` for a permission | The agent raises a hand with "?". The bell on the `YOU` desk hops and glows. Header: `Needs you`. Ends with the answer |
| `SubagentStart` with `team` | The agent walks to a War Room seat, without a folder, and leaves on its `SubagentStop`. The command alone moves nobody. The whiteboard always shows the real stories, coloured by status |
| `office:screenshot` | Flash at the `qa-tester` desk, and the picture slides onto the lounge TV for 15 seconds |
| 3 minutes without an event | Everybody without work sleeps and the light drops to 70%. The next event wakes them |

**No replays.** Each event id is acted out once, and never if it is older than 30 seconds. The first status after opening the page, a lost connection or a hidden tab only puts everybody in their real place.

**Connection.** If the stream breaks, the page asks for `/status.json` every second and keeps trying the stream. After 5 seconds without either it goes offline: walks stop, everybody goes idle, all values become `—` and every screen says `No connection`. A server that hangs without closing the connection is noticed after 15 silent seconds (`Connection stale`). The header always shows when the data was last confirmed.

**Clicking.** A click on a person, or on a row of the event log, opens the side card and flies behind their shoulder; away from the desk the camera follows them. A click on a wall screen moves the camera in front of it. Esc goes back. Log rows in italics were attributed by Claude Code itself; upright rows were worked out by the office or have no known agent. `Follow` sends the camera along with each new hand-over.

**To check that nothing moves without an event,** compare `studioOffice.agents.journal` with the ids in `/status.json`. Each `cause` is an event id, or `quiet since <time>` for falling asleep.

**Not built:** there is no character for you at the `YOU` desk, so `you+claude` activity shows only in the log, the numbers and the chart.

### Screens

`screen-content.js` turns a status into plain content, and `screens.js` paints a screen only when its content changed, at most 3 a frame. No monitor shows more than 6 lines below its heading.

| Screen | Shows |
|---|---|
| `creative-director` | Title, current sprint or stage and its goal; vision pillars |
| `technical-director` | The latest 3 decisions with date and status; tracked risks and open questions |
| `producer` | Backlog and In progress; Review and Done. Cards of the current stage come first with an amber frame. Unclassified stories are only counted |
| Leads | Stories that name the department or one of its people, with status and owner; who in the pod works now |
| Specialists | Task, file, the last 5 finished tool calls with times |
| `qa-tester` | The newest evidence picture with pass, fail or `—` |
| Engine specialists | Engine and version of the game, the last test or build and its result |
| Anybody else, at rest | Studio logo and the time since the last task ended |
| `YOU` desk | What waits for you |
| `lounge-tv` | Eight numbers and the events a minute for 30 minutes, coloured by tier |
| `war-whiteboard` | Stories as notes, coloured by status: work in hand first, then the current stage |
| `war-display-1`, `war-display-2`, `corridor-monitor` | Stories by status; who works now; state of the studio |

`arcade-screen` and `entrance-directory` are decoration and show no data.

The chart colours passed a check for colour-blind readers on this background. `studioOffice.live.screens.page('monitor:producer:0')` returns what a screen says.

**Around the picture** (`overlay.js`): project name, state, session clock and active people by tier; the numbers; `Needs you` with who asks, what, the source and "Answer in your Claude Code terminal"; the floor plan with a dot for each person who is not idle and a cross at the middle of the view. A click on the plan moves the camera there.

### Seen with real Claude Code (2.1.358, scripted model answers, 2027-01-02)

Hand-overs, six agents at once, tools, files, done, a blocked `rm`, a permission request, `/team-audio`, new screenshots, a server restart and a blocked stream were run. Every order had a matching event. For stage 5: a question, a permission request, an API error, five agents with a passing test, a hanging server and its return. Every number on the overview, the producer's monitors and the lounge TV was equal to `team-status.json`. `npm run game` and `npm run studio` were run with a question, a file change and agents. Not run: a signed-in Claude with this version, and the frame rate on a MacBook Air.

### Limits

- A `SubagentStop` means that the agent stopped, not that the work is right. The office never counts a story as done because of it.
- "Stopped right after a blocked call" is the best available sign that a block ended a task. An agent whose very last call was blocked after finishing everything else also shows as rejected.
- `SubagentStart` does not name its task. The label is shown once that is certain, normally at once.
- If Claude Code crashes, its agents stay `working` for up to 30 minutes.
- Older Claude Code versions ignore events that they do not know. Some print a notice about it. `Interrupt` needs 2.1.335.
- Not seen in a real run, only built from the documentation: `PermissionDenied`, `elicitation_dialog`.
- Test and build commands are recognised by name. A project script with another name is not seen. A pass means exit code 0.
- A session started in the game's folder is seen only with `npm run game`. Plain `claude` there, the Claude desktop app and cloud sessions are not.
- A team ends at your next typed prompt. Agents started later belong to no team, even if you meant to continue it.
- The hand-over walks follow the org chart, not a message between two agents.
- `git pull` or an edit that changes a picture makes it new. Two edits of the same file show one sheet.
- The feed holds the last 50 events. If more arrive between two messages, symbols or walks can be missing, but the states are right.
- Agent teams, git worktrees and Windows were not tested.

## Privacy and Git safety

This repository is public and the game's is private. Each layer works without the others.

| Layer | What it does | What it cannot do |
|---|---|---|
| `PRIVACY-POLICY.md` | Imported by `CLAUDE.md`, and given to every session and every agent when it starts, including built-in and future ones and those in the game's folder (`npm run game`) | It is an instruction |
| `.gitignore` | Leaves out recorded activity, local settings, evidence pictures and keys | Nothing for files that are added by force or already tracked |
| `hooks/guard.js` and `permissions.deny` | Refuses `git push`, every change on GitHub, new remotes, `--no-verify`, changes to Git hooks, and writing game text or keys into files here that Git does not ignore | Reads commands, so a program can hide one. Only for sessions that load these settings |
| `pre-commit`, `commit-msg` | Checks the staged files and the message | Can be skipped by you with `--no-verify` |
| `pre-push` | Checks everything that would become public, each commit and message, also what a later commit removed. Refuses every push from a Claude session | Works only where `npm run protect` was run |

**What is blocked:** files that belong on one computer; recorded activity under any name; known kinds of keys, and passwords in quotes; personal folder paths; any file that the game's repository holds or ever held; eight words in a row that are also in a text file of the game, unless they are public already; labels of five words or more that the office recorded; every picture or other binary file, until you approve that exact version. A message names the file, line and rule and never repeats the text.

- The Git hooks run a copy in `.git/studio-guard/`, so that other branches are protected too. `npm start`, `npm run check-setup` and each new Claude session say when it is missing or out of date. Without Node.js or the copy, commits and pushes are refused. Existing hooks are never overwritten.
- `npm run approve` and `npm run protect` refuse to run for Claude. Approvals are kept in `.git/studio-guard/approved.json`.
- **Not caught:** a retelling in other words, single names, a picture you approve without looking, and text typed into a website. If the game is not on the computer, nothing can be compared with it; the check says so.
- Tested with real Claude Code 2.1.358 and scripted answers: the main session, all 49 agents, three built-in agents, an agent started by an agent and a newly added one all received the policy. Three differently written pushes by an agent were refused, with permission prompts switched off.

## Later stages

Not built yet: terminal output, pull request status, clickable objects other than people and wall screens.
