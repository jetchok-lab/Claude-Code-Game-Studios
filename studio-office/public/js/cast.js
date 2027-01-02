// Runs the people: who sits, walks, types or sleeps, and how they get from one to the
// other. agents.js gives the orders; poses.js and people.js do the drawing.
import * as THREE from 'three';
import { floorHeight } from './config.js';
import { dressStudio, randomFrom, seedFrom } from './appearance.js';
import { People } from './people.js';
import { ACTS, CHEER_SECONDS, GESTURES, P, POSES, POSE_SIZE, ease, holdFolder, talk } from './poses.js';
import { NavMap, standingSpots } from './navigation.js';

const WALK_SPEED = 1.9; // units a second
const STRIDE = 1.45; // units covered by one left-right cycle
const CHAIR_OUT = 0.5; // how far a chair rolls back to let someone up
const CHAIR_SPEED = 1.3;
const PERSONAL_SPACE = 0.75;
const MEET = 0.62; // somebody this close ahead is in the way
const PATIENCE = 4; // seconds to wait for somebody before squeezing past
const LOOK_AGAIN = 0.8; // seconds between two searches for a way around
const MEETING_TABLE = { x: 22.7, z: -14.4 };
const NO_SIZE = new THREE.Vector3(0, 0, 0);
const TURN = Math.PI * 2;

/** Where the selected engine's specialists stand, facing the lit rack or each other. */
const ENGINE_ROOM = {
  centre: [23.2, -4.6],
  spots: [[21.95, -5.1, 'rack'], [23.1, -5.6, 'group'], [24.35, -5.1, 'group'], [24.7, -3.6, 'group'], [22.3, -3.2, 'rack']],
};

const yawTowards = (dx, dz) => Math.atan2(-dx, -dz);
const wrap = (a) => ((a + Math.PI) % TURN + TURN) % TURN - Math.PI;
const approach = (value, goal, step) => (value < goal ? Math.min(goal, value + step) : Math.max(goal, value - step));
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();

class Actor {
  constructor(cast, agent, desk, member) {
    Object.assign(this, { cast, agent, desk, member, id: agent.id, design: member.design });
    this.random = randomFrom(seedFrom(`${agent.id}:habits`));
    this.station = desk; // whose chair is used: the own desk, or a War Room seat
    this.place = 'seat'; // 'seat', 'front' (between chair and desk) or 'floor'
    this.slide = 0; // chair offset: + rolled back, - pulled in
    this.slideGoal = 0;
    this.pull = Math.min(0.3, Math.max(0, 0.3 * desk.depth + 0.5 - 0.62));
    this.x = desk.seat.x;
    this.z = desk.seat.z;
    this.yaw = desk.rotationY;
    this.pose = new Float32Array(POSE_SIZE);
    this.from = new Float32Array(POSE_SIZE);
    this.script = null;
    this.trip = null; // { resolve } while a walk promise is open
    this.rest = 'sit'; // pose to settle into when a script ends
    this.gesture = null;
    this.nextGesture = 2 + this.random() * 16;
    this.walking = false;
    this.held = false; // waiting for somebody to pass
    this.meetingSeat = null;
    this.act = null;
    this.hidden = false; // not drawn, because it is outside the picture
    this.carryColor = null;
    this.carryAmount = 0;
    this.talkUntil = 0;
    this.talkAmount = 0;
    const phase = this.random();
    /** What the pose functions may know about this person. */
    this.context = {
      time: phase * 50, poseTime: 0, phase, variety: this.random(), height: this.design.height,
      standing: ['relaxed', 'folded', 'hip'][Math.floor(this.random() * 3)],
      monitors: desk.monitors.length, seated: true, stride: 0, pace: 0, carry: false, keyZ: 0, mugZ: 0, side: 1,
    };
    this.setPose('sit', 0);
  }

  setPose(name, seconds = 0.45) {
    if (this.poseName === name) return;
    this.from.set(this.pose);
    this.poseName = name;
    this.context.poseTime = 0;
    this.blend = seconds;
    this.gesture = null;
  }

