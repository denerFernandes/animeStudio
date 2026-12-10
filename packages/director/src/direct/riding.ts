/**
 * Vehicles and riding: placing vehicles, mounting, dismounting, riding and falling off.
 */
import type { Beat, Place } from "../types";
import type { BlockScene } from "./scene";
import { r3 } from "./shared";
import { closest } from "./vocabulary";

/** How much of a pull-in is the brake (as a share of the ground it would cover at speed), and of a pull-away the getting up to speed. */
const BRAKE = 0.4;
/** A pull-in: at speed at first, braking into the stop (a bezier whose first slope is 1 + BRAKE and whose last is 0); a pull-away is its mirror. */
const PULL_IN = [r3(0.5 / (1 + BRAKE)), 0.5, r3(1 / (1 + BRAKE)), 1];
const PULL_AWAY = [r3(1 - 1 / (1 + BRAKE)), 0, r3(1 - 0.5 / (1 + BRAKE)), 0.5];

/**
 * A vehicle on a lane. With nothing else it drives by and leaves the frame (invisible before and
 * after). With `stop` (a place) it pulls in on the beat's moment, brakes and stands there — to the
 * end of the block, or until `until`, when it pulls away and leaves. With `from` (a place) it
 * stands there from the block's first frame (the block after a cut) and pulls away on the beat's
 * moment. Its wheels keep to the road (the `drive` clip's `stride`); a `brake` clip of its rig plays
 * round the halt. `id` names it, so that other beats reach it (`fixture` for its clips, `look`,
 * going in and out through its door).
 */
