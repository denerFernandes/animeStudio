/**
 * Checks of an animation, measured on its evaluated frames (`checkScene`, `toon check`).
 *
 * A validated scene can still be wrong on screen: a foot skating over the floor, a hand stopping
 * short of what it reaches for, someone looking at a thing behind their back, a speaker out of
 * the frame. `checkScene` evaluates the scene frame by frame — the posed skeletons, anchors, props
 * and camera, not pixels — and reports:
 *
 * 1. **Automatic checks** derived from the script (every `reach`, `lookAt` and `say`, every grounded
 *    foot and every hand): errors and warnings with the time span, the measured value, the limit
 *    and the path of the action responsible, written to be repaired from.
 * 2. **Expectations** (`checks.expect` in the scene, FORMAT §3.11): predicates written from the
 *    script before animating — `contact`, `facing`, `inFrame`, `holding`… — over a moment, a span or
 *    an action's span, and Allen's relations between actions' spans (`order`). Verifying motion
 *    with predicates over the evaluated frames and reporting which one failed, where and by how
 *    much follows MoVer (Ma et al., "MoVer: Motion Verification for Motion Graphics Animations",
 *    SIGGRAPH 2025), whose detailed failure reports let an LLM repair far more animations than a
 *    pass/fail answer.
 * 3. **Appeal lints** (hints): moves that start or stop dead, big gestures without anticipation,
 *    both hands moving as one (twinning), characters frozen for seconds, several actors starting
 *    big moves on the same frame. They are measured on the exact curves.
 */
import type { ActionDef, Expectation, SceneDoc } from "./format/schema";
import { cuesFromText } from "./lipsync";
import { type Mat, type Vec2, apply, multiply } from "./math";
import type { EvaluatedPose } from "./pose";
import type { CompiledActor, CompiledProp, CompiledScene } from "./scene/types";
import { actorPose, anchorPosition } from "./scene/actorPose";
import { cameraAt, viewMatrix } from "./scene/camera";
import { actorPlacement, actorPlacementState, placementMatrix } from "./scene/placement";
import { propPlacement } from "./scene/props";
import { bonesShown } from "./render";
import { limbChains, restHeight } from "./scene/footLock";
import { screenBox } from "./scene/targets";
import { sampleTrack } from "./keyframes";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type CheckSeverity = "error" | "warning" | "hint";

/** One finding of `checkScene`. Times are scene seconds; distances are scene px unless `unit` says otherwise. */
export interface CheckIssue {
  /** Stable code (`foot-slide`, `reach-miss`, `look-behind`, `speaker-off-frame`, `hand-on-face`, `expect`, lint codes…). */
  code: string;
  severity: CheckSeverity;
  message: string;
  actor?: string;
  prop?: string;
  /** Start and end of the span where it happens (s). */
  from: number;
  to: number;
  /** The same span in frames. */
  frames: [number, number];
  /** What was measured (worst value over the span), and the limit it broke. */
  measured?: number;
  limit?: number;
  unit?: "px" | "height" | "s" | "frames" | "fraction";
  /** Where in the document to repair it: `script[12]`, `checks.expect[3]`, `actors[2]`. */
  path?: string;
  /** How to fix it, in the document's own terms. */
  fix?: string;
}

/** The outcome of one expectation of `checks.expect`. */
export interface ExpectationResult {
  index: number;
  id?: string;
  that: Expectation["that"];
  pass: boolean;
  severity: "error" | "warning";
  path: string;
  /** What was verified and, on a failure, where and by how much. */
  message: string;
  /** The span verified (s). */
  from: number;
  to: number;
  /** Frames verified and frames on which the predicate held. */
  sampled: number;
  held: number;
  /** Failing frame ranges (at most 8). */
  failing?: [number, number][];
  /** The worst measured value (distance, speed…), when the predicate measures one. */
  measured?: number;
}

export interface CheckReport {
  /** No errors and no failed expectation of severity `error`. */
  ok: boolean;
  issues: CheckIssue[];
  expectations: ExpectationResult[];
  counts: { error: number; warning: number; hint: number; expectations: number; failed: number };
  /** The span checked and the sampling. */
  from: number;
  to: number;
  fps: number;
  /** Frames between samples. */
  every: number;
}

/** What to skip: a code everywhere, or a code for one actor and/or span. */
export type CheckIgnore = string | { code: string; actor?: string; from?: number; to?: number };

export interface CheckOptions {
  /** Span to check (s; default the whole scene). */
  from?: number;
  to?: number;
  /** Frames between samples (default 1: every frame). */
  every?: number;
  /** Appeal lints (hints; default true). */
  lints?: boolean;
  /** Check codes to skip (added to the scene's `checks.ignore`). */
  ignore?: CheckIgnore[];
  /** Expectations to verify besides the scene's own `checks.expect`. */
  expect?: Expectation[];
  /**
   * Clips in which a hand goes to the face on purpose (no `hand-on-face` warning while one
   * plays). Default: the kit's face gestures (think, facepalm, cry, drink, phone, smoke, scared,
   * laugh, texting, textingTwo, eat, shush, yawn, sneeze, blowKiss).
   */
  faceClips?: string[];
}

/** A script action's time span, as `checkScene` resolves it. */
export interface ActionSpan {
  index: number;
  id?: string;
  action: string;
  actor?: string;
  start: number;
  end: number;
}

const FACE_CLIPS = ["think", "facepalm", "cry", "drink", "phone", "smoke", "scared", "laugh", "texting", "textingTwo", "eat", "shush", "yawn", "sneeze", "blowKiss"];

// ---------------------------------------------------------------------------
// Action spans
// ---------------------------------------------------------------------------

type AnyAction = ActionDef & { actor?: string; duration?: number; id?: string; at: number };

/**
 * The time span of every script action: a walk lasts until it arrives, a `say` while the line is
 * spoken, a `play` while the clip plays, a `lookAt` until the actor's next `lookAt`, a `grab` until
 * the prop is released, a `reach` until the chain's next `reach`; other actions last their
 * `duration` (0 for an instant).
 */
export function actionSpans(scene: CompiledScene): ActionSpan[] {
  const script = (scene.doc.script ?? []) as AnyAction[];
  const end = scene.duration;
  const out: ActionSpan[] = [];
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  script.forEach((a, index) => {
    let stop = a.at + (a.duration ?? 0);
    const actor = scene.actors.find((x) => x.id === a.actor);
    const next = (pred: (b: AnyAction) => boolean) => {
      const n = script.find((b, j) => j !== index && b.at > a.at && pred(b));
      return n ? n.at : end;
    };
    switch (a.action) {
      case "walkTo":
      case "play": {
        const clip = a.action === "play" ? a.clip : (a.clip ?? "walk");
        const inst = actor?.clips.find((c) => near(c.start, a.at) && c.clip === clip);
        if (inst) stop = Number.isFinite(inst.end) ? inst.end : end;
        else if (a.action === "walkTo" && actor) {
          const x0 = sampleTrack(actor.placement.x ?? [], a.at);
          const d = typeof x0 === "number" ? Math.abs(a.x - x0) : 0;
          stop = a.at + (a.duration ?? d / (a.speed ?? 220));
        }
        break;
      }
      case "say": {
        const speech = scene.audio.find((e) => e.kind === "speech" && near(e.start, a.at) && (!a.audio || e.id === a.audio));
        const cues = a.cues ?? (a.text && !a.duration ? cuesFromText(a.text) : undefined);
        const len = speech?.length ?? a.duration ?? (cues?.length ? cues[cues.length - 1].end : 1.5);
        stop = a.at + len;
        break;
      }
      case "lookAt":
        stop = next((b) => b.action === "lookAt" && b.actor === a.actor && (b.control ?? null) === (a.control ?? null));
        break;
      case "grab":
        stop = next((b) => (b.action === "release" || b.action === "grab") && b.prop === a.prop);
        break;
      case "reach":
        stop = next((b) => b.action === "reach" && b.actor === a.actor && b.chain === a.chain);
        break;
      case "mount":
        stop = a.on === null ? a.at + (a.duration ?? 0.3) : next((b) => b.action === "mount" && b.actor === a.actor);
        break;
      case "fall":
        stop = a.at + (a.duration ?? (a.from || a.distance || a.height ? 0.85 : 0.45)) + 0.6;
        break;
      case "getUp":
        stop = a.at + (a.duration ?? 1.2);
        break;
      case "pose":
        stop = a.at + (a.duration ?? 0.3);
        break;
      case "camera":
        stop = a.at + (a.duration ?? 1);
        break;
      case "stretch":
        stop = a.at + (a.duration ?? 0.4);
        break;
      case "smear":
        stop = a.at + (a.duration ?? 0.3);
        break;
      case "shake":
        stop = a.at + (a.duration ?? 0.5);
        break;
      default:
        break;
    }
    out.push({ index, ...(a.id ? { id: a.id } : {}), action: a.action, ...(a.actor ? { actor: a.actor } : {}), start: a.at, end: Math.max(a.at, Math.min(end, stop)) });
  });
  return out;
}

