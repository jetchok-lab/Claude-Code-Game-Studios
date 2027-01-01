// Runs the people: who sits, walks, types or sleeps, and how they get from one to the
// other. agents.js gives the orders; poses.js and people.js do the drawing.
import * as THREE from 'three';
import { floorHeight } from './config.js';
import { designPerson, randomFrom, seedFrom } from './appearance.js';
import { People } from './people.js';
import { CHEER_SECONDS, GESTURES, P, POSES, POSE_SIZE, ease, holdFolder, talk } from './poses.js';
import { NavMap, standingSpots } from './navigation.js';

const WALK_SPEED = 1.9; // units a second
const STRIDE = 1.45; // units covered by one left-right cycle
const CHAIR_OUT = 0.5; // how far a chair rolls back to let someone up
const CHAIR_SPEED = 1.3;
const PERSONAL_SPACE = 0.75;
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

class Actor {
  constructor(cast, agent, desk, member) {
    Object.assign(this, { cast, agent, desk, member, id: agent.id, design: member.design });
    this.random = randomFrom(seedFrom(`${agent.id}:habits`));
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
    this.carryColor = null;
    this.carryAmount = 0;
    this.talkUntil = 0;
    this.talkAmount = 0;
    const phase = this.random();
    /** What the pose functions may know about this person. */
    this.context = {
      time: phase * 50, poseTime: 0, phase, variety: this.random(), height: this.design.height,
      standing: ['relaxed', 'folded', 'hip'][Math.floor(this.random() * 3)],
      monitors: desk.monitors.length, seated: true, stride: 0, pace: 0, carry: false, keyZ: 0, mugZ: 0,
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
    this.rest = rest ?? this.rest;
    this.script = script;
  }
  endTrip(arrived) {
    const { trip } = this;
    this.trip = null;
    trip?.resolve({ arrived, agentId: this.id, deskId: trip.deskId });
  }

  get seatPoint() {
    const { seat, facing } = this.desk;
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
      yield* this.shuffle(this.desk.seat.x, this.desk.seat.z, 0.7);
    } else if (this.place === 'front') {
      this.setPose('stand');
      yield* this.shuffle(this.desk.seat.x, this.desk.seat.z, 0.3);
    }
  }

  * leaveDesk(goal) {
    yield* this.rise();
    if (this.place !== 'front') return;
    const spots = standingSpots(this.cast.nav, this.desk).slice(0, 4);
    const out = spots.sort((a, b) => Math.hypot(a.x - goal.x, a.z - goal.z) - Math.hypot(b.x - goal.x, b.z - goal.z))[0]
      ?? this.cast.nav.nearestOpen(this.x, this.z);
    if (out) yield* this.follow([out]);
    this.place = 'floor';
    this.slideGoal = 0;
  }