export function vehicle(this: BlockScene, b: Beat, at: number, until?: number) {
  const kind = (b.kind as string) ?? "car";
  const v = this.kit.vehicles?.[kind];
  if (!v) return this.issue("error", `unknown vehicle "${kind}"${closest(kind, Object.keys(this.kit.vehicles ?? {}))}`);
  const taken = (id: string) => this.actors.some((a) => a.id === id);
  if (typeof b.id === "string" && taken(b.id)) return this.issue("error", `line ${b.line} "vehicle": "${b.id}" is already in block "${this.block.id}" (a vehicle's \`id\` is a name of its own)`);
  let n = this.actors.filter((a) => a.character === v.character).length + 1;
  while (taken(`${kind}${n}`)) n++;
  const id = typeof b.id === "string" ? b.id : `${kind}${n}`;
  const centre = this.present.length ? this.present.reduce((a, p) => a + this.xAt(p, at), 0) / this.present.length : 960;
  const leftToRight = b.dir !== "left";
  const speed = v.speed ?? 950;
  // The lanes: the set's `nearLane` / `farLane` marks (with a `y`), else just above the near
  // ground, or the far ground for the far lane (smaller there, by the set's depth scale).
  const far = b.lane === "far", ds = this.setDef.depthScale ?? 0.6;
  const laneY = far ? (this.setDef.marks.farLane?.y ?? (this.setDef.ground.far !== undefined ? this.setDef.ground.far - 16 * ds : this.setDef.ground.near - 16)) : (this.setDef.marks.nearLane?.y ?? this.setDef.ground.near - 16);
  const place = (x: number) => this.addActor(id, x, { character: v.character, y: laneY, scale: v.scale * (far ? ds : 1), z: far ? 0.3 : 1, flip: !leftToRight, palette: b.color ? { paint: b.color as string } : undefined , holds: 0 });
  if (b.stop === undefined && b.from === undefined) {
    const x0 = leftToRight ? centre - 1500 : centre + 1500;
    const x1 = leftToRight ? centre + 2100 : centre - 2100;
    const dur = Math.abs(x1 - x0) / speed;
    const start = at - 0.3;
    place(x0);
    this.push({ at: this.t(start), actor: id, action: "walkTo", x: Math.round(x1), duration: r3(dur), clip: "drive", ease: "linear" });
    this.tracks[`actors.${id}.opacity`] = [[0, 0], [this.t(start) - 0.001 > 0 ? this.t(start) - 0.001 : 0, 0], [this.t(start), 1], [this.t(start + dur), 1], [this.t(start + dur) + 0.001, 0]];
    return;
  }
  if (b.stop !== undefined && b.from !== undefined) return this.issue("error", `line ${b.line} "vehicle": \`from\` (standing there when the block starts, pulling away on the beat) and \`stop\` (pulling in on the beat) are two beats`);
  // A drive along the lane: the wheels keep to the ground covered (the scene eases the clip with the move).
  const drive = (t: number, x0: number, x1: number, dur: number, ease: number[]) => {
    this.push({ at: this.t(t), actor: id, action: "walkTo", x: Math.round(x1), duration: r3(dur), clip: "drive", ease });
    this.walks.push({ actor: id, t0: t, t1: t + dur, x0, x1 });
  };
  let x: number, leave: number | undefined;
  if (b.stop !== undefined) {
    // In from beyond the picture, at speed, braking into the stop.
    x = this.placeX(b.stop as Place, at);
    const x0 = leftToRight ? Math.min(centre, x) - 1500 : Math.max(centre, x) + 1500;
    const start = Math.max(at, this.t0);
    // (`duration`: how long the pull-in takes — or, of one standing there, the pull-away; else by its speed.)
    const dur = typeof b.duration === "number" && b.duration > 0 ? b.duration : ((1 + BRAKE) * Math.abs(x - x0)) / speed;
    place(x0);
    this.tracks[`actors.${id}.opacity`] = [[0, 0]];
    this.fadeTo(id, start, 1);
    drive(start, x0, x, dur, PULL_IN);
    // The body dips on its springs as it comes to a halt (a rig that brings the clip).
    const dip = this.clipLength(id, "brake");
    if (dip > 0) this.push({ at: this.t(start + dur - dip / 2), actor: id, action: "play", clip: "brake", loop: false, duration: r3(dip), fadeIn: 0.08, fadeOut: 0.12, layer: 1 });
    leave = until === undefined ? undefined : Math.max(until, start + dur + 0.1);
  } else {
    x = this.placeX(b.from as Place, this.t0);
    place(x);
    leave = Math.max(at, this.t0);
  }
  if (leave === undefined || leave >= this.t1) return;
  // Away: gathering speed, out of the picture, and gone.
  this.departs.set(id, leave);
  const x1 = leftToRight ? Math.max(centre, x) + 2100 : Math.min(centre, x) - 2100;
  const dur = b.from !== undefined && typeof b.duration === "number" && b.duration > 0 ? b.duration : ((1 + BRAKE) * Math.abs(x1 - x)) / speed;
  drive(leave, x, x1, dur, PULL_AWAY);
  if (leave + dur < this.t1) this.fadeTo(id, leave + dur, 0);
}

/** Vehicles standing in the block, sized for their first rider. */
export function placeVehicles(this: BlockScene) {
  for (const v of this.block.vehicles ?? []) {
    const def = this.kit.vehicles?.[v.kind];
    if (!def) {
      this.issue("error", `vehicle "${v.id}": unknown kind "${v.kind}"${closest(v.kind, Object.keys(this.kit.vehicles ?? {}))}`);
      continue;
    }
    const first = (this.block.beats ?? []).find((b) => (b.do === "mount" || b.do === "ride") && b.vehicle === v.id)?.who;
    const rider = (Array.isArray(first) ? first[0] : first) as string | undefined;
    const scale = r3(def.scale * (rider && this.kit.cast[rider] ? this.scaleOf(rider) : 1));
    const x = v.at ? this.placeX(v.at, this.t0) : rider && this.present.includes(rider) ? this.xAt(rider, this.t0) + 150 * this.scaleOf(rider) : this.mark("center").x;
    this.addActor(v.id, x, { character: def.character, scale, z: 1.9, flip: v.facing === "left", palette: v.color ? { paint: v.color } : undefined , holds: 0 });
    this.vehicleOf.set(v.id, { kind: v.kind, scale });
    // Upright from the start (a track holds its first key before it: a later "lying" would show).
    const up = this.lyingPose(v.id);
    if (up) this.push({ at: 0, actor: v.id, action: "pose", control: "view", value: up, duration: 0 });
    if (v.wear) this.wear(v.id, v.wear, this.t0);
  }
}