/** Resolves an action reference — its `id`, or `#<index>` — to its span. */
function spanOf(spans: ActionSpan[], ref: string): ActionSpan | undefined {
  if (ref.startsWith("#")) return spans[Number(ref.slice(1))];
  return spans.find((s) => s.id === ref);
}

/**
 * Problems of a scene's `checks` that need no evaluation: duplicate action ids, expectations
 * naming actions, actors, anchors, props or clips that do not exist, or missing the fields their
 * predicate needs. `validateScene` reports them as errors.
 */
export function checksDocIssues(doc: SceneDoc, rigs?: Record<string, { anchors?: Record<string, unknown>; clips?: Record<string, unknown> }>): { path: string; message: string }[] {
  const out: { path: string; message: string }[] = [];
  const script = (doc.script ?? []) as AnyAction[];
  const ids = new Map<string, number>();
  script.forEach((a, i) => {
    if (!a.id) return;
    if (ids.has(a.id)) out.push({ path: `script[${i}].id`, message: `action id "${a.id}" is also script[${ids.get(a.id)}]'s: ids are unique in a scene` });
    else ids.set(a.id, i);
  });
  const actorChar = new Map((doc.actors ?? []).map((a) => [a.id, a.character]));
  const props = new Set((doc.props ?? []).map((p) => p.id));
  const refOk = (r: string) => {
    if (actorChar.has(r) || props.has(r)) return undefined;
    const dot = r.indexOf(".");
    if (dot > 0 && actorChar.has(r.slice(0, dot))) {
      const anchor = r.slice(dot + 1);
      const rig = rigs?.[actorChar.get(r.slice(0, dot))!];
      if (rig?.anchors && !(anchor in rig.anchors)) return `"${r}": ${r.slice(0, dot)} has no anchor "${anchor}" (anchors: ${Object.keys(rig.anchors).join(", ")})`;
      return undefined;
    }
    return `"${r}" is neither an actor, an actor's anchor ("actor.anchor") nor a prop`;
  };
  const actionOk = (r: string) => (r.startsWith("#") ? Number.isInteger(Number(r.slice(1))) && Number(r.slice(1)) >= 0 && Number(r.slice(1)) < script.length : ids.has(r));
  (doc.checks?.expect ?? []).forEach((e, i) => {
    const p = `checks.expect[${i}]`;
    if (e.that === "order") {
      if (!e.first || !e.second || !e.relation) out.push({ path: p, message: "`order` needs `first`, `relation` and `second`" });
      for (const k of ["first", "second"] as const) if (e[k] && !actionOk(e[k]!)) out.push({ path: `${p}.${k}`, message: `no action "${e[k]}" (an action's id, or #<index> in the script)` });
      return;
    }
    if (!e.subject) {
      out.push({ path: p, message: `"${e.that}" needs a \`subject\`` });
      return;
    }
    const bad = refOk(e.subject);
    if (bad) out.push({ path: `${p}.subject`, message: bad });
    if (typeof e.object === "string") {
      const b = refOk(e.object);
      if (b) out.push({ path: `${p}.object`, message: b });
    }
    if (["contact", "apart", "near", "facing", "holding"].includes(e.that) && e.object === undefined) out.push({ path: p, message: `"${e.that}" needs an \`object\`` });
    if (e.that === "holding" && typeof e.object === "string" && !props.has(e.object)) out.push({ path: `${p}.object`, message: `holding: "${e.object}" is not a prop` });
    if (e.that === "at" && e.x === undefined && e.y === undefined) out.push({ path: p, message: "`at` needs `x` and/or `y`" });
    if (e.that === "playing") {
      if (!e.clip) out.push({ path: p, message: "`playing` needs a `clip`" });
      else {
        const rig = rigs?.[actorChar.get(e.subject.split(".")[0]) ?? ""];
        if (rig?.clips && !(e.clip in rig.clips)) out.push({ path: `${p}.clip`, message: `${e.subject} has no clip "${e.clip}"` });
      }
    }
    if (["facing", "speaking", "playing", "still", "moving"].includes(e.that) && !actorChar.has(e.subject.split(".")[0])) out.push({ path: `${p}.subject`, message: `"${e.that}" is about an actor` });
    const w = e.when;
    if (w) {
      for (const k of ["during", "after", "before"] as const) if (w[k] && !actionOk(w[k]!)) out.push({ path: `${p}.when.${k}`, message: `no action "${w[k]}" (an action's id, or #<index> in the script)` });
      if (w.at !== undefined && (w.from !== undefined || w.to !== undefined || w.during || w.after || w.before)) out.push({ path: `${p}.when`, message: "`at` is one moment: not with from / to / during / after / before" });
    }
  });
  return out;
}

// ---------------------------------------------------------------------------
// Per-frame evaluation (memoized)
// ---------------------------------------------------------------------------

class Frame {
  readonly poses = new Map<CompiledActor, EvaluatedPose>();
  readonly mats = new Map<CompiledActor, Mat>();
  private view?: Mat;
  constructor(readonly scene: CompiledScene, readonly f: number, readonly t: number) {}
  pose(a: CompiledActor): EvaluatedPose {
    let p = this.poses.get(a);
    if (!p) this.poses.set(a, (p = actorPose(this.scene, a, this.t)));
    return p;
  }
  pl(a: CompiledActor): Mat {
    let m = this.mats.get(a);
    if (!m) this.mats.set(a, (m = actorPlacement(a, this.t)));
    return m;
  }
  /** Scene → screen for something at parallax 1 (or the actor's own). */
  toScreen(p: Vec2, parallax = 1): Vec2 {
    if (parallax === 1) {
      this.view ??= viewMatrix(this.scene, cameraAt(this.scene, this.t), 1);
      return apply(this.view, p);
    }
    return apply(viewMatrix(this.scene, cameraAt(this.scene, this.t), parallax), p);
  }
  /** An actor's posed anchor (scene). */
  anchor(a: CompiledActor, name: string): Vec2 {
    return anchorPosition(this.scene, a.id, name, this.t, this.pose(a));
  }
  /** Character-space tip of an IK chain. */
  tip(a: CompiledActor, chain: { bones: number[] }): Vec2 {
    const b = chain.bones[chain.bones.length - 1];
    return apply(this.pose(a).world[b], [a.rig.bones[b].length, 0]);
  }
  root(a: CompiledActor, chain: { bones: number[] }): Vec2 {
    const w = this.pose(a).world[chain.bones[0]];
    return [w[4], w[5]];
  }
}

const scaleOf = (m: Mat) => Math.hypot(m[0], m[1]) || 1;
const mirrored = (m: Mat) => m[0] * m[3] - m[1] * m[2] < 0;

/** Is the actor a character (it talks or looks), as opposed to a thing rigged as an actor? */
const isCharacter = (a: CompiledActor) => Object.values(a.rig.doc.controls ?? {}).some((c) => (c as { type?: string }).type === "viseme" || (c as { type?: string }).type === "aim");

// ---------------------------------------------------------------------------
// checkScene
// ---------------------------------------------------------------------------

interface Run {
  start: number;
  last: number;
  worst: number;
  total: number;
  extra?: number;
}

/**
 * Checks a compiled scene on its evaluated frames: automatic checks derived from the script, the
 * scene's `checks.expect` (and `opts.expect`), and appeal lints. See the module comment and
 * FORMAT §3.11. Deterministic; costs about one pose evaluation per actor per sampled frame.
 */
