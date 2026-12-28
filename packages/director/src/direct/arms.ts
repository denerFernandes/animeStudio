/**
 * 2.5D arms: reaching for points in 3D, resting, cutting reaches, taking, holding and putting back props.
 */
import { type Rig3dValues, rig3dPose, reach3d, rig3dPoint, type SceneDoc, anchorPosition, compileScene } from "@anime-studio/core";
import { blendValues } from "./check";
import type { BlockScene } from "./scene";

/**
 * A 2.5D rig's near arm (F) reached in 3D to a body-space point, arriving at `at` after `dur`
 * (the elbow down and out). Returns false for other rigs.
 */
export function arm3d(this: BlockScene, actor: string, target: [number, number, number], at: number, dur: number, side: "F" | "B" = "F", final?: Rig3dValues): boolean {
  const doc = this.kit.characters[this.characterOf(actor)] as unknown as Parameters<typeof rig3dPose>[0];
  if (!doc?.rig3d?.bones?.[`arm${side}1`] || !doc.rig3d.bones[`arm${side}2`]) return false;
  // One motion of an arm at a time: this one takes over while it lasts.
  this.cutArm(actor, side, at - dur, at);
  this.armBusy.push({ actor, side, t0: at - dur, t1: at });
  const pose = this.pose3d.get(actor) ?? {};
  const pole: [number, number, number] = [side === "F" ? -0.5 : 0.5, 1, -0.25];
  // Each pose solved near the one before (no jump to an equivalent way of turning the shoulder).
  let guess = this.armNow(actor, side, at - dur);
  const solve = (p: [number, number, number]) => (guess = reach3d(doc, `arm${side}1`, `arm${side}2`, p, pose, pole, guess));
  const apply = (v: Rig3dValues, t: number, d: number, ease: string) => {
    this.inArc = true;
    for (const [b, val] of Object.entries(v)) for (const [k, x] of Object.entries(val)) this.set(actor, `bones.${b}.${k}`, x!, t, d, ease);
    this.inArc = false;
  };
  // The hand travels from where it is along an arc in front of the body (the arm swings round the
  // front, never through the chest): in-betweens solved again, not angles blended.
  const from = rig3dPose(doc, { ...pose, ...guess })[`arm${side}2`]?.to;
  const dist = from ? Math.hypot(target[0] - from[0], target[1] - from[1], target[2] - from[2]) : 0;
  if (from && dur > 0 && dist > 10) {
    const n = 3;
    const start = guess;
    for (let i = 1; i <= n; i++) {
      const u = i / (n + 1), bulge = Math.sin(u * Math.PI) * dist * 0.25;
      const p: [number, number, number] = [from[0] + (target[0] - from[0]) * u, from[1] + (target[1] - from[1]) * u, from[2] + (target[2] - from[2]) * u + bulge];
      // (Towards a known pose — back to rest, into a clip's first pose — the angles turn the short
      // way to it, continuously; towards a free target the hand's arc is solved.)
      apply(final ? blendValues(start, final, u) : solve(p), at - dur + (dur * (i - 1)) / (n + 1), dur / (n + 1), i === 1 ? "easeIn" : "linear");
    }
    apply(final ?? solve(target), at - dur / (n + 1), dur / (n + 1), "easeOut");
  } else apply(final ?? solve(target), at - dur, dur, "easeInOut");
  return true;
}

/**
 * Drops an arm's moves planned while a new one lasts (it takes over; one under way when it starts
 * turns into it smoothly).
 */
export function cutArm(this: BlockScene, actor: string, side: "F" | "B", from: number, until = Infinity) {
  // The same window for the script and the angle history: every move starting in [from, until).
  const t = this.t(from), u = until === Infinity ? Infinity : this.t(until);
  const re = new RegExp(`^bones\\.arm${side}[12]\\.(rotation|turn|spread)$`);
  for (let i = this.script.length - 1; i >= 0; i--) {
    const a = this.script[i] as { action: string; actor?: string; channel?: string; at: number; duration?: number };
    if (a.action !== "set" || a.actor !== actor || !a.channel || !re.test(a.channel)) continue;
    // (A move under way when this one starts is taken over smoothly by the scene.)
    if (a.at >= t - 1e-6 && a.at < u - 1e-6) this.script.splice(i, 1);
  }
  for (const [k, hist] of this.angles) if (k.startsWith(`${actor}|bones.arm${side}`)) this.angles.set(k, hist.filter((h) => !(h[2] >= from - 1e-6 && h[2] < until - 1e-6)));
}