  /** Walks along points at an even pace, turning smoothly into each corner. */
  * follow(points) {
    const { context } = this;
    this.setPose('walk', 0.3);
    let left = 0;
    let last = this;
    for (const point of points) { left += Math.hypot(point.x - last.x, point.z - last.z); last = point; }
    for (const point of points) {
      for (;;) {
        const delta = yield;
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
    }
    context.pace = 0;
  }

  /** Plans from the current position, and again if furniture is in between. */
  * travel(goal) {
    const path = this.cast.nav.findPath(this, goal);
    if (!path) {
      console.warn(`${this.id}: no way to (${goal.x.toFixed(1)}, ${goal.z.toFixed(1)})`);
      return false;
    }
    yield* this.follow(path);
    return true;
  }

  * takeSeat() {
    if (this.place === 'seat') return;
    const { desk, cast } = this;
    if (this.place === 'floor') {
      const spots = standingSpots(cast.nav, desk).slice(0, 4);
      const near = spots.sort((a, b) => Math.hypot(a.x - this.x, a.z - this.z) - Math.hypot(b.x - this.x, b.z - this.z))[0]
        ?? cast.nav.nearestOpen(desk.seat.x, desk.seat.z);
      if (!(yield* this.travel(near))) return;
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
    this.endTrip(this.place === 'seat');
  }

  * thenRest(before, rest) {
    yield* before;
    this.rest = rest;
  }

  * celebrate() {
    const wasSeated = this.place === 'seat';
    yield* this.rise();
    this.setPose('cheer', 0.15);
    yield* this.wait(CHEER_SECONDS);
    this.setPose('stand', 0.3);
    yield* this.wait(0.3);
    if (wasSeated) yield* this.takeSeat();
    this.rest = wasSeated ? 'sit' : 'stand';
  }

  update(delta, still) {
    const { context, desk } = this;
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
      if (script.next(delta).done && this.script === script) this.script = null;
    } else {
      const rest = this.rest === 'sit' && this.place !== 'seat' ? 'stand' : this.rest;
      this.setPose(rest, rest === 'sleep' ? 1.6 : 0.45);
      if (this.place === 'seat') this.slideGoal = rest === 'typing' || rest === 'sleep' ? -this.pull : 0;
    }
    context.seated = this.place === 'seat';
    context.carry = this.carryColor !== null;
    context.keyZ = -(0.3 * desk.depth + 0.5 + this.slide);
    context.mugZ = -(0.28 * desk.depth + 0.5 + this.slide);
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
    const { pose, from, context } = this;
    POSES[this.poseName](pose, context);
    this.gesture?.apply(pose, context, this.gesture.time / this.gesture.seconds);
    const k = this.blend > 0 ? ease(context.poseTime / this.blend) : 1;
    if (k < 1) for (let i = 0; i < POSE_SIZE; i++) if (i !== P.mug) pose[i] = from[i] + (pose[i] - from[i]) * k;
    this.talkAmount = approach(this.talkAmount, this.cast.now < this.talkUntil && this.poseName !== 'sleep' ? 1 : 0, delta * 3);
    talk(pose, context, this.talkAmount);
    this.carryAmount = approach(this.carryAmount, context.carry ? 1 : 0, delta * 3);
    holdFolder(pose, context, ease(this.carryAmount));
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
    const order = new Map();
    const seated = [];
    for (const agent of org.agents) {
      if (office.desks.has(agent.deskId)) seated.push(agent);
      else console.error(`${agent.id} has no desk, so it has no character`);
    }
    const deskOrder = [...office.desks.keys()];
    seated.sort((a, b) => deskOrder.indexOf(a.deskId) - deskOrder.indexOf(b.deskId));
    const designs = seated.map((agent) => {
      const n = order.get(agent.department) ?? 0;
      order.set(agent.department, n + 1);
      return designPerson(agent, { color: departments.get(agent.department)?.color ?? '#D9A94E', order: n });
    });
    this.people = new People(office.scene, office.materials, designs);
    this.actors = new Map(seated.map((agent, i) => [agent.id, new Actor(this, agent, office.desks.get(agent.deskId), this.people.members[i])]));
    for (const actor of this.actors.values()) this.people.tint(actor.member, 'mug', actor.desk.mug.color);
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
    for (const actor of this.actors.values()) actor.update(delta, this.still);
    this.people.commit();
  }

  moveChair(actor) {
    const { facing, chair } = actor.desk;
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
      if (!shown) _m.scale(new THREE.Vector3(0, 0, 0));
      mesh.setMatrixAt(index, _m);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // ---- Orders from agents.js ------------------------------------------------------------
  /** Starts an activity: idle, typing, raise, slump, celebrate, sleep, stand or sit. */
  perform(id, activity) {
    const actor = this.actors.get(id);
    const rest = { typing: 'typing', sleep: 'sleep', sit: 'sit' }[activity];
    if (rest) return actor.run(actor.thenRest(actor.home(), rest), rest);
    if (activity === 'celebrate') return actor.run(actor.celebrate());
    if (activity === 'stand') return actor.run(actor.thenRest(actor.rise(), 'stand'), 'stand');
    // These happen wherever the person is. Someone half-way into a chair finishes first.
    const settled = { idle: 'sit', raise: 'raise', slump: 'slump' }[activity];
    const between = actor.place === 'front' ? actor.takeSeat() : null;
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
  crown(id, out) { return this.people.crown(this.actors.get(id).member, out); }
  isAsleep(id) { return this.actors.get(id).poseName === 'sleep'; }
}