export function checkScene(scene: CompiledScene, opts: CheckOptions = {}): CheckReport {
  const fps = scene.fps;
  const every = Math.max(1, Math.round(opts.every ?? 1));
  const t0 = Math.max(0, opts.from ?? 0);
  const t1 = Math.min(scene.duration, opts.to ?? scene.duration);
  const f0 = Math.ceil(t0 * fps - 1e-9);
  const f1 = Math.max(f0, Math.floor(t1 * fps - 1e-9));
  const W = scene.width, H = scene.height;
  const script = (scene.doc.script ?? []) as AnyAction[];
  const spans = actionSpans(scene);
  const issues: CheckIssue[] = [];
  const time = (f: number) => f / fps;
  const issue = (i: Omit<CheckIssue, "frames">) => issues.push({ ...i, from: round3(i.from), to: round3(i.to), frames: [Math.round(i.from * fps), Math.round(i.to * fps)], ...(i.measured !== undefined ? { measured: round3(i.measured) } : {}), ...(i.limit !== undefined ? { limit: round3(i.limit) } : {}) });
  const actorIndex = new Map((scene.doc.actors ?? []).map((a, i) => [a.id, i]));
  const actorPath = (id: string) => (actorIndex.has(id) ? `actors[${actorIndex.get(id)}]` : undefined);
  /** The latest action of these kinds by this actor that has started by t (its path). */
  const pathAt = (actor: string, t: number, kinds: string[]) => {
    let best: ActionSpan | undefined;
    for (const s of spans) if (s.actor === actor && kinds.includes(s.action) && s.start <= t + 1e-6 && (!best || s.start >= best.start)) best = s;
    return best ? `script[${best.index}]` : actorPath(actor);
  };

  // Spans where an actor is off its feet or carried: no foot or placement checks there.
  const offFeet = new Map<string, [number, number][]>();
  for (const s of spans) {
    if (!s.actor) continue;
    const a = script[s.index];
    const list = offFeet.get(s.actor) ?? [];
    if (a.action === "fall") list.push([s.start, Infinity]);
    if (a.action === "getUp") {
      const open = list.find((r) => r[1] === Infinity);
      if (open) open[1] = s.end + 0.3;
      else list.push([s.start, s.end + 0.3]);
    }
    if (a.action === "mount" && a.on !== null) list.push([s.start, s.end + 0.3]);
    offFeet.set(s.actor, list);
  }
  const isOffFeet = (id: string, t: number) => (offFeet.get(id) ?? []).some(([a, b]) => t >= a - 0.05 && t <= b);

  // Jumps: up and down again within a moment, off a walk (which may go over a hill). The body is in
  // the air, however straight its legs are.
  const jumps = new Map<string, [number, number][]>();
  for (const actor of scene.actors) {
    const list: [number, number][] = [], least = 0.03 * restHeight(actor);
    const walks = spans.filter((s) => s.actor === actor.id && s.action === "walkTo");
    const at = (f: number) => {
      const st = actorPlacementState(actor, time(f));
      return st.y / (Math.abs((st.scale as unknown as number[])[1]) || 1);
    };
    // (`base`: where it left the ground; `top`: the highest it has been since.)
    let base = { f: f0, y: at(f0) }, top = base, last = base.y;
    for (let f = f0 + 1; f <= f1; f++) {
      const y = at(f), up = base.y - top.y >= least;
      if (!up && y >= last) base = top = { f, y };
      else if (y < top.y) top = { f, y };
      // Down again: it lands on the frame it stops falling.
      else if (up && y - top.y >= least && (y <= last || f === f1)) {
        const from = time(base.f), to = time(f - (y <= last ? 1 : 0));
        if (to - from <= 1.5 && !walks.some((w) => w.start < to && w.end > from)) list.push([from, to]);
        base = top = { f, y };
      }
      last = y;
    }
    if (list.length) jumps.set(actor.id, list);
  }
  const inTheAir = (id: string, t: number) => (jumps.get(id) ?? []).some(([a, b]) => t > a + 1e-6 && t < b - 1e-6);

  // Per-actor data.
  const info = scene.actors.map((actor) => {
    // Limbs by where they rest: a chain whose tip stands on the floor is a leg (a quadruped's front
    // legs too, whatever their names), one whose tip hangs well above it is an arm.
    const { legs, arms: hands, height: h } = limbChains(actor);
    const reachedChains = new Set(Object.keys(actor.reach ?? {}));
    return { actor, h, legs, hands, reachedChains, character: isCharacter(actor) };
  });

  // ---- monitors -----------------------------------------------------------------------------
  type Monitor = { frame(fr: Frame): void; finish(): void };
  const monitors: Monitor[] = [];

  // Foot slide: a foot down on the floor (as low as it stands at rest) moving along it.
  for (const it of info) {
    if (!it.legs.length || it.actor.def.parallax !== undefined && it.actor.def.parallax !== 1) continue;
    for (const leg of it.legs) {
      if (it.reachedChains.has(leg.id)) continue;
      let prev: { f: number; x: number; contact: boolean; side: number } | undefined;
      // What is drawn of the leg: its bones and those that hang from them (the foot).
      const drawn = new Set(leg.bones);
      for (const b of it.actor.rig.bones) if (drawn.has(b.parent)) drawn.add(b.index);
      let floor = leg.restTarget[1];
      const restDrop = Math.max(1, leg.restTarget[1] - it.actor.rig.bones[leg.bones[0]].setupWorld[5]);
      let run: Run | undefined;
      const close = () => {
        if (run && (run.total > 0.04 * it.h || (run.extra ?? 0) > 0.08 * it.h)) {
          const pop = (run.extra ?? 0) > 0.08 * it.h;
          const severe = pop || run.total > 0.15 * it.h;
          const a = time(run.start), b = time(run.last);
          issue({
            code: "foot-slide",
            severity: severe ? "error" : "warning",
            actor: it.actor.id,
            from: a,
            to: b,
            measured: run.total / it.h,
            limit: 0.04,
            unit: "height",
            path: pathAt(it.actor.id, a, ["walkTo", "play", "set"]),
            message: `${it.actor.id}'s ${leg.id} slides ${pct(run.total / it.h)} of its height along the floor while planted (${a.toFixed(2)}–${b.toFixed(2)} s)${pop ? `, jumping ${pct((run.extra ?? 0) / it.h)} in one frame` : ""}`,
            fix: "Match the move to the clip's stride (walkTo plays it stride-matched; a `set` of x under a walk cycle skates), or keep the actor in place while the feet are down",
          });
        }
        run = undefined;
      };
      monitors.push({
        frame(fr) {
          const a = it.actor, t = fr.t;
          const st = actorPlacementState(a, t);
          if (st.opacity < 0.05 || Math.abs(st.rotation) > 3 || isOffFeet(a.id, t) || inTheAir(a.id, t)) {
            close();
            prev = undefined;
            return;
          }
          // (Pulled into a shell, or not in this view's drawing: posed, but nobody sees it slide.)
          if (!bonesShown(a.rig, fr.pose(a), drawn)) {
            close();
            prev = undefined;
            return;
          }
          const m = fr.pl(a), s = scaleOf(m);
          const loc = fr.tip(a, leg);
          // Down on the floor, under a standing body: the leg's root (the hip) well above the foot.
          // (Sitting, kneeling or lying down, the legs slide out along the floor as a pose change.)
          const root = fr.root(a, leg);
          const standing = loc[1] - root[1] > 0.75 * restDrop;
          // Flat on the floor: as low as the foot stands (its rest height, or lower where it has been
          // seen standing lower), within 0.4% of the height — a heel coming down or toes pushing off
          // a few px above it are not planted yet.
          if (standing) floor = Math.max(floor, loc[1]);
          const contact = standing && loc[1] >= floor - Math.max(1.5, 0.004 * it.h);
          const x = apply(m, loc)[0];
          const side = mirrored(m) ? -1 : 1;
          if (prev && prev.side !== side) prev = undefined; // turned round: the feet swap sides
          if (prev && prev.contact && contact) {
            // (Measured in the scene, then in the actor's own size: squashing on the spot moves nothing.)
            const d = Math.abs(x - prev.x) / s;
            const v = d / ((fr.f - prev.f) / fps);
            if (d === 0 && a.twos > 1) return; // a held drawing
            if (v > 0.2 * it.h) {
              run ??= { start: prev.f, last: fr.f, worst: 0, total: 0, extra: 0 };
              run.total += d;
              run.last = fr.f;
              run.extra = Math.max(run.extra ?? 0, d / Math.max(1, (fr.f - prev.f) / Math.max(1, a.twos)));
            } else close();
          } else close();
          prev = { f: fr.f, x, contact, side };
        },
        finish: close,
      });
    }
  }

  // Walking backwards: turned round (`face`, a flip) against the way a walk is going.
  for (const sp of spans) {
    if (sp.action !== "walkTo" || !sp.actor || sp.end - sp.start < 0.3) continue;
    const actor = scene.actors.find((a) => a.id === sp.actor);
    if (!actor) continue;
    const startX = actorPlacementState(actor, sp.start).x, endX = actorPlacementState(actor, sp.end).x;
    if (Math.abs(endX - startX) < 1) continue;
    const way = Math.sign(endX - startX);
    // Which way the walk faces it: as it sets off (`walkTo` turns the actor towards where it goes).
    const facing0 = mirrored(actorPlacement(actor, Math.min(sp.end, sp.start + 0.1))) ? -1 : 1;
    let run: { a: number; b: number } | undefined;
    const close = () => {
      if (run && run.b - run.a >= 0.3) {
        issue({
          code: "walk-backward",
          severity: "warning",
          actor: actor.id,
          from: run.a,
          to: run.b,
          path: pathAt(actor.id, run.a, ["face"]) ?? `script[${sp.index}]`,
          message: `${actor.id} faces away from where it walks (${run.a.toFixed(2)}–${run.b.toFixed(2)} s, walking ${way > 0 ? "right" : "left"}): it steps backwards`,
          fix: `Turn it (face) when the walk ends (script[${sp.index}] ends at ${sp.end.toFixed(2)} s), or walk it the other way`,
        });
      }
      run = undefined;
    };
    for (let t = sp.start + 0.1; t <= sp.end - 0.05; t += 1 / fps) {
      const f = mirrored(actorPlacement(actor, t)) ? -1 : 1;
      if (f !== facing0) {
        run ??= { a: t, b: t };
        run.b = t;
      } else close();
    }
    close();
  }

  // Reaches that do not arrive.
  for (const it of info) {
    for (const [chain, keys] of Object.entries(it.actor.reach ?? {})) {
      const ik = it.actor.rig.ik.find((k) => k.id === chain);
      if (!ik) continue;
      keys.forEach((key, k) => {
        if (!key.target) return;
        const from = key.t + key.blend + 0.05, to = k + 1 < keys.length ? keys[k + 1].t : scene.duration;
        if (to <= from) return;
        const idx = script.findIndex((a) => a.action === "reach" && a.actor === it.actor.id && a.chain === chain && Math.abs(a.at - key.t) < 1e-6);
        let run: Run | undefined;
        let far = false;
        const close = () => {
          if (run && run.last - run.start >= Math.max(2, Math.round(0.1 * fps))) {
            const a = time(run.start), b = time(run.last);
            issue({
              code: "reach-miss",
              severity: "error",
              actor: it.actor.id,
              from: a,
              to: b,
              measured: run.worst,
              limit: run.extra,
              unit: "px",
              path: idx >= 0 ? `script[${idx}]` : actorPath(it.actor.id),
              message: `${it.actor.id}'s ${chain} stops ${Math.round(run.worst)} px short of its reach target (${a.toFixed(2)}–${b.toFixed(2)} s)${far ? ": the target is out of the limb's reach" : ""}`,
              fix: far ? "Bring the actor (walkTo) or the target closer before the reach" : "Check the reach target (anchor, prop point) and the chain",
            });
          }
          run = undefined;
          far = false;
        };
        monitors.push({
          frame(fr) {
            const t = fr.t;
            if (t < from || t >= to) return close();
            const a = it.actor;
            const target = reachPoint(fr, key.target!);
            if (!target) return close();
            const m = fr.pl(a), s = scaleOf(m);
            const tip = apply(m, fr.tip(a, ik));
            const gap = Math.hypot(tip[0] - target[0], tip[1] - target[1]);
            const tol = Math.max(6, 0.04 * it.h * s);
            if (gap > tol) {
              run ??= { start: fr.f, last: fr.f, worst: 0, total: 0, extra: tol };
              run.last = fr.f;
              run.worst = Math.max(run.worst, gap);
              const root = apply(m, fr.root(a, ik));
              const len = ik.bones.reduce((n, b) => n + a.rig.bones[b].length, 0) * s;
              if (Math.hypot(target[0] - root[0], target[1] - root[1]) > len * 1.02) far = true;
            } else close();
          },
          finish: close,
        });
      });
    }
  }

  // Looking at something behind one's back.
  for (const it of info) {
    for (const [control, track] of Object.entries(it.actor.look)) {
      if (!track.length) continue;
      let run: Run | undefined;
      let lastTarget: unknown;
      let changed = -Infinity;
      const close = () => {
        if (run && run.last - run.start >= Math.round(0.4 * fps)) {
          const a = time(run.start), b = time(run.last);
          issue({
            code: "look-behind",
            severity: "warning",
            actor: it.actor.id,
            from: a,
            to: b,
            measured: run.worst / it.h,
            limit: 0.3,
            unit: "height",
            path: pathAt(it.actor.id, a, ["lookAt"]),
            message: `${it.actor.id} looks (${control}) at something behind its back (${a.toFixed(2)}–${b.toFixed(2)} s): the head cannot turn that far`,
            fix: "Turn the actor (`face`) towards what it looks at, or look elsewhere",
          });
        }
        run = undefined;
      };
      monitors.push({
        frame(fr) {
          const a = it.actor, t = fr.t;
          const v = t < track[0].t ? null : sampleTrack(track, t);
          if (JSON.stringify(v) !== JSON.stringify(lastTarget)) {
            lastTarget = v;
            changed = t;
            close();
          }
          if (v === null || v === undefined || t - changed < 0.35 || actorPlacementState(a, t).opacity < 0.05 || isOffFeet(a.id, t)) return close();
          const target = targetPoint(fr, v);
          if (!target) return close();
          const dir = facingOf(fr, a);
          if (dir === 0) return close();
          const head = a.rig.anchors.head ? fr.anchor(a, "head") : apply(fr.pl(a), [0, 0]);
          const s = scaleOf(fr.pl(a));
          const behind = -(target[0] - head[0]) * dir;
          if (behind > 0.3 * it.h * s) {
            run ??= { start: fr.f, last: fr.f, worst: 0, total: 0 };
            run.last = fr.f;
            run.worst = Math.max(run.worst, behind / s);
          } else close();
        },
        finish: close,
      });
    }
  }

  // Speakers out of the frame or hidden while they speak.
  for (const s of spans.filter((x) => x.action === "say" && x.actor)) {
    const actor = scene.actors.find((a) => a.id === s.actor);
    if (!actor || s.end - s.start < 0.2) continue;
    let n = 0, out = 0, hidden = 0;
    let worst: Vec2 | undefined;
    monitors.push({
      frame(fr) {
        if (fr.t < s.start || fr.t > s.end) return;
        n++;
        if (actorPlacementState(actor, fr.t).opacity < 0.05) {
          hidden++;
          return;
        }
        const p = fr.toScreen(actor.rig.anchors.head ? fr.anchor(actor, "head") : apply(fr.pl(actor), [0, 0]), actor.def.parallax ?? 1);
        if (p[0] < 0.04 * W || p[0] > 0.96 * W || p[1] < 0.02 * H || p[1] > H) {
          out++;
          worst ??= p;
        }
      },
      finish() {
        if (!n) return;
        const line = (script[s.index] as { text?: string }).text;
        const what = line ? ` "${line.length > 40 ? `${line.slice(0, 40)}…` : line}"` : "";
        if (hidden / n > 0.5)
          issue({ code: "speaker-hidden", severity: "error", actor: actor.id, from: s.start, to: s.end, measured: hidden / n, limit: 0.5, unit: "fraction", path: `script[${s.index}]`, message: `${actor.id} speaks${what} while hidden (opacity 0) for ${pct(hidden / n)} of the line`, fix: "Show the speaker (opacity) or give the line to someone in shot" });
        else if (out / n > 0.5)
          issue({ code: "speaker-off-frame", severity: "error", actor: actor.id, from: s.start, to: s.end, measured: out / n, limit: 0.5, unit: "fraction", path: `script[${s.index}]`, message: `${actor.id}'s head is out of the frame or at its edge for ${pct(out / n)} of the line${what} (e.g. at x ${Math.round(worst![0])}, y ${Math.round(worst![1])})`, fix: "Move the camera (frame / follow) or the speaker so the head is in shot while it talks" });
      },
    });
  }

  // A hand over the face outside the gestures made for it.
  const faceClips = new Set(opts.faceClips ?? FACE_CLIPS);
  for (const it of info) {
    const face = it.actor.rig.anchors.face ? "face" : it.actor.rig.anchors.head ? "head" : undefined;
    if (!face || !it.character || !it.hands.length) continue;
    const runs = new Map<string, Run>();
    const close = (chain: string) => {
      const run = runs.get(chain);
      runs.delete(chain);
      if (!run || run.last - run.start < Math.round(0.25 * fps)) return;
      const a = time(run.start), b = time(run.last);
      issue({ code: "hand-on-face", severity: "warning", actor: it.actor.id, from: a, to: b, measured: run.worst / it.h, limit: 0.06, unit: "height", path: pathAt(it.actor.id, a, ["play", "pose", "reach"]), message: `${it.actor.id}'s ${chain} is over the face (${a.toFixed(2)}–${b.toFixed(2)} s) outside a gesture made for it`, fix: "Use a face gesture clip (think, facepalm…) if it is meant, else change the gesture or the pose" });
    };
    monitors.push({
      frame(fr) {
        const a = it.actor, t = fr.t;
        const busy =
          actorPlacementState(a, t).opacity < 0.05 ||
          isOffFeet(a.id, t) ||
          a.clips.some((c) => faceClips.has(c.clip) && c.start <= t && c.end > t) ||
          scene.props.some((p) => p.grabs.some((g) => g.actor === a.id && g.start <= t && g.end > t));
        const pose = fr.pose(a);
        const anc = a.rig.anchors[face];
        const fp = apply(multiply(pose.world[anc.bone], a.rig.bones[anc.bone].setupWorldInv), anc.at);
        for (const hand of it.hands) {
          const reaching = (a.reach?.[hand.id] ?? []).some((k, i, ks) => k.target && k.t <= t && (i + 1 >= ks.length || ks[i + 1].t > t));
          const tip = fr.tip(a, hand);
          const d = Math.hypot(tip[0] - fp[0], tip[1] - fp[1]);
          if (!busy && !reaching && d < 0.06 * it.h) {
            const r = runs.get(hand.id) ?? { start: fr.f, last: fr.f, worst: d, total: 0 };
            r.last = fr.f;
            r.worst = Math.min(r.worst, d);
            runs.set(hand.id, r);
          } else close(hand.id);
        }
      },
      finish() {
        for (const k of [...runs.keys()]) close(k);
      },
    });
  }

  // ---- expectations -------------------------------------------------------------------------
  const expects: { e: Expectation; path: string }[] = [
    ...(scene.doc.checks?.expect ?? []).map((e, i) => ({ e, path: `checks.expect[${i}]` })),
    ...(opts.expect ?? []).map((e, i) => ({ e, path: `expect[${i}]` })),
  ];
  const results: ExpectationResult[] = [];
  const expectMonitors = expects.map(({ e, path }, index) => expectationMonitor(scene, spans, e, path, index, t0, t1, results));
  monitors.push(...expectMonitors.filter((m): m is Monitor => !!m));

  // ---- lints --------------------------------------------------------------------------------
  if (opts.lints !== false) monitors.push(...lintMonitors(scene, info, spans, script, issue, pathAt, isOffFeet));

  // ---- run ----------------------------------------------------------------------------------
  const extra = new Set<number>();
  for (const { e } of expects) if (e.when?.at !== undefined) extra.add(Math.min(f1, Math.max(f0, Math.round(e.when.at * fps))));
  const frames = new Set<number>();
  for (let f = f0; f <= f1; f += every) frames.add(f);
  for (const f of extra) frames.add(f);
  for (const f of [...frames].sort((a, b) => a - b)) {
    const fr = new Frame(scene, f, time(f));
    for (const m of monitors) m.frame(fr);
  }
  for (const m of monitors) m.finish();

  // ---- ignore, sort, count ------------------------------------------------------------------
  const ignore = [...(scene.doc.checks?.ignore ?? []), ...(opts.ignore ?? [])];
  const kept = issues.filter(
    (i) =>
      !ignore.some((g) =>
        typeof g === "string" ? g === i.code : g.code === i.code && (!g.actor || g.actor === i.actor) && (g.from === undefined || i.to >= g.from) && (g.to === undefined || i.from <= g.to),
      ),
  );
  const rank = { error: 0, warning: 1, hint: 2 } as const;
  kept.sort((a, b) => rank[a.severity] - rank[b.severity] || a.from - b.from || a.code.localeCompare(b.code));
  results.sort((a, b) => a.index - b.index);
  const failed = results.filter((r) => !r.pass);
  const counts = {
    error: kept.filter((i) => i.severity === "error").length,
    warning: kept.filter((i) => i.severity === "warning").length,
    hint: kept.filter((i) => i.severity === "hint").length,
    expectations: results.length,
    failed: failed.length,
  };
  return { ok: counts.error === 0 && !failed.some((r) => r.severity === "error"), issues: kept, expectations: results, counts, from: round3(time(f0)), to: round3(time(f1)), fps, every };
}

