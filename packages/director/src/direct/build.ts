/**
 * Building the scene document of a block.
 */
import type { SceneDoc } from "@anime-studio/core";
import type { Beat } from "../types";
import { arcIk } from "./arcs";
import type { BlockScene } from "./scene";
import { r3, STAGED } from "./shared";

export function build(this: BlockScene): SceneDoc {
  this.placeCast();
  this.placeVehicles();
  this.placeFurniture();
  // Fixtures (traffic lights…).
  for (const f of this.setDef.fixtures ?? []) {
    const m = this.mark(f.mark);
    this.addActor(f.id, m.x, { character: f.character, y: f.y ?? m.y ?? this.setDef.ground.far ?? this.setDef.ground.near, scale: f.scale ?? 1, z: f.z ?? 0, flip: f.flip, parallax: f.parallax , holds: 0 });
    if (f.value) this.set(f.id, f.channel ?? "parts.light.variant", f.value, this.t0);
    // Moving scenery (clock hands, a weather vane, a windmill): its clip loops from the start.
    const loop = f.clip ?? (this.kit.characters[f.character]?.clips?.loop ? "loop" : undefined);
    if (loop) {
      if (this.kit.characters[f.character]?.clips?.[loop]) this.push({ at: 0, actor: f.id, action: "play", clip: loop, loop: true, fadeIn: 0 });
      else this.issue("error", `fixture "${f.id}": its rig has no clip "${loop}"`);
    }
  }
  this.placeInside();
  // The light mood the block starts in: mood layers, lights and fixtures shown accordingly.
  this.mood = "";
  this.applyMood(this.block.mood ?? this.setDef.mood ?? "day", this.t0, 0);
  // Props.
  for (const g of this.block.graphics ?? []) this.graphic(g);
  if (this.block.album) this.album(this.block.album);
  for (const p of this.block.props ?? []) {
    const holder = p.heldBy;
    const x = holder ? this.xAt(holder, this.t0) : this.placeX(p.at ?? "center", this.t0);
    const def = this.kit.props[p.kind];
    const markY = typeof p.at === "string" ? this.setDef.marks[p.at]?.y : undefined;
    this.addProp(p.id, p.kind, p.color, x, (markY ?? this.setDef.ground.near) - (def?.radius ?? 20), holder ? 4 : 3);
    if (p.cord) this.tie(p.id, p.cord);
    if (holder) this.grab(holder, p.id, this.t0);
  }
  this.camera(this.block.camera ?? { type: "wide" }, this.t0);
  const noTurn = new Set<number>();
  // Walks of several characters to the same place at the same moment act as one group walk.
  const beats: Beat[] = [];
  for (const b of [...(this.block.beats ?? []), ...this.comingOut]) {
    if (b.do !== "walk" && b.do !== "run") {
      beats.push(b);
      continue;
    }
    const key = (x: Beat) => JSON.stringify([x.do, x.line, x.word ?? null, !!x.end, x.offset ?? 0, x.to, x.until ?? null]);
    const same = beats.find((x) => (x.do === "walk" || x.do === "run") && key(x) === key(b));
    const list = (w: unknown) => (Array.isArray(w) ? w : [w]) as string[];
    if (same) same.who = [...list(same.who), ...list(b.who)];
    else beats.push({ ...b });
  }
  // In time order; a beat on a line that does not exist is reported and skipped (never a throw).
  const timed = beats.flatMap((b) => {
    const t = this.safeAt(b, `line ${b.line} "${b.do}"`);
    return t === undefined ? [] : [{ b, t }];
  });
  // (A vehicle that stands there from the block's first frame — `from` — is placed before
  // everything else: the beats before it pulls away reach it.)
  const standing = (b: Beat) => (b.do === "vehicle" && b.from !== undefined && b.stop === undefined ? 0 : 1);
  for (const { b } of timed.sort((p, q) => standing(p.b) - standing(q.b) || p.t - q.t)) {
    try {
      this.beat(b);
    } catch (e) {
      this.issue("error", `line ${b.line} "${b.do}": ${(e as Error).message}`);
    }
    if (b.do === "look" || b.do === "face") noTurn.add(b.line);
  }
  // What was left open by the beats: hand-in-hand clips end when the hands let go; a prop goes
  // back into the hand that holds it when its use ends.
  this.settleHolds();
  this.settleDoors();
  this.settleHeldClips();
  for (const g of this.regrabs) this.regrab(g);
  this.settleCarries();
  this.ridePoses();
  this.snores();
  this.dialogue(noTurn);
  // Music beds written into the scene (`Music.embed`): from where the bed is when the block starts.
  for (const m of this.beds) {
    const a = Math.max(m.start, this.t0), z = Math.min(m.end, this.t1);
    if (z - a < 0.05) continue;
    const first = a - m.start < 0.01, last = m.end <= this.t1 + 0.01;
    this.push({ at: this.t(a), action: "sound", audio: m.src, volume: m.volume, from: r3(a - m.start), loop: true, duration: r3(z - a), duck: r3(Math.min(1, m.duck / Math.max(1e-6, m.volume))), ...(first && m.fade > 0 ? { fadeIn: m.fade } : {}), ...(last && m.fade > 0 ? { fadeOut: Math.min(m.fade, r3(z - a)) } : {}) });
  }
  if (this.cameraStyle === "conversation") this.conversationCamera();
  this.checkOverlaps();
  // Anticipation and settle, once every move is known (they keep out of the way of the others).
  this.leanWalks();
  this.settleLimbs();
  // Life in the eyes and head, and arcs on IK moves, once every turn, line and move is known.
  this.blinks();
  this.saccades();
  this.accents();
  if (this.arcs > 0) this.script.splice(0, this.script.length, ...arcIk(this.script, this.arcs, (actor, chain) => this.chainJoints(actor, chain)));
  for (const st of this.propStates.values()) {
    for (const [ch, keys] of [["x", st.x], ["y", st.y], ["scale", st.scale], ["rotation", st.rotation]] as const)
      if (keys.length) this.tracks[`props.${st.id}.${ch}`] = [...keys].sort((a, b) => a[0] - b[0]);
  }
  this.propLayers();
  const layers = typeof this.setDef.layers === "function" ? this.setDef.layers() : this.setDef.layers;
  const usedChars = new Set(this.actors.map((a) => a.character as string));
  // Who is drawn on their own timing (a clock's hand on ones under characters on twos).
  const twosOf = new Map<string, boolean | number>();
  for (const c of this.block.cast) if (c.twos !== undefined) twosOf.set(c.id, c.twos);
  for (const v of this.block.vehicles ?? []) if (v.twos !== undefined) twosOf.set(v.id, v.twos);
  for (const f of this.setDef.fixtures ?? []) if (f.twos !== undefined) twosOf.set(f.id, f.twos);
  for (const a of this.actors) if (twosOf.has(a.id as string)) a.twos = twosOf.get(a.id as string);
  const doc = {
    format: "toon-scene",
    version: 1,
    width: this.kit.width ?? 1920,
    height: this.kit.height ?? 1080,
    fps: this.kit.fps ?? 30,
    duration: r3(this.t1 - this.t0),
    // Where the scene is on the episode's clock: the cast's blinks, breathing and sway go on across
    // the cuts between blocks instead of starting again in every scene.
    ...(this.t0 > 0 ? { clock: r3(this.t0) } : {}),
    background: this.setDef.background ?? "#bfe6ff",
    characters: Object.fromEntries([...usedChars].map((c) => [c, c])),
    camera: this.cam,
    // (Behind everyone unless the set says where among the actors a layer is drawn.)
    layers: layers.map((l) => ({ id: l.id, art: l.art, parallax: l.parallax ?? 1, z: l.z ?? -10 })),
    actors: this.actors,
    props: this.props,
    tracks: this.tracks,
    ...(this.setDef.lighting ? { lighting: this.sceneLighting() } : {}),
    ...this.sceneAnimation(),
    script: [...this.script].sort((a, b) => a.at - b.at),
    ...(this.block.checks ? { checks: this.block.checks } : {}),
  } as unknown as SceneDoc;
  // Every sound the script plays is declared in the scene's audio (its src is its id: a file or
  // a logical id the pipeline resolves).
  const sounds = [...new Set(this.script.filter((a) => (a.action === "sound" || a.action === "say") && a.audio).map((a) => a.audio as string))];
  if (sounds.length) (doc as { audio?: Record<string, string> }).audio = Object.fromEntries(sounds.map((s) => [s, s]));
  if (this.pendingGestures.length) {
    this.resolveGestures(doc);
    (doc as { script: unknown[] }).script = [...this.script].sort((a, b) => a.at - b.at);
  }
  this.settleFalls(doc);
  // What the checks must know of the staging: who is close on purpose and who sits, in scene time.
  const scene = (a: number) => a - this.t0;
  // (Brought close, they stay where the beat left them until one of them walks off.)
  const leave = (p: { a: string; b: string; t1: number }) => Math.min(...this.walks.filter((w) => (w.actor === p.a || w.actor === p.b) && w.t0 >= p.t1 - 1 && Math.abs(w.x1 - w.x0) > 1).map((w) => w.t0 + 0.4));
  STAGED.set(doc, {
    pairs: [...this.closeOK, ...this.handPairs.map((p) => ({ a: p.a, b: p.b, t0: p.t0 - 0.8, t1: p.t1 + 1.2 }))].map((p) => ({ ...p, t0: scene(p.t0), t1: scene(Math.max(p.t1, leave(p))) })),
    seated: this.rests.filter((r) => r.kind === "sit").map((r) => ({ actor: r.actor, t0: scene(r.t0), t1: scene(r.t1) })),
    doors: this.throughDoor.map((d) => ({ actor: d.actor, t: scene(d.t) })),
  });
  return doc;
}