  /** Starts a new script; an open walk promise learns that it was interrupted. */
  run(script, rest) {
    this.endTrip(false);
    this.endAct(false);
    this.walking = this.held = false;
    this.context.pace = 0;
    this.rest = rest ?? this.rest;
    this.script = script;
  }
  endTrip(arrived) {
    const { trip } = this;
    this.trip = null;
    trip?.resolve({ arrived, agentId: this.id, deskId: trip.deskId });
  }

  endAct(finished) {
    const { act } = this;
    this.act = null;
    act?.resolve({ finished });
  }

  get seatPoint() {
    const { seat, facing } = this.station;
    return { x: seat.x - facing.x * this.slide, z: seat.z - facing.z * this.slide };
  }

  // ---- Movements. Each yields once per frame and receives the frame time. -------------
  * wait(seconds) { for (let t = 0; t < seconds;) t += yield; }

  * turnTo(yaw, speed = 6) {
    while (Math.abs(wrap(yaw - this.yaw)) > 0.02) {
      const delta = yield;
      const gap = wrap(yaw - this.yaw);
      this.yaw += Math.sign(gap) * Math.min(Math.abs(gap), delta * speed * Math.min(1, 0.25 + Math.abs(gap)));
    }
  }

  /** Small moves beside the chair, without turning to face the way. */
  * shuffle(x, z, seconds) {
    const from = { x: this.x, z: this.z };
    for (let t = 0; t < seconds;) {
      t += yield;
      const k = ease(t / seconds);
      this.x = from.x + (x - from.x) * k;
      this.z = from.z + (z - from.z) * k;
    }
  }

  * rise() {
    if (this.place === 'seat') {
      if (this.poseName !== 'sit') this.setPose('sit', 0.35);
      this.slideGoal = CHAIR_OUT;
      while (this.slide < CHAIR_OUT - 0.001) yield;
      this.place = 'front';
      this.setPose('stand', 0.7);
      yield* this.shuffle(this.station.seat.x, this.station.seat.z, 0.7);
    } else if (this.place === 'front') {
      this.setPose('stand');
      yield* this.shuffle(this.station.seat.x, this.station.seat.z, 0.3);
    }
  }

  * leaveDesk(goal) {
    yield* this.rise();
    if (this.place !== 'front') return;
    const spots = standingSpots(this.cast.nav, this.station).slice(0, 4);
    const out = spots.sort((a, b) => Math.hypot(a.x - goal.x, a.z - goal.z) - Math.hypot(b.x - goal.x, b.z - goal.z))[0]
      ?? this.cast.nav.nearestOpen(this.x, this.z);
    if (out) yield* this.follow([out]);
    this.place = 'floor';
    this.meetingSeat = null;
    this.slideGoal = 0;
  }

