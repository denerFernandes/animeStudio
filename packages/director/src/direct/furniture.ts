/**
 * Furniture and the ground: placing furniture, anchor points, lying geometry and resting places.
 */
import { compileRig, lyingPose } from "@anime-studio/core";
import type { BlockScene } from "./scene";
import { r3, type Action } from "./shared";
import { closest } from "./vocabulary";

/** Furniture standing in the block. */
export function placeFurniture(this: BlockScene) {
  // The set's own furniture (always there) and the block's.
  for (const f of [...(this.setDef.furniture ?? []), ...(this.block.furniture ?? [])]) {
    const def = this.kit.furniture?.[f.kind];
    if (!def) {
      this.issue("error", `furniture "${f.id}": unknown kind "${f.kind}"${closest(f.kind, Object.keys(this.kit.furniture ?? {}))}`);
      continue;
    }
    // Standing on its mark's floor line (e.g. a sofa against the back wall), else the near ground.
    const y = this.markOf(f.at)?.y ?? this.setDef.ground.near;
    this.addActor(f.id, this.placeX(f.at ?? "center", this.t0), { character: def.character, scale: def.scale, y, z: 1.9, flip: f.facing === "left", palette: f.color ? { paint: f.color } : undefined , holds: 0 });
    // A blanket (`meta.cover`: its own rig, drawn over whoever lies there), hidden until then.
    const cover = (this.kit.characters[def.character]?.meta as { cover?: { character: string } } | undefined)?.cover;
    let coverId: string | undefined;
    if (cover) {
      if (!this.kit.characters[cover.character]) this.issue("error", `furniture "${f.id}": its cover rig "${cover.character}" is not in the kit`);
      else {
        coverId = `${f.id}Cover`;
        this.addActor(coverId, this.placeX(f.at ?? "center", this.t0), { character: cover.character, scale: def.scale, y, z: 2.01, flip: f.facing === "left", palette: f.color ? { paint: f.color } : undefined , holds: 0 });
        this.set(coverId, "opacity", 0, this.t0);
      }
    }
    this.furnitureOf.set(f.id, { kind: f.kind, scale: def.scale, y, ...(coverId ? { cover: coverId } : {}) });
    if (f.wear) this.wear(f.id, f.wear, this.t0);
  }
}

export function groundY(this: BlockScene, actor: string, abs: number) {
  const far = this.crossed.has(actor) && abs >= this.crossed.get(actor)!;
  return far ? (this.setDef.ground.far ?? this.setDef.ground.near) : this.setDef.ground.near;
}

/** Scene point of a furniture anchor in its setup pose (furniture stands still). */
export function furniturePoint(this: BlockScene, id: string, anchor: string): [number, number] | undefined {
  const at = ((this.kit.characters[this.characterOf(id)]?.anchors ?? {}) as Record<string, { at: [number, number] }>)[anchor]?.at;
  if (!at) return undefined;
  const s = this.furnitureOf.get(id)!.scale;
  const dir = this.facing(id, this.t0) ? 1 : -1;
  return [this.xAt(id, this.t0) + at[0] * s * dir, this.furnitureOf.get(id)!.y + at[1] * s];
}

export function hasBone(this: BlockScene, actor: string, id: string) {
  return !!(this.kit.characters[this.characterOf(actor)] as { skeleton?: { id: string }[] } | undefined)?.skeleton?.some((b) => b.id === id);
}

export function hasChain(this: BlockScene, actor: string, chain: string) {
  return ((this.kit.characters[this.characterOf(actor)]?.ik ?? []) as { id: string }[]).some((k) => k.id === chain);
}

/** Both feet planted on the floor at x (scene), the near foot a little ahead. */
export function feetDown(this: BlockScene, actor: string, x: number, dir: number, y: number, at: number, dur: number) {
  const s = this.scaleOf(actor);
  if (this.hasChain(actor, "footF")) this.push({ at: this.t(at), actor, action: "reach", chain: "footF", target: [Math.round(x + dir * 4 * s), Math.round(y)], duration: dur });
  if (this.hasChain(actor, "footB")) this.push({ at: this.t(at), actor, action: "reach", chain: "footB", target: [Math.round(x - dir * 8 * s), Math.round(y)], duration: dur });
}

/**
 * Half thickness of the torso on one side (setup px): what rests on the bed or the ground when
 * lying. `RigInfo.depth`, else a guess capped so tails, backpacks or snouts never lift the body.
 */
export function depthOf(this: BlockScene, actor: string, side: "back" | "front") {
  const rig = this.member(actor)?.rig;
  return rig?.depth?.[side] ?? Math.min(rig?.extent[side] ?? 34, 34) * 0.7;
}