// ---------------------------------------------------------------------------
// Measurement helpers
// ---------------------------------------------------------------------------

const round3 = (v: number) => Math.round(v * 1000) / 1000;
const pct = (v: number) => `${Math.round(v * 100)}%`;

/**
 * Which way an actor faces on screen: 1 right, −1 left, 0 towards or away from the camera (a 2.5D
 * rig seen from the front or the back faces neither side).
 */
function facingOf(fr: Frame, a: CompiledActor): -1 | 0 | 1 {
  const m = fr.pl(a);
  const mirror = mirrored(m) || m[0] < 0 ? -1 : 1;
  const yaw = fr.pose(a).frame3d?.yaw;
  if (yaw === undefined) return mirror as -1 | 1;
  const side = Math.sin(yaw);
  if (Math.abs(side) < 0.35) return 0;
  return (Math.sign(side) * mirror) as -1 | 1;
}

/** Scene point of a reach target. */
function reachPoint(fr: Frame, target: NonNullable<CompiledActor["reach"]>[string][number]["target"]): Vec2 | undefined {
  if (!target) return undefined;
  if (Array.isArray(target)) return target as Vec2;
  if ("prop" in target) {
    const prop = fr.scene.props.find((p) => p.id === target.prop);
    if (!prop) return undefined;
    return apply(placementMatrix(propPlacement(fr.scene, prop, fr.t)), target.point);
  }
  const other = fr.scene.actors.find((x) => x.id === target.actor);
  if (!other || !other.rig.anchors[target.anchor]) return undefined;
  return fr.anchor(other, target.anchor);
}