/** A vehicle drawn lying on its side: pose "lying" of its `view` control; returns its upright pose. */
export function lyingPose(this: BlockScene, vehicle: string): string | undefined {
  const poses = Object.keys(((this.kit.characters[this.characterOf(vehicle)]?.controls ?? {}) as Record<string, { type: string; poses?: object }>).view?.poses ?? {});
  return poses.includes("lying") ? (poses.find((p) => p !== "lying") ?? "side") : undefined;
}

/** Keeps a character's ground shadow on the floor while its body goes down (sitting) or hides it (lying). */
export function shadow(this: BlockScene, actor: string, abs: number, o: { drop?: number; hide?: boolean }, dur: number) {
  const doc = this.kit.characters[this.characterOf(actor)];
  const s = this.scaleOf(actor);
  if (o.drop !== undefined && (doc?.skeleton as { id: string }[] | undefined)?.some((b) => b.id === "ground")) this.set(actor, "bones.ground.y", r3(-o.drop / s), abs, dur, "easeOut");
  if (o.hide !== undefined && (doc?.parts as { id: string }[] | undefined)?.some((p) => p.id === "shadow")) this.set(actor, "parts.shadow.opacity", o.hide ? 0 : 1, abs, dur * 0.6);
}

export function ridingAt(this: BlockScene, rider: string, abs: number) {
  return this.rides.find((r) => r.rider === rider && r.t0 <= abs && r.t1 > abs);
}

export function restAt(this: BlockScene, actor: string, abs: number) {
  return this.rests.find((l) => l.actor === actor && l.t0 <= abs && l.t1 > abs);
}

/** IK chains of the rider held on the vehicle: feet on the pedals, hands on the handlebar. */
const GRIPS: [string, string[]][] = [
  ["footF", ["pedalF"]],
  ["footB", ["pedalB"]],
  ["handF", ["gripF", "handlebar"]],
  ["handB", ["gripB", "handlebar"]],
];

export function grips(this: BlockScene, rider: string, vehicle: string) {
  const anchors = (this.kit.characters[this.characterOf(vehicle)]?.anchors ?? {}) as Record<string, { at: [number, number] }>;
  const chains = new Set(((this.kit.characters[this.characterOf(rider)]?.ik ?? []) as { id: string }[]).map((k) => k.id));
  return GRIPS.flatMap(([chain, names]) => {
    const anchor = names.find((n) => anchors[n]);
    return anchor && chains.has(chain) ? [{ chain, anchor }] : [];
  });
}

/** Gets on a vehicle: walks to it, sits on its `seat`, feet on the pedals, hands on the handlebar. */
/** Someone carried on another's back (a `carry`), if so: the ride whose "vehicle" is a cast member. */
export function carriedAt(this: BlockScene, actor: string, abs: number) {
  const r = this.ridingAt(actor, abs);
  return r && !this.vehicleOf.has(r.vehicle) ? r : undefined;
}

/**
 * Gets on a vehicle: walks to it, sits on its `seat`, feet on the pedals, hands on the handlebar.
 * Returns when they are on it (later than `at` when the walk over cannot fit before it), or
 * undefined when they cannot.
 */