/**
 * Lying flat: the spine (hip joint → head) horizontal, whatever the posture (a hunched old turtle's
 * head sits far in front of its hips), face up (head towards the back) or face down. Returns the
 * rotation, the setup point that rests on the surface (back or belly at the hips, `depth` out from
 * the spine), the outward normal of the back, and where that point lands relative to the feet
 * (scene px, after rotation and scale).
 */
export function lying(this: BlockScene, actor: string, dir: number, side: "back" | "front") {
  const s = this.scaleOf(actor);
  const character = this.characterOf(actor);
  const doc = this.kit.characters[character] as unknown as { skeleton: { id: string; from?: [number, number] }[]; anchors?: Record<string, { at: [number, number] }> };
  let rig = this.rigs.get(character);
  if (!rig) this.rigs.set(character, (rig = compileRig(doc as never)));
  // The shared geometry (core `lyingPose`), with the director's own measures of the body: the
  // hip joint and the torso's depth from `RigInfo`, the head anchor, the neck bone drawn with a
  // `from`; the spine lies flat (no lift for a big head).
  const neckBone = doc.skeleton.find((b) => b.id === "neck" && b.from) ?? doc.skeleton.find((b) => b.id === "head" && b.from);
  const g = lyingPose(rig, {
    dir: dir < 0 ? -1 : 1,
    side,
    scale: s,
    hip: this.hipOf(actor),
    head: doc.anchors?.head?.at ?? [0, -(this.member(actor)?.rig.height ?? 200) * 0.85],
    depth: this.depthOf(actor, side),
    neck: neckBone?.id ?? null,
    skull: false,
  });
  return { rotation: g.rotation, contact: g.contact, normal: g.normal, offset: g.offset, head: g.head, neck: g.neck };
}

/**
 * The limbs of a body knocked down on its back: the rig's `knocked` clip over the flight (played
 * once, at the speed that ends it as the hips touch down, its last pose held), then its lying clip
 * `down` from the landing until it gets up (`getUp` ends it; kept on the fall's rest).
 */
export function knockedLimbs(this: BlockScene, actor: string, at: number, dur: number) {
  const clips = (this.kit.characters[this.characterOf(actor)]?.clips ?? {}) as Record<string, { duration: number; loop?: boolean }>;
  if (clips.knocked) {
    this.push({ at: this.t(at), actor, action: "play", clip: "knocked", duration: r3(dur + 0.1), loop: false, speed: r3(clips.knocked.duration / dur), fadeIn: 0.02, fadeOut: 0.1 });
    this.busy.push({ actor, t0: at, t1: at + dur });
  }
  if (!clips.down) return undefined;
  const down: Action = { at: this.t(at + dur), actor, action: "play", clip: "down", duration: r3(Math.max(0.5, this.t1 - (at + dur) + 0.5)), loop: !!clips.down.loop, fadeIn: 0.1, fadeOut: 0.3 };
  this.push(down);
  return down;
}

/** Bends (or straightens) the neck for lying. */
export function bendNeck(this: BlockScene, actor: string, neck: { bone: string; rotation: number; spread?: number } | undefined, abs: number, dur: number) {
  if (neck) this.set(actor, `bones.${neck.bone}.rotation`, neck.rotation, abs, dur, "sineInOut");
  if (neck?.spread !== undefined) this.set(actor, `bones.${neck.bone}.spread`, neck.spread, abs, dur, "sineInOut");
}

export function hipOf(this: BlockScene, actor: string): [number, number] {
  const rig = this.member(actor)?.rig;
  return rig?.hip ?? [0, -Math.round((rig?.height ?? 200) * 0.4)];
}

/**
 * Where to sit / lie: a furniture actor, a set mark with a `seat` height, or the ground
 * (`"ground"` or nothing). Reports what is wrong and returns undefined.
 */
export function restPlace(this: BlockScene, actor: string, on: string | null, kind: "sit" | "lie"): { furniture: string } | { x?: number; h: number } | undefined {
  if (!on || on === "ground") return { h: 0 };
  if (this.furnitureOf.has(on)) return { furniture: on };
  const m = this.setDef.marks[on];
  if (m) {
    if (m.seat === undefined) return void this.issue("error", `${actor} cannot ${kind} on mark "${on}": it has no "seat" height (set "${this.block.set}")`);
    if (kind === "lie" && !m.lie) return void this.issue("error", `${actor} cannot lie on mark "${on}": it is a seat, not a place to lie ("lie": true)`);
    return { x: m.x, h: m.seat };
  }
  const seats = Object.entries(this.setDef.marks).filter(([, mk]) => mk.seat !== undefined).map(([id]) => id);
  return void this.issue("error", `${actor} cannot ${kind} on "${on}": not furniture of the block nor a seat of set "${this.block.set}"${closest(on, [...this.furnitureOf.keys(), ...seats])}`);
}