/** Scene point of a look target (actor: its posed head; prop: its place; or a point). */
function targetPoint(fr: Frame, v: unknown): Vec2 | undefined {
  if (Array.isArray(v)) return v as Vec2;
  if (typeof v !== "string") return undefined;
  const actor = fr.scene.actors.find((a) => a.id === v);
  if (actor) return actor.rig.anchors.head ? fr.anchor(actor, "head") : apply(fr.pl(actor), [0, 0]);
  const prop = fr.scene.props.find((p) => p.id === v);
  if (prop) {
    const p = propPlacement(fr.scene, prop, fr.t);
    return [p.x, p.y];
  }
  return undefined;
}

type Ref = { kind: "actor"; actor: CompiledActor } | { kind: "anchor"; actor: CompiledActor; anchor: string } | { kind: "prop"; prop: CompiledProp } | { kind: "point"; point: Vec2 };

function parseRef(scene: CompiledScene, r: string | Vec2 | undefined): Ref | undefined {
  if (r === undefined) return undefined;
  if (Array.isArray(r)) return { kind: "point", point: r };
  const actor = scene.actors.find((a) => a.id === r);
  if (actor) return { kind: "actor", actor };
  const prop = scene.props.find((p) => p.id === r);
  if (prop) return { kind: "prop", prop };
  const dot = r.indexOf(".");
  if (dot > 0) {
    const a = scene.actors.find((x) => x.id === r.slice(0, dot));
    if (a && a.rig.anchors[r.slice(dot + 1)]) return { kind: "anchor", actor: a, anchor: r.slice(dot + 1) };
  }
  return undefined;
}