/** A 2.5D rig's arm channels as last set by a moment (else at rest). */
export function armNow(this: BlockScene, actor: string, side: "F" | "B", t: number): Rig3dValues {
  const out: Rig3dValues = {};
  for (const b of [`arm${side}1`, `arm${side}2`]) {
    const rest = this.restArms.get(actor)?.[b] ?? {};
    const v: Record<string, number> = {};
    for (const k of ["rotation", "turn", "spread"] as const) {
      const hist = (this.angles.get(`${actor}|bones.${b}.${k}`) ?? []).filter((h) => h[0] <= t + 1e-6).sort((a, c) => a[0] - c[0]);
      v[k] = hist.length ? hist[hist.length - 1][1] : (rest[k] ?? 0);
    }
    out[b] = v;
  }
  return out;
}

/** The near arm back to where it rests (on the knees, on the floor behind… or hanging). */
export function armRest(this: BlockScene, actor: string, at: number, dur: number, side: "F" | "B" = "F") {
  const zero = { rotation: 0, spread: 0, turn: 0 };
  const rest = this.restArms.get(actor) ?? {};
  const final: Rig3dValues = Object.fromEntries([`arm${side}1`, `arm${side}2`].map((b) => [b, { ...zero, ...(rest[b] ?? {}) }]));
  // Back along the same kind of arc as it came (where the hand rests: the tip of the arm at rest).
  const doc = this.kit.characters[this.characterOf(actor)] as unknown as Parameters<typeof rig3dPose>[0];
  const hand = doc?.rig3d ? rig3dPose(doc, { ...(this.pose3d.get(actor) ?? {}), ...final })[`arm${side}2`]?.to : undefined;
  if (hand && this.arm3d(actor, hand, at + dur, dur, side, final)) return;
  for (const [b, v] of Object.entries(final)) for (const [k, x] of Object.entries(v)) this.set(actor, `bones.${b}.${k}`, x!, at, dur, "easeInOut");
}

/** A 3D point of the rig (`rig3d.points`) in the actor's current pose. */
export function point3d(this: BlockScene, actor: string, name: string) {
  const doc = this.kit.characters[this.characterOf(actor)] as unknown as Parameters<typeof rig3dPose>[0];
  return doc?.rig3d ? rig3dPoint(doc, this.pose3d.get(actor) ?? {}, name) : undefined;
}

/**
 * How a prop is held in the hand: by its `grip` (else a third of the way from the point that sat on
 * the body to the other one), standing up — the free end (the other point of its fit) upward.
 */
export function handHold(this: BlockScene, prop: string): { grip?: [number, number]; up?: [number, number] } {
  const points = this.kit.props[this.propKinds.get(prop) ?? ""]?.points ?? {};
  const fit = this.lastHang.get(prop);
  const keys = fit ? Object.keys(fit) : [];
  const on = keys[0] ? points[keys[0]] : undefined;
  // (Never held up by an arbitrary contact point — a glass's lip is beside its grip, not above it:
  // with no fit and no `top`, the prop stands as it is drawn.)
  const free = keys[1] ? points[keys[1]] : (points.top ?? (points.grip ? ([points.grip[0], points.grip[1] - 50] as [number, number]) : Object.entries(points).find(([k]) => k !== keys[0])?.[1]));
  const grip = points.grip ?? (on && free ? ([on[0] + (free[0] - on[0]) * 0.3, on[1] + (free[1] - on[1]) * 0.3] as [number, number]) : on);
  return { grip, up: free ?? on };
}

/** Held in the hand by its grip, standing up between the fingers. */
export function inHand(this: BlockScene, actor: string, prop: string, at: number, side: "F" | "B" = "F") {
  // A hung prop is held up hanging from the near hand (a lantern raised in front of the chest).
  if (this.hangOf(prop)) {
    this.switchHand(actor, prop, "F", at);
    if (this.hasPart(actor, "handF")) this.set(actor, "parts.handF.variant", "grip", at - 0.15);
    return;
  }
  const { grip, up } = this.handHold(prop);
  const anchor = side === "F" ? "hand" : "handB";
  this.setHand(prop, side, at);
  const held = grip && up ? this.upFit(actor, prop, side, grip, up) : undefined;
  this.push({ at: this.t(at), action: "release", actor, prop });
  this.push({ at: this.t(at), action: "grab", actor, prop, anchor, ...(held ? { fit: held.fit } : grip ? { fit: [{ point: grip, anchor: this.gripAnchor(actor, side) }] } : {}) });
  if (this.hasPart(actor, `hand${side}`)) this.set(actor, `parts.hand${side}.variant`, "grip", at - 0.15);
  return held?.long ?? false;
}