export function mountOn(this: BlockScene, rider: string, vehicle: string | undefined, at: number): number | undefined {
  if (!vehicle || !this.vehicleOf.has(vehicle)) return void this.issue("error", `${rider} cannot mount "${vehicle ?? ""}": not a vehicle of block "${this.block.id}"${closest(vehicle ?? "", [...this.vehicleOf.keys()])} (declare it in the block's "vehicles")`);
  const doc = this.kit.characters[this.characterOf(vehicle)];
  const anchors = (doc?.anchors ?? {}) as Record<string, { at: [number, number] }>;
  if (!anchors.seat) return void this.issue("error", `"${vehicle}" cannot be ridden: its rig has no "seat" anchor`);
  const carried = this.carriedAt(rider, at);
  if (carried) return void this.issue("error", `${rider} cannot mount "${vehicle}": carried by ${carried.vehicle} then (set them down first: carry … until)`);
  if (this.ridingAt(rider, at)) return at;
  const other = this.rides.find((r) => r.vehicle === vehicle && r.t0 <= at && r.t1 > at);
  if (other) return void this.issue("error", `${rider} cannot mount "${vehicle}": ${other.rider} is riding it`);
  this.standUp(rider, at, 1.6);
  const s = this.vehicleOf.get(vehicle)!.scale;
  // A fallen vehicle is lifted back up first.
  if (this.fallen.has(vehicle)) {
    const up = this.lyingPose(vehicle);
    if (up) this.push({ at: this.t(at - 0.5), actor: vehicle, action: "pose", control: "view", value: up, duration: 0 });
    this.set(vehicle, "rotation", 0, at - 0.5, 0.4, "easeOut");
    this.set(vehicle, "scale", s, at - 0.5, 0.4, "easeOut");
    this.fallen.delete(vehicle);
  }
  const bx = this.xAt(vehicle, at);
  if (Math.abs(this.xAt(rider, at - 0.8) - bx) > 30) at = Math.max(at, this.walk(rider, bx, at - 0.8, 0.7) + 0.1);
  this.face(rider, this.facing(vehicle, at) ? "right" : "left", at);
  const rig = this.member(rider)?.rig;
  const hip = rig?.hip ?? [0, -Math.round((rig?.height ?? 200) * 0.4)];
  // The far leg goes behind the vehicle (its frame passes between the legs).
  const far = new Set(["legB1", "legB2", "footB"]);
  const parts = ((this.kit.characters[this.characterOf(rider)]?.parts ?? []) as { id: string; bone?: string; bones?: string[] }[]).filter((p) => (p.bone && far.has(p.bone)) || p.bones?.some((b) => far.has(b))).map((p) => p.id);
  this.push({ at: this.t(at), actor: rider, action: "mount", on: vehicle, anchor: "seat", point: hip, duration: 0.4, ...(parts.length ? { behind: parts } : {}) });
  for (const g of this.grips(rider, vehicle)) this.reach(rider, g.chain, { actor: vehicle, anchor: g.anchor }, at, 0.4);
  if (!this.grips(rider, vehicle).some((g) => g.chain.startsWith("foot"))) this.issue("warning", `${rider} rides "${vehicle}" without feet on pedals (anchors pedalF / pedalB or IK chains footF / footB missing)`);
  this.rides.push({ rider, vehicle, t0: at, t1: Infinity });
  // Can the legs reach the pedals? (setup positions: seat → farthest pedal, scaled)
  const legs = rig?.legLength ? Math.min(rig.legLength.F, rig.legLength.B) * this.scaleOf(rider) : undefined;
  const pedals = ["pedalF", "pedalB"].filter((p) => anchors[p]).map((p) => Math.hypot(anchors[p].at[0] - anchors.seat.at[0], anchors[p].at[1] - anchors.seat.at[1]) * s);
  if (legs && pedals.length && Math.max(...pedals) > legs * 1.02)
    this.issue("error", `${rider}'s legs (${Math.round(legs)} px) do not reach the pedals of "${vehicle}" (${Math.round(Math.max(...pedals))} px from the seat): make kit.vehicles.${this.vehicleOf.get(vehicle)!.kind}.scale smaller`);
  return at;
}

/** Gets off and stands next to the vehicle, facing the same way. */
export function dismount(this: BlockScene, rider: string, at: number) {
  const r = this.ridingAt(rider, at);
  if (!r) return this.issue("error", `${rider} cannot dismount: not riding anything then`);
  if (!this.vehicleOf.has(r.vehicle)) return this.issue("error", `${rider} cannot dismount: carried by ${r.vehicle} then (set them down with carry … until)`);
  r.t1 = at;
  this.letGo(rider, r.vehicle, at, 0.4);
  const dir = this.facing(r.vehicle, at) ? 1 : -1;
  this.slide(rider, this.xAt(r.vehicle, at) - dir * 70 * this.scaleOf(rider), at, 0.45);
}