/** Scene point of a reference: an actor's origin (`head`: its posed head), an anchor, a prop's place. */
function refPoint(fr: Frame, ref: Ref, head = false): Vec2 {
  switch (ref.kind) {
    case "point":
      return ref.point;
    case "anchor":
      return fr.anchor(ref.actor, ref.anchor);
    case "prop": {
      const p = propPlacement(fr.scene, ref.prop, fr.t);
      return [p.x, p.y];
    }
    case "actor":
      return head && ref.actor.rig.anchors.head ? fr.anchor(ref.actor, "head") : apply(fr.pl(ref.actor), [0, 0]);
  }
}

const refActor = (ref: Ref | undefined) => (ref && (ref.kind === "actor" || ref.kind === "anchor") ? ref.actor : undefined);
const refParallax = (ref: Ref) => (ref.kind === "prop" ? (ref.prop.def.parallax ?? 1) : ref.kind === "point" ? 1 : (ref.actor.def.parallax ?? 1));
const refOpacity = (fr: Frame, ref: Ref) => (ref.kind === "prop" ? propPlacement(fr.scene, ref.prop, fr.t).opacity : ref.kind === "point" ? 1 : actorPlacementState(ref.actor, fr.t).opacity);

// ---------------------------------------------------------------------------
// Expectations
// ---------------------------------------------------------------------------

function expectationMonitor(
  scene: CompiledScene,
  spans: ActionSpan[],
  e: Expectation,
  path: string,
  index: number,
  t0: number,
  t1: number,
  results: ExpectationResult[],
): { frame(fr: Frame): void; finish(): void } | undefined {
  const fps = scene.fps;
  const severity = e.severity ?? "error";
  const base = { index, ...(e.id ? { id: e.id } : {}), that: e.that, severity, path } as const;
  const label = e.id ? `"${e.id}" (${e.that})` : e.that;
  const note = e.note ? ` — ${e.note}` : "";
  const fail = (message: string, from = t0, to = t1) => {
    results.push({ ...base, pass: false, message: `${label}: ${message}${note}`, from: round3(from), to: round3(to), sampled: 0, held: 0 });
    return undefined;
  };

  // `order`: Allen's relations between two actions' spans.
  if (e.that === "order") {
    const a = e.first ? spanOf(spans, e.first) : undefined, b = e.second ? spanOf(spans, e.second) : undefined;
    if (!a || !b || !e.relation) return fail(`needs actions \`first\` and \`second\` and a \`relation\` (got ${e.first ?? "—"}, ${e.second ?? "—"})`);
    const eps = 1 / fps;
    const eq = (x: number, y: number) => Math.abs(x - y) <= eps;
    const R: Record<NonNullable<Expectation["relation"]>, () => boolean> = {
      before: () => a.end < b.start - eps,
      after: () => a.start > b.end + eps,
      meets: () => eq(a.end, b.start),
      metBy: () => eq(a.start, b.end),
      overlaps: () => a.start < b.start - eps && a.end > b.start + eps && a.end < b.end - eps,
      overlappedBy: () => b.start < a.start - eps && b.end > a.start + eps && b.end < a.end - eps,
      during: () => a.start >= b.start - eps && a.end <= b.end + eps && !(eq(a.start, b.start) && eq(a.end, b.end)),
      contains: () => b.start >= a.start - eps && b.end <= a.end + eps && !(eq(a.start, b.start) && eq(a.end, b.end)),
      starts: () => eq(a.start, b.start) && a.end < b.end - eps,
      startedBy: () => eq(a.start, b.start) && a.end > b.end + eps,
      finishes: () => eq(a.end, b.end) && a.start > b.start + eps,
      finishedBy: () => eq(a.end, b.end) && a.start < b.start - eps,
      equals: () => eq(a.start, b.start) && eq(a.end, b.end),
    };
    const pass = R[e.relation]();
    const sp = (s: ActionSpan) => `${s.id ?? `#${s.index}`} (${s.action}${s.actor ? ` ${s.actor}` : ""}, ${s.start.toFixed(2)}–${s.end.toFixed(2)} s)`;
    results.push({ ...base, pass, message: `${label}: ${sp(a)} ${pass ? "is" : "is not"} ${e.relation} ${sp(b)}${pass ? "" : note}`, from: round3(Math.min(a.start, b.start)), to: round3(Math.max(a.end, b.end)), sampled: 0, held: pass ? 1 : 0 });
    return undefined;
  }

  // The span.
  let from = t0, to = t1, instant = false;
  const w = e.when ?? {};
  if (w.at !== undefined) {
    from = to = w.at;
    instant = true;
  }
  if (w.during) {
    const s = spanOf(spans, w.during);
    if (!s) return fail(`no action "${w.during}"`);
    from = s.start;
    to = Math.max(s.end, s.start);
    if (to === from) instant = true;
  }
  if (w.after) {
    const s = spanOf(spans, w.after);
    if (!s) return fail(`no action "${w.after}"`);
    from = s.end;
  }
  if (w.before) {
    const s = spanOf(spans, w.before);
    if (!s) return fail(`no action "${w.before}"`);
    to = s.start;
  }
  if (w.from !== undefined) from = w.from;
  if (w.to !== undefined) to = w.to;
  from = Math.max(from, t0);
  to = Math.min(to, t1);
  if (to < from - 1e-9) {
    // Out of the span checked (a --from / --to window): not verified, not failed.
    return undefined;
  }
  const subject = parseRef(scene, e.subject);
  const object = parseRef(scene, e.object);
  if (!subject) return fail(`unknown subject "${e.subject}"`, from, to);
  if (e.object !== undefined && !object) return fail(`unknown object "${String(e.object)}"`, from, to);
  const sActor = refActor(subject);
  const hOf = (a?: CompiledActor) => (a ? restHeight(a) * scaleOf(actorPlacement(a, from)) : 200);
  const height = hOf(sActor ?? refActor(object));
  const mode = instant ? "end" : (e.mode ?? "always");
  const fInstant = Math.round(from * fps);

  // Speed of a reference (scene px/s) between t − 1/fps and t.
  const speedOf = (fr: Frame, ref: Ref) => {
    const p1 = refPoint(fr, ref);
    const prev = new Frame(scene, fr.f - 1, Math.max(0, fr.t - 1 / fps));
    const p0 = refPoint(prev, ref);
    return Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) * fps;
  };

  type Eval = { ok: boolean; v?: number };
  const pred: (fr: Frame) => Eval = (fr) => {
    switch (e.that) {
      case "contact":
      case "apart":
      case "near": {
        const a = refPoint(fr, subject), b = refPoint(fr, object!);
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (e.that === "apart") return { ok: d >= (e.min ?? 0.12 * height), v: d };
        return { ok: d <= (e.within ?? (e.that === "contact" ? 0.06 : 0.6) * height), v: d };
      }
      case "at": {
        const p = refPoint(fr, subject);
        const tol = e.within ?? 0.12 * height;
        const d = Math.max(e.x !== undefined ? Math.abs(p[0] - e.x) : 0, e.y !== undefined ? Math.abs(p[1] - e.y) : 0);
        return { ok: d <= tol, v: d };
      }
      case "facing": {
        if (!sActor) return { ok: false };
        const dir = facingOf(fr, sActor);
        const me = refPoint(fr, subject, true), tg = refPoint(fr, object!, true);
        if (dir === 0) return { ok: true, v: 0 };
        const dx = (tg[0] - me[0]) * dir;
        return { ok: dx >= -0.05 * height, v: dx };
      }
      case "inFrame":
      case "outOfFrame": {
        const margin = e.margin ?? 0.03;
        const vis = refOpacity(fr, subject) > 0.05;
        const inside = (p: Vec2) => p[0] >= margin * scene.width && p[0] <= (1 - margin) * scene.width && p[1] >= margin * scene.height && p[1] <= (1 - margin) * scene.height;
        if (e.that === "inFrame") {
          const p = fr.toScreen(refPoint(fr, subject, true), refParallax(subject));
          return { ok: vis && inside(p) };
        }
        if (!vis) return { ok: true };
        if (subject.kind === "actor") {
          const m = multiply(viewMatrix(scene, cameraAt(scene, fr.t), subject.actor.def.parallax ?? 1), fr.pl(subject.actor));
          const [x0, y0, x1, y1] = screenBox(subject.actor, fr.pose(subject.actor), m);
          return { ok: x1 < 0 || x0 > scene.width || y1 < 0 || y0 > scene.height };
        }
        const p = fr.toScreen(refPoint(fr, subject), refParallax(subject));
        return { ok: p[0] < 0 || p[0] > scene.width || p[1] < 0 || p[1] > scene.height };
      }
      case "visible":
        return { ok: refOpacity(fr, subject) > 0.05 };
      case "hidden":
        return { ok: refOpacity(fr, subject) <= 0.05 };
      case "still":
      case "moving": {
        const v = speedOf(fr, subject);
        const lim = e.speed ?? 0.05 * height;
        return { ok: e.that === "still" ? v <= lim : v > lim, v };
      }
      case "holding": {
        if (!sActor || object?.kind !== "prop") return { ok: false };
        return { ok: object.prop.grabs.some((g) => g.actor === sActor.id && g.start <= fr.t + 1e-9 && g.end > fr.t) };
      }
      case "speaking": {
        if (!sActor) return { ok: false };
        return { ok: spans.some((s) => s.action === "say" && s.actor === sActor.id && s.start <= fr.t + 1e-9 && s.end >= fr.t) };
      }
      case "playing": {
        if (!sActor || !e.clip) return { ok: false };
        return { ok: sActor.clips.some((c) => c.clip === e.clip && c.start <= fr.t + 1e-9 && c.end > fr.t && c.weight > 0) };
      }
      default:
        return { ok: false };
    }
  };

  let sampled = 0, held = 0;
  let worst: number | undefined;
  let lastOk = false;
  const failing: [number, number][] = [];
  const measuresDistance = ["contact", "near", "at"].includes(e.that);
  const lowerIsWorse = ["apart", "facing", "moving"].includes(e.that);
  return {
    frame(fr) {
      if (instant ? fr.f !== fInstant : fr.t < from - 1e-9 || fr.t > to + 1e-9) return;
      const r = pred(fr);
      sampled++;
      lastOk = r.ok;
      if (r.ok) held++;
      else {
        const last = failing[failing.length - 1];
        if (last && last[1] >= fr.f - Math.max(1, Math.round(fps / 10))) last[1] = fr.f;
        else failing.push([fr.f, fr.f]);
      }
      if (r.v !== undefined && (!r.ok || worst === undefined)) worst = worst === undefined ? r.v : lowerIsWorse ? Math.min(worst, r.v) : Math.max(worst, r.v);
    },
    finish() {
      const pass = sampled > 0 && (mode === "always" ? held === sampled : mode === "sometime" ? held > 0 : lastOk);
      const span = instant ? `at ${from.toFixed(2)} s` : `over ${from.toFixed(2)}–${to.toFixed(2)} s`;
      const ranges = failing.slice(0, 4).map(([a, b]) => (a === b ? `${(a / fps).toFixed(2)}` : `${(a / fps).toFixed(2)}–${(b / fps).toFixed(2)}`)).join(", ");
      const what = `${e.subject}${e.object !== undefined ? ` / ${Array.isArray(e.object) ? `[${e.object.join(", ")}]` : e.object}` : ""}${e.clip ? ` ${e.clip}` : ""}`;
      const measured = worst !== undefined ? ` (worst ${Math.round(worst)}${measuresDistance || e.that === "apart" || e.that === "facing" ? " px" : " px/s"})` : "";
      const message = !sampled
        ? `${label}: ${what} — no frame sampled ${span}`
        : pass
          ? `${label}: ${what} holds ${span}`
          : instant
            ? `${label}: ${what} fails ${span}${measured}${note}`
            : `${label}: ${what} fails ${span} — held on ${held} of ${sampled} frames${mode === "end" ? " (not on the last)" : ""}${ranges ? `; fails at ${ranges} s` : ""}${measured}${note}`;
      results.push({ ...base, pass, message, from: round3(from), to: round3(to), sampled, held, ...(failing.length ? { failing: failing.slice(0, 8) } : {}), ...(worst !== undefined ? { measured: round3(worst) } : {}) });
    },
  };
}