  /**
   * Walks along points at an even pace, turning smoothly into each corner. With a `goal`
   * it makes way for others: one of two people who meet waits, the other walks around.
   */
  * follow(points, goal = null) {
    const { context, cast } = this;
    this.setPose('walk', 0.3);
    this.walking = true;
    const length = (list) => list.reduce((sum, p, i) => { const last = i ? list[i - 1] : this; return sum + Math.hypot(p.x - last.x, p.z - last.z); }, 0);
    let left = length(points);
    let waited = 0;
    let looked = -Infinity;
    let squeezeUntil = -Infinity;
    for (let next = 0; next < points.length;) {
      const point = points[next];
      for (;;) {
        const delta = yield;
        const other = goal && cast.now > squeezeUntil ? cast.inTheWay(this, point) : null;
        this.held = other !== null;
        if (other) {
          waited += delta;
          context.pace = approach(context.pace, 0, delta * 6);
          const theyGoFirst = other.walking && !other.held && other.index < this.index;
          if (!theyGoFirst && cast.now - looked > LOOK_AGAIN) {
            looked = cast.now;
            const around = cast.nav.findPath(this, goal, cast.standingNear(this));
            if (around && length(around) < left + 9) {
              points = around;
              left = length(points);
              next = -1;
              squeezeUntil = cast.now + 0.3; // time to turn away
              break;
            }
          }
          if (waited > PATIENCE) { waited = 0; squeezeUntil = cast.now + 1.6; } // nobody is stuck for ever
          continue;
        }
        const dx = point.x - this.x;
        const dz = point.z - this.z;
        const distance = Math.hypot(dx, dz);
        if (distance < 0.015) break;
        const gap = wrap(yawTowards(dx, dz) - this.yaw);
        this.yaw += Math.sign(gap) * Math.min(Math.abs(gap), delta * 7.5);
        // Slow for sharp turns and for the last steps.
        const wanted = Math.max(0.22, Math.min(1, left / 0.7) * Math.max(0, 1 - Math.abs(gap) / 1.5));
        context.pace = approach(context.pace, wanted, delta * 4);
        const step = Math.min(distance, context.pace * WALK_SPEED * delta);
        this.x += dx / distance * step;
        this.z += dz / distance * step;
        left -= step;
        context.stride = (context.stride + step / (STRIDE * (0.45 + 0.55 * context.pace))) % 1;
      }
      next += 1;
    }
    context.pace = 0;
    this.walking = this.held = false;
  }

  /** Plans from the current position, and again if furniture is in between. */
  * travel(goal) {
    const path = this.cast.nav.findPath(this, goal);
    if (!path) {
      console.warn(`${this.id}: no way to (${goal.x.toFixed(1)}, ${goal.z.toFixed(1)})`);
      return false;
    }
    yield* this.follow(path, goal);
    return true;
  }

  * takeSeat(desk = this.desk) {
    if (this.place !== 'floor' && this.station !== desk) yield* this.leaveDesk(desk.seat);
    if (this.place === 'seat') return;
    const { cast } = this;
    if (this.place === 'floor') {
      const spots = standingSpots(cast.nav, desk).slice(0, 4);
      const near = spots.sort((a, b) => Math.hypot(a.x - this.x, a.z - this.z) - Math.hypot(b.x - this.x, b.z - this.z))[0]
        ?? cast.nav.nearestOpen(desk.seat.x, desk.seat.z);
      if (!(yield* this.travel(near))) {
        if (desk !== this.desk) return;
        yield* this.wait(1); // no way home: say so and put them back, rather than leave them lost
        console.warn(`${this.id} was put back at their desk, because no way leads there`);
        return this.sitDown(desk);
      }
      while (Math.abs(this.slide) > 0.001) yield; // the other chair is still rolling back
      this.station = desk;
      this.slideGoal = CHAIR_OUT;
      while (this.slide < CHAIR_OUT - 0.001) yield;
      this.place = 'front';
      yield* this.follow([{ x: desk.seat.x, z: desk.seat.z }]);
    }
    this.slideGoal = CHAIR_OUT;
    this.setPose('stand', 0.25);
    yield* this.turnTo(desk.rotationY);
    while (this.slide < CHAIR_OUT - 0.001) yield;
    this.setPose('sit', 0.75);
    const seat = this.seatPoint;
    yield* this.shuffle(seat.x, seat.z, 0.75);
    this.place = 'seat';
    this.slideGoal = 0;
    while (Math.abs(this.slide) > 0.001) yield;
  }

  /** In the chair at once, without walking. */
  sitDown(desk) {
    this.slide = this.slideGoal = 0;
    this.cast.moveChair(this);
    Object.assign(this, { station: desk, place: 'seat', x: desk.seat.x, z: desk.seat.z, yaw: desk.rotationY });
    if (desk === this.desk) this.meetingSeat = null;
    this.setPose('sit', 0);
  }

  /** Takes a War Room chair, or stands at the table when all are taken. */
  * join(seat, spot) {
    if (seat) yield* this.takeSeat(seat);
    else {
      if (this.place !== 'floor') yield* this.leaveDesk(spot);
      if (yield* this.travel(spot)) yield* this.turnTo(spot.yaw);
    }
    this.rest = 'meeting';
    this.endTrip(seat ? this.station === seat && this.place === 'seat' : Math.hypot(this.x - spot.x, this.z - spot.z) < 0.1);
  }