export function letGo(this: BlockScene, rider: string, vehicle: string, at: number, dur: number) {
  this.push({ at: this.t(at), actor: rider, action: "mount", on: null, duration: dur });
  for (const g of this.grips(rider, vehicle)) this.reach(rider, g.chain, null, at, Math.min(dur, 0.3));
}

/**
 * Off whatever they ride — a vehicle or someone's back — at `at`: the ride ends, the mount is
 * undone and every hand or foot held on it lets go. Returns the ride, or undefined.
 */
export function dropOff(this: BlockScene, rider: string, at: number, dur = 0.4) {
  const r = this.ridingAt(rider, at);
  if (!r) return undefined;
  r.t1 = at;
  // (Carried, their own place did not follow the carrier: it is the carrier's now.)
  if (!this.vehicleOf.has(r.vehicle)) this.jump(rider, this.xAt(r.vehicle, at), at);
  this.push({ at: this.t(at), actor: rider, action: "mount", on: null, duration: dur });
  // (Whatever the rider holds on the ridden one: pedals, a handlebar, a neck, hands.)
  const chains = new Set<string>();
  for (const g of this.grips(rider, r.vehicle)) chains.add(g.chain);
  for (const chain of new Set(this.reachLog.filter((x) => x.actor === rider).map((x) => x.chain))) {
    const last = this.reachBefore(rider, chain, at) as { actor?: string } | null;
    if (last && typeof last === "object" && last.actor === r.vehicle) chains.add(chain);
  }
  for (const chain of chains) this.reach(rider, chain, null, at, Math.min(dur, 0.3));
  return r;
}

/** Rides to a place (mounting first if needed); `wobble` 0..1 rocks the vehicle like a beginner. */
export function ride(this: BlockScene, rider: string, b: Beat, at: number, until?: number) {
  let start = at;
  const carried = this.carriedAt(rider, at);
  if (carried) return this.issue("error", `${rider} cannot ride: carried by ${carried.vehicle} then (set them down first: carry … until)`);
  if (!this.ridingAt(rider, at)) {
    // Without "vehicle": the one they rode last.
    const last = [...this.rides].reverse().find((r) => r.rider === rider && this.vehicleOf.has(r.vehicle))?.vehicle;
    const on = this.mountOn(rider, (b.vehicle as string | undefined) ?? last, at);
    if (on === undefined) return;
    start = on + 0.45;
  }
  const r = this.ridingAt(rider, start);
  if (!r) return;
  const vehicle = r.vehicle;
  const v = this.vehicleOf.get(vehicle)!;
  if (!this.hasClip(vehicle, "drive")) return this.issue("error", `"${vehicle}" cannot ride: its rig has no "drive" clip`);
  if (b.to === undefined) return this.issue("error", `line ${b.line} "ride": needs "to"`);
  const x0 = this.xAt(vehicle, start);
  const x1 = this.placeX(b.to as Place, start, rider);
  const speed = (this.kit.vehicles?.[v.kind]?.speed ?? 240) * v.scale;
  const dur = Math.max(0.6, until !== undefined ? until - start : Math.abs(x1 - x0) / speed);
  this.walk(vehicle, x1, start, dur, { clip: "drive" });
  // The rider's own position goes along (it is where they stand when they get off).
  const own = ["ride", "hold", "idle"].find((c) => this.hasClip(rider, c));
  if (own) this.walk(rider, x1 + (this.xAt(rider, start) - x0), start, dur, { clip: own });
  const wobble = Math.min(1, Math.max(0, Number(b.wobble ?? 0)));
  if (wobble > 0) {
    // Irregular rocking (a beginner fighting for balance), back to level at the end.
    const amp = 7 * wobble;
    const rnd = (i: number) => Math.abs(Math.sin(i * 12.9898 + x0 * 0.001) * 43758.5453) % 1;
    let t = start + 0.15;
    for (let i = 0; t < start + dur - 0.35; i++) {
      const step = 0.3 + 0.25 * rnd(i);
      this.set(vehicle, "rotation", r3((i % 2 ? 1 : -1) * amp * (0.5 + 0.5 * rnd(i + 7))), t, step, "sineInOut");
      t += step;
    }
    this.set(vehicle, "rotation", 0, t, 0.3, "sineInOut");
  }
}