// ---------------------------------------------------------------------------
// Appeal lints
// ---------------------------------------------------------------------------

type Info = { actor: CompiledActor; h: number; legs: CompiledActor["rig"]["ik"]; hands: CompiledActor["rig"]["ik"]; character: boolean };

function lintMonitors(
  scene: CompiledScene,
  info: Info[],
  spans: ActionSpan[],
  script: AnyAction[],
  issue: (i: Omit<CheckIssue, "frames">) => void,
  pathAt: (actor: string, t: number, kinds: string[]) => string | undefined,
  isOffFeet: (id: string, t: number) => boolean,
): { frame(fr: Frame): void; finish(): void }[] {
  const fps = scene.fps;
  const out: { frame(fr: Frame): void; finish(): void }[] = [];
  const bigStarts: { actor: string; f: number }[] = [];

  for (const it of info) {
    const a = it.actor;
    // Placement: dead starts and stops.
    // (`down`: how much of the last move was a drop — landing from a fall or a jump stops dead on purpose.)
    let prev: { f: number; p: Vec2; v: number; down?: number } | undefined;
    const reported = new Set<number>();
    // Hands: big moves and anticipation; twinning.
    const hist = new Map<string, { f: number; p: Vec2 }[]>();
    const moves: { f: number; antic: boolean }[] = [];
    const inMove = new Map<string, { start: number; dir: Vec2; from: Vec2; done: boolean }>();
    let twin: { start: number; last: number } | undefined;
    const twinRuns: [number, number][] = [];
    // Dead holds.
    let hold: { start: number; ref: Vec2[]; last: number } | undefined;
    const holds: [number, number][] = [];
    const closeTwin = () => {
      if (twin && (twin.last - twin.start) / fps >= 0.75) twinRuns.push([twin.start, twin.last]);
      twin = undefined;
    };
    const closeHold = () => {
      if (hold && (hold.last - hold.start) / fps >= 4) holds.push([hold.start, hold.last]);
      hold = undefined;
    };
    out.push({
      frame(fr) {
        const t = fr.t;
        const st = actorPlacementState(a, t);
        const visible = st.opacity > 0.05;
        const m = fr.pl(a), s = scaleOf(m);
        const H = it.h * s;
        // -- placement
        const p: Vec2 = [m[4], m[5]];
        if (prev && visible && !isOffFeet(a.id, t)) {
          const d = Math.hypot(p[0] - prev.p[0], p[1] - prev.p[1]);
          const dt = (fr.f - prev.f) / fps;
          if (!(d === 0 && a.twos > 1)) {
            const v = d / dt / H;
            const teleport = d > 0.6 * H;
            if (!teleport && fr.f > 1 && !reported.has(fr.f)) {
              if (prev.v < 0.03 && v > 0.6) {
                reported.add(fr.f);
                issue({ code: "abrupt-start", severity: "hint", actor: a.id, from: t, to: t, measured: v, limit: 0.6, unit: "height", path: pathAt(a.id, t, ["walkTo", "set"]), message: `${a.id} starts moving at full speed from rest at ${t.toFixed(2)} s (${v.toFixed(1)} heights/s in one frame)`, fix: "Ease the move in (`ease` on the walkTo / set), or anticipate it" });
              } else if (prev.v > 0.6 && v < 0.03 && !((prev.down ?? 0) > 0.7)) {
                reported.add(fr.f);
                issue({ code: "abrupt-stop", severity: "hint", actor: a.id, from: t, to: t, measured: prev.v, limit: 0.6, unit: "height", path: pathAt(a.id, t, ["walkTo", "set"]), message: `${a.id} stops dead from ${prev.v.toFixed(1)} heights/s at ${t.toFixed(2)} s`, fix: "Ease the move out (`ease`), or add a settle / overshoot" });
              }
            }
            prev = { f: fr.f, p, v, down: d > 0 ? (p[1] - prev.p[1]) / d : 0 };
          }
        } else prev = { f: fr.f, p, v: 0 };
        if (!it.character || !visible || isOffFeet(a.id, t)) {
          closeTwin();
          closeHold();
          return;
        }
        // -- hands (character space, in heights)
        const vel = new Map<string, Vec2>();
        for (const hand of it.hands) {
          const tip = fr.tip(a, hand);
          const h = hist.get(hand.id) ?? [];
          h.push({ f: fr.f, p: tip });
          while (h.length && h[0].f < fr.f - Math.round(0.8 * fps)) h.shift();
          hist.set(hand.id, h);
          if (h.length >= 2) {
            const q = h[h.length - 2];
            const dt = (fr.f - q.f) / fps;
            vel.set(hand.id, [(tip[0] - q.p[0]) / dt / it.h, (tip[1] - q.p[1]) / dt / it.h]);
          }
          const v = vel.get(hand.id);
          const sp = v ? Math.hypot(v[0], v[1]) : 0;
          const mv = inMove.get(hand.id);
          if (sp > 0.8 && !mv) {
            // A move starts: did the hand go the other way just before?
            const back = h.filter((x) => x.f >= fr.f - Math.round(0.35 * fps));
            inMove.set(hand.id, { start: fr.f, dir: v ? [v[0] / sp, v[1] / sp] : [0, 0], from: back[0]?.p ?? tip, done: false });
          } else if (mv && sp < 0.3) {
            inMove.delete(hand.id);
            const dx = (tip[0] - mv.from[0]) / it.h, dy = (tip[1] - mv.from[1]) / it.h;
            const len = Math.hypot(dx, dy);
            if (len >= 0.3 && (fr.f - mv.start) / fps <= 0.8) {
              // Anticipation: before the start, a move against the main direction.
              const dir: Vec2 = [dx / len, dy / len];
              const before = h.filter((x) => x.f <= mv.start && x.f >= mv.start - Math.round(0.35 * fps));
              let counter = 0;
              for (let k = 1; k < before.length; k++) counter = Math.max(counter, -((before[k].p[0] - before[0].p[0]) * dir[0] + (before[k].p[1] - before[0].p[1]) * dir[1]) / it.h);
              moves.push({ f: mv.start, antic: counter >= 0.02 });
              bigStarts.push({ actor: a.id, f: mv.start });
            }
          }
        }
        // -- twinning: both hands moving the same way (or mirrored), at the same speed
        const vs = [...vel.values()];
        if (vs.length >= 2) {
          const [u, w] = vs;
          const su = Math.hypot(u[0], u[1]), sw = Math.hypot(w[0], w[1]);
          const same = (u[0] * w[0] + u[1] * w[1]) / (su * sw || 1);
          const mirror = (-u[0] * w[0] + u[1] * w[1]) / (su * sw || 1);
          if (su > 0.3 && sw > 0.3 && Math.max(same, mirror) > 0.97 && Math.abs(su - sw) / Math.max(su, sw) < 0.15) {
            twin ??= { start: fr.f, last: fr.f };
            twin.last = fr.f;
          } else closeTwin();
        }
        // -- dead holds: head and hands all within 0.8% of the height for 4 s
        const pts: Vec2[] = [...it.hands.map((hand) => fr.tip(a, hand)), ...(a.rig.anchors.head ? [apply(multiply(fr.pose(a).world[a.rig.anchors.head.bone], a.rig.bones[a.rig.anchors.head.bone].setupWorldInv), a.rig.anchors.head.at)] : [])].map((q) => apply(m, q));
        const onScreen = pts.some((q) => {
          const sp = fr.toScreen(q, a.def.parallax ?? 1);
          return sp[0] > 0 && sp[0] < scene.width && sp[1] > 0 && sp[1] < scene.height;
        });
        if (!onScreen) closeHold();
        else if (!hold) hold = { start: fr.f, ref: pts, last: fr.f };
        else if (pts.every((q, i) => Math.hypot(q[0] - hold!.ref[i][0], q[1] - hold!.ref[i][1]) < 0.008 * H)) hold.last = fr.f;
        else {
          closeHold();
          hold = { start: fr.f, ref: pts, last: fr.f };
        }
      },
      finish() {
        closeTwin();
        closeHold();
        for (const [f0, f1] of twinRuns)
          issue({ code: "twinning", severity: "hint", actor: a.id, from: f0 / fps, to: f1 / fps, measured: (f1 - f0) / fps, limit: 0.75, unit: "s", path: pathAt(a.id, f0 / fps, ["play", "pose"]), message: `${a.id}'s hands move as one for ${((f1 - f0) / fps).toFixed(1)} s (${(f0 / fps).toFixed(2)}–${(f1 / fps).toFixed(2)} s): twinned arms read as mechanical`, fix: "Offset one arm in time or give it a different action (layer a gesture on one hand)" });
        for (const [f0, f1] of holds)
          issue({ code: "dead-hold", severity: "hint", actor: a.id, from: f0 / fps, to: f1 / fps, measured: (f1 - f0) / fps, limit: 4, unit: "s", path: pathAt(a.id, f0 / fps, ["play", "pose", "lookAt"]), message: `${a.id} barely moves (head and hands within 0.8% of its height) for ${((f1 - f0) / fps).toFixed(1)} s on screen (${(f0 / fps).toFixed(2)}–${(f1 / fps).toFixed(2)} s)`, fix: "Give it an idle, a moving hold (`animation.holds`), a look or a small gesture" });
        const flat = moves.filter((x) => !x.antic);
        if (moves.length >= 2 && flat.length / moves.length >= 0.75)
          issue({ code: "no-anticipation", severity: "hint", actor: a.id, from: flat[0].f / fps, to: flat[flat.length - 1].f / fps, measured: flat.length / moves.length, limit: 0.75, unit: "fraction", path: actorPathOf(scene, a.id), message: `${flat.length} of ${moves.length} big hand moves of ${a.id} start with no anticipation (at ${flat.slice(0, 4).map((x) => (x.f / fps).toFixed(2)).join(", ")} s)`, fix: "Lead big gestures with a small move the other way (a clip with anticipation, or a short pose before)" });
      },
    });
  }
  // Several actors starting big moves on the same frames.
  out.push({
    frame() {},
    finish() {
      bigStarts.sort((x, y) => x.f - y.f);
      for (let i = 0; i < bigStarts.length; i++) {
        const group = bigStarts.filter((b) => b.f >= bigStarts[i].f && b.f <= bigStarts[i].f + 2);
        const actors = [...new Set(group.map((g) => g.actor))];
        if (actors.length >= 3) {
          const t = bigStarts[i].f / fps;
          issue({ code: "unison", severity: "hint", from: t, to: t + 2 / fps, measured: actors.length, limit: 3, unit: "frames", message: `${actors.join(", ")} start big moves on the same frame at ${t.toFixed(2)} s: offset them a few frames so they read one by one`, fix: "Stagger the actions by 2–6 frames" });
          i += group.length - 1;
        }
      }
    },
  });
  void spans;
  void script;
  return out;
}