/** A prop held up goes back to the way it is carried at rest (`restFit`) as the arm comes down. */
export function atRest(this: BlockScene, actor: string, prop: string, at: number, side: "F" | "B") {
  const fit = this.restFit(actor, prop, side);
  if (!fit || this.hangOf(prop)) return;
  this.push({ at: this.t(at), action: "release", actor, prop });
  this.push({ at: this.t(at), action: "grab", actor, prop, anchor: side === "F" ? "hand" : "handB", fit });
}

/**
 * Takes a prop hung on the body (a cigarette from the lips): the near hand goes to it, takes it by
 * its grip and brings it in front of the chest, standing between the fingers.
 */
export function take(this: BlockScene, actor: string, prop: string, at: number) {
  const h = this.hung.get(prop);
  if (!h || h.actor !== actor) return this.issue("error", `${actor} cannot take "${prop}": it is not on ${actor}'s body (put it there with use … hands: false)`);
  const anchor = Object.values(h.fit).find((a): a is string => typeof a === "string")!;
  const where = this.point3d(actor, anchor);
  if (where) this.arm3d(actor, [where[0], where[1], where[2] + 4], at, 0.35);
  this.hung.delete(prop);
  this.inHand(actor, prop, at);
  const chest = this.point3d(actor, "chest");
  if (chest) this.arm3d(actor, chest, at + 0.45, 0.45);
}

/** Holds a prop up in front of the chest (taking it from the body first if it hangs there) until `until`. */
export function holdProp(this: BlockScene, actor: string, prop: string, at: number, until?: number) {
  // A tray is offered (the arm that carries it stretches out), a glass or a flower carried in front
  // comes up in front of the chest; back at `until`.
  const carried = this.pulls.find((p) => p.prop === prop && p.actor === actor && p.t0 <= at + 1e-6 && p.t1 > at);
  if (carried && !this.kit.props[this.propKinds.get(prop) ?? ""]?.pull) {
    const move = (o: [number, number], t: number) => this.armHeld(actor, carried.side, o, t, 0.4);
    const out = this.trayFit(actor, prop, carried.side, true).offset, back = this.trayFit(actor, prop, carried.side).offset;
    move(out, at);
    carried.offsets.push([at + 0.4, out]);
    if (until !== undefined) {
      move(back, until);
      carried.offsets.push([until + 0.4, back]);
    }
    return;
  }
  let side: "F" | "B" = "F";
  if (this.hung.get(prop)?.actor === actor) this.take(actor, prop, at);
  else {
    if (!this.propStates.get(prop)?.heldBy.some((x) => x.actor === actor && x.t1 === Infinity)) return this.issue("error", `${actor} cannot hold "${prop}": not holding it (pick it up first, or heldBy)`);
    // In the near hand — or, when that one carries something on a held arm (a tray, a pulled
    // suitcase), in the far one.
    const taken = this.pulls.some((p) => p.actor === actor && p.side === "F" && p.t0 <= at + 1e-6 && p.t1 > at);
    side = taken ? "B" : "F";
    if (taken && this.pulls.some((p) => p.actor === actor && p.side === "B" && p.t0 <= at + 1e-6 && p.t1 > at)) return this.issue("error", `${actor} cannot hold "${prop}" up: both hands are carrying something`);
    const long = this.inHand(actor, prop, at, side);
    const chest = this.point3d(actor, "chest");
    // (A long prop: the fist lower and further out, so it leans clear of the face.)
    const arm = this.member(actor)?.rig.armLength[side] ?? 100;
    const hand: [number, number, number] | undefined = chest && (long ? [chest[0], chest[1] + arm * 0.22, chest[2] + arm * 0.3] : side === "F" ? chest : [chest[0] + 6, chest[1] - 4, chest[2]]);
    if (hand) this.arm3d(actor, hand, at + 0.4, 0.4, side);
  }
  if (until !== undefined) {
    this.armRest(actor, until, 0.45, side);
    if (!this.hung.has(prop)) this.atRest(actor, prop, until + 0.3, side);
  }
}