/** Falls off: the vehicle tips and drops on its side, the rider is thrown forward (or back) and lands lying. */
export function fall(this: BlockScene, rider: string, at: number, side: "front" | "back") {
  const r = this.ridingAt(rider, at);
  if (!r) return this.issue("error", `${rider} cannot fall off: not riding anything then`);
  const vehicle = r.vehicle;
  if (!this.vehicleOf.has(vehicle)) {
    // Carried on someone's back: slips off it and lands behind the carrier.
    const dir = this.facing(vehicle, at) ? 1 : -1;
    this.dropOff(rider, at, 0.3);
    this.knockDown(rider, at, side, dir, 0.45, -(this.member(vehicle)?.rig.extent.back ?? 60) * this.scaleOf(vehicle) - 0.25 * (this.member(rider)?.rig.height ?? 200) * this.scaleOf(rider));
    return;
  }
  if (this.walks.some((w) => w.actor === vehicle && w.t0 < at && w.t1 > at + 0.05))
    this.issue("warning", `${rider} falls while "${vehicle}" is still moving: end the ride ("until") at the fall`);
  r.t1 = at + 0.2;
  const dir = this.facing(vehicle, at) ? 1 : -1;
  const s = this.vehicleOf.get(vehicle)!.scale;
  // The front wheel digs in, then the vehicle drops on its side: its own "lying" drawing (pose
  // "lying" of its `view` control), else flattened as a fallback.
  this.set(vehicle, "rotation", dir * 10, at, 0.22, "easeIn");
  if (this.lyingPose(vehicle)) {
    this.set(vehicle, "rotation", 0, at + 0.22, 0.12, "easeOut");
    this.push({ at: this.t(at + 0.22), actor: vehicle, action: "pose", control: "view", value: "lying", duration: 0 });
  } else {
    this.set(vehicle, "scale", [s, r3(s * 0.6)], at + 0.22, 0.3, "easeIn");
    this.set(vehicle, "rotation", dir * 3, at + 0.22, 0.3, "easeIn");
  }
  this.fallen.add(vehicle);
  this.letGo(rider, vehicle, at + 0.2, 0.45);
  // Thrown clear of the vehicle: over the front, or off the back.
  this.knockDown(rider, at + 0.2, side, dir, 0.45, (side === "front" ? 0.35 : -0.3) * (this.member(rider)?.rig.height ?? 200) * this.scaleOf(rider));
}

/**
 * Down on the ground after a fall, rotated about the feet: on the back (default, "back") or face
 * down ("front"), lifted by the body's depth on that side so nothing sinks into the ground.
 */
export function knockDown(this: BlockScene, actor: string, at: number, side: "front" | "back", dir: number, dur: number, shift?: number) {
  const rig = this.member(actor)?.rig;
  const s = this.scaleOf(actor);
  const height = (rig?.height ?? 200) * s;
  const front = side === "front";
  const g = this.lying(actor, dir, side);
  const y = this.groundY(actor, at);
  this.slide(actor, this.xAt(actor, at) + dir * (shift ?? (front ? 0.12 : -0.06) * height), at, dur);
  this.set(actor, "rotation", g.rotation, at, dur, "easeIn");
  this.set(actor, "y", Math.round(y - g.offset[1]), at, dur, "easeIn");
  this.bendNeck(actor, g.neck, at, dur);
  // (The kit's knock-down clips are made for falling on the back.)
  const clip = front ? undefined : this.knockedLimbs(actor, at, dur);
  this.rests.push({ actor, kind: "fallen", on: null, t0: at, t1: Infinity, y, ...(clip ? { clip } : {}) });
  this.shadow(actor, at, { hide: true }, dur);
  if (this.anticipation > 0) this.squash(actor, at + dur, { ...g, dir, y });
  this.sfx("fall", at + dur);
  if (this.hasControl(actor, "emotion")) this.push({ at: this.t(at - 0.2), actor, action: "pose", control: "emotion", value: "scared", duration: 0.2 });
  this.push({ at: this.t(at + dur + 0.05), action: "fx", type: "stars", actor });
}