  * visit(goal) {
    if (this.place !== 'floor') yield* this.leaveDesk(goal);
    const arrived = yield* this.travel(goal);
    this.setPose('stand', 0.3);
    if (arrived) yield* this.turnTo(goal.yaw);
    this.rest = 'stand';
    this.endTrip(arrived);
  }

  * home() {
    yield* this.takeSeat();
    this.rest = 'sit';
    this.carryColor = null;
    this.endTrip(this.place === 'seat' && this.station === this.desk);
  }

  * thenRest(before, rest) {
    yield* before;
    this.rest = rest;
  }

  * slumpFor(seconds) {
    if (this.place === 'front') yield* this.takeSeat(this.station);
    this.setPose('slump');
    yield* this.wait(seconds);
    this.rest = this.place === 'seat' ? 'sit' : 'stand';
  }

  /** With `stay` the person remains standing, ready to walk off. */
  * celebrate(stay = false) {
    const wasSeated = this.place === 'seat' && !stay;
    yield* this.rise();
    this.setPose('cheer', 0.15);
    yield* this.wait(CHEER_SECONDS);
    this.setPose('stand', 0.3);
    yield* this.wait(0.3);
    if (wasSeated) yield* this.takeSeat(this.station);
    this.rest = wasSeated ? 'sit' : 'stand';
  }

  update(delta, still) {
    const { context, station: desk } = this;
    context.poseTime += delta;
    if (!still) context.time += delta;
    if (this.slide !== this.slideGoal) {
      this.slide = approach(this.slide, this.slideGoal, delta * CHAIR_SPEED);
      this.cast.moveChair(this);
    }
    if (this.place === 'seat') {
      const seat = this.seatPoint;
      this.x = seat.x;
      this.z = seat.z;
    }
    if (this.script) {
      const script = this.script;
      if (script.next(delta).done && this.script === script) {
        this.script = null;
        this.walking = this.held = false;
        this.endTrip(true); // an order without a walk ends with its script
      }
    } else {
      const rest = this.rest === 'sit' && this.place !== 'seat' ? 'stand' : this.rest;
      this.setPose(rest, rest === 'sleep' ? 1.6 : 0.45);
      if (this.place === 'seat') this.slideGoal = rest === 'typing' || rest === 'sleep' ? -this.pull : 0;
    }
    context.seated = this.place === 'seat';
    context.carry = this.carryColor !== null;
    context.keyZ = -(0.3 * desk.depth + 0.5 + this.slide);
    context.mugZ = -(0.28 * desk.depth + 0.5 + this.slide);
    if (this.act && (this.act.time += delta) >= this.act.seconds) this.endAct(true);
    if (this.hidden) { // everything goes on, only the drawing waits
      this.stale = true;
      return;
    }
    if (still) return this.draw(1);

    const resting = !this.script && (this.poseName === 'sit' || this.poseName === 'stand');
    if (!resting) this.gesture = null;
    else if (!this.gesture && (this.nextGesture -= delta) < 0) {
      const names = Object.keys(GESTURES).filter((name) => context.seated || !GESTURES[name].seated);
      if (!context.carry) this.gesture = { ...GESTURES[names[Math.floor(this.random() * names.length)]], time: 0 };
      this.nextGesture = 7 + this.random() * 16;
    }
    if (this.gesture && (this.gesture.time += delta) >= this.gesture.seconds) this.gesture = null;
    this.draw(delta);
  }