function actorPathOf(scene: CompiledScene, id: string): string | undefined {
  const i = (scene.doc.actors ?? []).findIndex((a) => a.id === id);
  return i >= 0 ? `actors[${i}]` : undefined;
}

// ---------------------------------------------------------------------------
// Text report
// ---------------------------------------------------------------------------

/** A check report as text (one line per finding, then the expectations), for terminals and LLM prompts. */
export function formatCheckReport(r: CheckReport, opts: { hints?: boolean } = {}): string {
  const lines: string[] = [];
  for (const i of r.issues) {
    if (i.severity === "hint" && opts.hints === false) continue;
    const span = i.from === i.to ? `${i.from.toFixed(2)} s` : `${i.from.toFixed(2)}–${i.to.toFixed(2)} s`;
    lines.push(`${i.severity.padEnd(7)} ${i.code.padEnd(18)} ${span.padEnd(14)} ${i.path ?? ""}`.trimEnd());
    lines.push(`        ${i.message}`);
    if (i.fix) lines.push(`        fix: ${i.fix}`);
  }
  for (const x of r.expectations) lines.push(`${x.pass ? "pass   " : x.severity === "error" ? "FAIL   " : "fail   "} ${x.path.padEnd(18)} ${x.message}`);
  lines.push(
    `${r.ok ? "ok" : "not ok"}: ${r.counts.error} error(s), ${r.counts.warning} warning(s), ${r.counts.hint} hint(s); ${r.counts.expectations - r.counts.failed}/${r.counts.expectations} expectation(s) hold — ${r.from.toFixed(2)}–${r.to.toFixed(2)} s at ${r.fps} fps, every ${r.every} frame(s)`,
  );
  return lines.join("\n");
}