/** Puts a held prop back where it hung on the body (the lips) and the arm back to rest. */
export function putBack(this: BlockScene, actor: string, prop: string, at: number) {
  const fit = this.lastHang.get(prop);
  if (!fit) return this.issue("error", `${actor} cannot put "${prop}" back: it never hung on the body (use … hands: false)`);
  const anchor = Object.values(fit).find((a): a is string => typeof a === "string")!;
  const where = this.point3d(actor, anchor);
  if (where) this.arm3d(actor, [where[0], where[1], where[2] + 4], at, 0.4);
  this.use(actor, prop, fit, at, undefined, false);
  this.armRest(actor, at + 0.05, 0.45);
  if (this.hasPart(actor, "handF")) this.set(actor, "parts.handF.variant", null, at + 0.1);
}

/** The phone / smoke / drink gestures with a held prop that has contact points: `use` it. */
export function useForGesture(this: BlockScene, actor: string, clip: string, at: number, until?: number) {
  // Drinking: the lip at the mouth, the bottom up and forward (it turns as the head tips back).
  const fits: Record<string, [Record<string, string | number>, number]> = {
    // The phone along the jaw: the earpiece on the ear, the mouthpiece down and forward.
    phone: [{ ear: "ear", mouth: 62 }, 3],
    smoke: [{ tip: "mouth" }, 1.3],
    drink: [{ lip: "mouth", bottom: -38 }, 1.8],
  };
  const f = fits[clip];
  const prop = f && this.heldProp(actor, at);
  if (!f || !prop) return false;
  const points = this.kit.props[this.propKinds.get(prop) ?? ""]?.points ?? {};
  const anchors = (this.kit.characters[this.characterOf(actor)]?.anchors ?? {}) as Record<string, unknown>;
  const fit = Object.fromEntries(Object.entries(f[0]).filter(([pt, an]) => points[pt] && (typeof an === "number" || anchors[an])));
  if (!Object.keys(fit).length) return false;
  // The arm comes up with the clip (the head tips back to drink), then the prop fits. A 2.5D rig's
  // arm comes up in 3D instead (`use`): the clip's 2D arm swing would go round the front.
  if (!this.is3d(actor)) this.play(actor, clip, at - 0.1, until ? until - at + 0.1 : undefined);
  this.use(actor, prop, fit, at + 0.25, until ?? at + f[1]);
  return true;
}

export function release(this: BlockScene, prop: string, abs: number) {
  const st = this.propStates.get(prop);
  if (!st) return;
  const h = st.heldBy.find((h) => h.t1 === Infinity);
  if (!h) return;
  h.t1 = abs;
  this.endCarry(prop, abs);
  // (In use until later — at the ear, at the mouth —: nothing to put back in the hand then.)
  for (const g of this.regrabs.filter((g) => g.prop === prop && g.t > abs)) {
    this.regrabs.splice(this.regrabs.indexOf(g), 1);
    for (const a of [g.action, this.script.find((a) => a.action === "release" && a.prop === prop && a.at === g.action.at)]) if (a) this.script.splice(this.script.indexOf(a), 1);
  }
  this.push({ at: this.t(abs), action: "release", actor: h.actor, prop });
}

/** Hand position of an actor (scene space) while playing a clip at clip time `ct`. */
export function handIn(this: BlockScene, actor: string, clip: string, ct: number): [number, number] {
  const doc = this.kit.characters[this.characterOf(actor)];
  const probe: SceneDoc = {
    format: "toon-scene", version: 1, width: 100, height: 100, fps: 30, duration: 4,
    characters: { c: "c" }, actors: [{ id: "a", character: "c", x: 0, y: 0, scale: 1 }],
    script: [
      { at: 0, actor: "a", action: "play", clip, loop: true, fadeIn: 0 },
      { at: 0, actor: "a", action: "set", channel: "behaviors.breathe.mix", value: 0 },
    ],
  } as unknown as SceneDoc;
  try {
    const p = anchorPosition(compileScene(probe, { characters: { c: doc } }), "a", "hand", ct);
    return [p[0], p[1]];
  } catch {
    const h = this.member(actor)?.rig.hand.F ?? [20, -70];
    return [h[0], h[1]];
  }
}