  draw(delta) {
    this.stale = false;
    this.cast.drawn += 1;
    const { pose, from, context } = this;
    POSES[this.poseName](pose, context);
    this.gesture?.apply(pose, context, this.gesture.time / this.gesture.seconds);
    const k = this.blend > 0 ? ease(context.poseTime / this.blend) : 1;
    if (k < 1) for (let i = 0; i < POSE_SIZE; i++) if (i !== P.mug) pose[i] = from[i] + (pose[i] - from[i]) * k;
    this.talkAmount = approach(this.talkAmount, this.cast.now < this.talkUntil && this.poseName !== 'sleep' ? 1 : 0, delta * 3);
    talk(pose, context, this.talkAmount);
    this.carryAmount = approach(this.carryAmount, context.carry ? 1 : 0, delta * 3);
    holdFolder(pose, context, ease(this.carryAmount));
    this.act?.apply(pose, context, this.act.time / this.act.seconds);
    const sipping = pose[P.mug] > 0.5;
    if (sipping !== this.sipping) {
      this.sipping = sipping;
      this.cast.showDeskMug(this, !sipping);
    }
    this.cast.people.place(this.member, pose, this.x, floorHeight(this.x, this.z), this.z, this.yaw);
  }
}

export class Cast {
  /** `org` is org.json; `nav` is nav.json or a freshly built map. */
  constructor(office, org, nav) {
    this.office = office;
    this.nav = new NavMap(nav);
    this.now = 0;
    this.still = false; // true when the viewer asked for reduced motion
    const departments = new Map(office.departments.map((d) => [d.id, d]));
    const seated = [];
    for (const agent of org.agents) {
      if (office.desks.has(agent.deskId)) seated.push(agent);
      else console.error(`${agent.id} has no desk, so it has no character`);
    }
    const deskOrder = [...office.desks.keys()];
    seated.sort((a, b) => deskOrder.indexOf(a.deskId) - deskOrder.indexOf(b.deskId));
    const designs = dressStudio(seated, (id) => departments.get(id)?.color ?? '#D9A94E');
    this.people = new People(office.scene, office.materials, designs);
    this.actors = new Map(seated.map((agent, i) => [agent.id, new Actor(this, agent, office.desks.get(agent.deskId), this.people.members[i])]));
    this.crowd = [...this.actors.values()];
    this.crowd.forEach((actor, index) => { actor.index = index; });
    this.drawn = 0; // people drawn in the last frame
    for (const actor of this.crowd) this.people.tint(actor.member, 'mug', actor.desk.mug.color);
    this.fillEngineRoom(office.engine.rack);
  }

  /** The selected engine's specialists start the day at their rack. */
  fillEngineRoom(rack) {
    const team = [...this.actors.values()].filter((actor) => rack && actor.design.engine === rack);
    team.slice(0, ENGINE_ROOM.spots.length).forEach((actor, i) => {
      const [x, z, view] = ENGINE_ROOM.spots[i];
      const spot = this.nav.isOpen(x, z) ? { x, z } : this.nav.nearestOpen(x, z);
      if (!spot) return;
      const [cx, cz] = ENGINE_ROOM.centre;
      const yaw = view === 'rack' ? 0 : yawTowards(cx - spot.x, cz - spot.z);
      Object.assign(actor, { ...spot, yaw, place: 'floor', rest: 'stand' });
      actor.context.seated = false;
      actor.setPose('stand', 0);
    });
  }

  update(delta) {
    this.now += delta;
    this.drawn = 0;
    const { camera } = this.office;
    for (const actor of this.crowd) {
      _v.set(actor.x, 1, actor.z).project(camera);
      const room = 2.5 * camera.zoom; // so that raised arms and walkers at the edge are complete
      actor.hidden = Math.abs(_v.x) > 1 + room * 2 / (camera.right - camera.left) || Math.abs(_v.y) > 1 + room * 2 / (camera.top - camera.bottom);
      actor.update(delta, this.still);
    }
    if (this.drawn) this.people.commit();
  }

  /** The nearest person standing or walking just ahead on the way to `point`. */
  inTheWay(actor, point) {
    const dx = point.x - actor.x;
    const dz = point.z - actor.z;
    const length = Math.hypot(dx, dz) || 1;
    let best = null;
    let nearest = Math.min(MEET, length + 0.1);
    for (const other of this.crowd) {
      if (other === actor || other.place === 'seat') continue;
      const ox = other.x - actor.x;
      const oz = other.z - actor.z;
      const distance = Math.hypot(ox, oz);
      // Somebody beside counts too if they go first, so that two people never walk as one.
      const ahead = (ox * dx + oz * dz) / length;
      const goesFirst = other.walking && !other.held && other.index < actor.index && distance < 0.55;
      if (distance >= nearest || ahead < distance * (goesFirst ? -0.3 : 0.45)) continue;
      nearest = distance;
      best = other;
    }
    return best;
  }

  /** Everybody close by who is on their feet, as obstacles for a way around. */
  standingNear(actor) {
    return this.crowd.filter((other) => other !== actor && other.place !== 'seat' && Math.hypot(other.x - actor.x, other.z - actor.z) < 4);
  }

  moveChair(actor) {
    const { facing, chair } = actor.station;
    for (const { mesh, index, matrix } of chair) {
      _m.copy(matrix);
      _m.elements[12] -= facing.x * actor.slide;
      _m.elements[14] -= facing.z * actor.slide;
      mesh.setMatrixAt(index, _m);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  showDeskMug(actor, shown) {
    for (const { mesh, index, matrix } of actor.desk.mug.parts) {
      _m.copy(matrix);
      if (!shown) _m.scale(NO_SIZE);
      mesh.setMatrixAt(index, _m);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // ---- Orders from agents.js ------------------------------------------------------------
  /** Starts an activity and resolves when it ends or settles. See agents.js for the names. */
  perform(id, activity, seconds = 3.5) {
    const actor = this.actors.get(id);
    this.start(actor, activity, seconds);
    return new Promise((resolve) => {
      if (actor.script) actor.trip = { resolve, deskId: null };
      else resolve({ arrived: true, agentId: id, deskId: null });
    });
  }

  start(actor, activity, seconds) {
    const rest = { typing: 'typing', sleep: 'sleep', sit: 'sit' }[activity];
    if (rest) return actor.run(actor.thenRest(actor.home(), rest), rest);
    if (activity === 'celebrate' || activity === 'cheer') return actor.run(actor.celebrate(activity === 'cheer'), actor.rest === 'typing' ? 'sit' : undefined);
    if (activity === 'discourage') return actor.run(actor.slumpFor(seconds));
    if (activity === 'attend') return actor.run(actor.thenRest(actor.home(), 'sit'), 'sit');
    if (activity === 'stand') return actor.run(actor.thenRest(actor.rise(), 'stand'), 'stand');
    // These happen wherever the person is. Someone half-way into a chair finishes first.
    const settled = { idle: 'sit', raise: 'raise', slump: 'slump', meeting: 'meeting' }[activity];
    const between = actor.place === 'front' ? actor.takeSeat(actor.station) : null;
    actor.run(between ? actor.thenRest(between, settled) : null, settled);
  }

  /** Walks to stand beside another desk, or back to the person's own. */
  walk(id, deskId, carry = null) {
    const actor = this.actors.get(id);
    const desk = this.office.desks.get(deskId);
    return new Promise((resolve) => {
      const own = desk.id === actor.desk.id;
      const goal = own ? null : this.visitorSpot(actor, desk);
      if (!own && !goal) return resolve({ arrived: false, agentId: id, deskId });
      actor.run(own ? actor.home() : actor.visit(goal), own ? 'sit' : 'stand');
      actor.goal = goal;
      actor.trip = { resolve, deskId };
      actor.carryColor = carry;
      if (carry !== null) this.people.tint(actor.member, 'folder', carry);
    });
  }

  /** Walks into the War Room and sits down at the table. */
  meet(id) {
    const actor = this.actors.get(id);
    const place = this.meetingPlace(actor);
    return new Promise((resolve) => {
      if (!place) return resolve({ arrived: false, agentId: id, deskId: 'war-room' });
      actor.run(actor.join(place.seat, place.spot), 'stand');
      actor.goal = place.seat ? null : place.spot;
      actor.meetingSeat = place.seat ?? place.spot;
      actor.trip = { resolve, deskId: 'war-room' };
    });
  }

  meetingPlace(actor) {
    const taken = this.crowd.filter((other) => other !== actor && other.meetingSeat).map((other) => other.meetingSeat);
    if (actor.meetingSeat) return actor.meetingSeat.chair ? { seat: actor.meetingSeat } : { spot: actor.meetingSeat };
    const seat = this.office.meeting.find((item) => !taken.includes(item));
    if (seat) return { seat };
    for (const [dx, dz] of [[-5.3, 0], [5.3, 0], [-5.3, 1.4], [5.3, 1.4], [-5.3, -1.4], [5.3, -1.4], [-4.2, 3.2], [4.2, 3.2], [-2, 3.4], [2, 3.4], [0, 3.4], [-4.2, -3.2], [4.2, -3.2]]) {
      const spot = { x: MEETING_TABLE.x + dx, z: MEETING_TABLE.z + dz, yaw: yawTowards(-dx, -dz) };
      if (this.nav.isOpen(spot.x, spot.z) && taken.every((t) => t.chair || Math.hypot(t.x - spot.x, t.z - spot.z) > PERSONAL_SPACE)) return { spot };
    }
    return null;
  }

  /** One short action: give, take or review. `towards` is the id of the other person. */
  act(id, name, towards) {
    const actor = this.actors.get(id);
    const other = this.actors.get(towards);
    actor.endAct(false);
    if (other) actor.context.side = (other.x - actor.x) * Math.cos(actor.yaw) - (other.z - actor.z) * Math.sin(actor.yaw) < 0 ? -1 : 1;
    return new Promise((resolve) => { actor.act = { ...ACTS[name], time: 0, resolve }; });
  }

  /** Puts somebody in the right place and posture at once, for a state that nobody saw begin. */
  settle(id, place, activity) {
    const actor = this.actors.get(id);
    actor.run(null, 'sit');
    actor.carryColor = null;
    actor.carryAmount = 0;
    actor.goal = null;
    const meeting = place === 'war' ? this.meetingPlace(actor) : null;
    if (meeting?.spot) {
      actor.sitDown(actor.desk); // tidies the chair
      Object.assign(actor, { ...meeting.spot, place: 'floor', meetingSeat: meeting.spot });
    } else {
      actor.sitDown(meeting?.seat ?? actor.desk);
      actor.meetingSeat = meeting?.seat ?? null;
    }
    actor.rest = { typing: 'typing', sleep: 'sleep', meeting: 'meeting', raise: 'raise' }[activity] ?? 'sit';
    actor.setPose(actor.rest, 0);
  }

  setCarry(id, color) {
    const actor = this.actors.get(id);
    actor.carryColor = color;
    if (color !== null) this.people.tint(actor.member, 'folder', color);
  }

  /** True when the person sits at their own desk. */
  isHome(id) { const actor = this.actors.get(id); return actor.place === 'seat' && actor.station === actor.desk; }

  /** A free place beside the desk, facing whoever sits there. */
  visitorSpot(actor, desk) {
    const taken = [...this.actors.values()].filter((other) => other !== actor && other.place === 'floor').map((other) => other.goal ?? other);
    const spots = standingSpots(this.nav, desk);
    const spot = spots.find((s) => taken.every((t) => Math.hypot(t.x - s.x, t.z - s.z) > PERSONAL_SPACE)) ?? spots[0];
    return spot && { ...spot, yaw: yawTowards(desk.seat.x - spot.x, desk.seat.z - spot.z) };
  }

  talk(id, seconds) { this.actors.get(id).talkUntil = this.now + seconds; }
  stopTalking(id) { this.actors.get(id).talkUntil = 0; }

  /** World position just above the head. */
  crown(id, out) {
    const actor = this.actors.get(id);
    if (actor.stale) { actor.draw(0); this.people.commit(); }
    return this.people.crown(actor.member, out);
  }
  isHidden(id) { return this.actors.get(id).hidden; }
  isAsleep(id) { return this.actors.get(id).poseName === 'sleep'; }
}
