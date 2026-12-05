import type { CameraState } from "./camera";
import { type Mat, type Vec2, apply, invert, multiply } from "./math";
import { type EmitterState, particlesEnd, particlesMarkup } from "./particles";
import type { EvaluatedPose } from "./pose";
import type { RenderNode } from "./render";
import { sanitizeSvg } from "./sanitize";
import { type CompiledScene, actorPlacement, anchorPosition, propPlacement, viewMatrix } from "./scene";

/** Where the emitter's `body` pseudo-anchor sits, from the feet (0) to the head anchor (1), as for fx. */
const BODY_AT = 0.6;
/** Interval over which an emitter's velocity is measured (s). */
const VELOCITY_DT = 0.04;

/** An actor's draw order and opacity at a time (from the scene's placement). */
export type ActorState = (actorId: string) => { z: number; opacity: number };

/**
 * The render nodes of a scene's particle emitters at time `t` (FORMAT §3.4b), each with its draw
 * order: `world` particles through the camera, `local` ones carried by their emitter's current
 * position, `screen` ones fixed to the frame.
 */
export function particleNodes(scene: CompiledScene, cam: CameraState, t: number, poses: Map<string, EvaluatedPose>, actorState: ActorState): { z: number; node: RenderNode }[] {
  const out: { z: number; node: RenderNode }[] = [];
  scene.particles.forEach((e, i) => {
    if (t < e.start || t > particlesEnd(e)) return;
    const s = e.settings;
    const actor = e.actor ? scene.actors.find((a) => a.id === e.actor) : undefined;
    const prop = e.prop ? scene.props.find((p) => p.id === e.prop) : undefined;
    // The emitter's scene point at `ts`: the actor's (posed) anchor or the prop, plus the offset.
    const sceneAt = (ts: number, pose?: EvaluatedPose): { at: Vec2; flip: boolean } => {
      if (actor) {
        const pm = actorPlacement(actor, ts);
        const flip = pm[0] * pm[3] - pm[1] * pm[2] < 0;
        const origin = apply(pm, [0, 0]);
        const name = e.anchor ?? "origin";
        let p = origin;
        if (name === "body" && !actor.rig.anchors.body) {
          if (actor.rig.anchors.head) {
            const head = anchorPosition(scene, actor.id, "head", ts, pose);
            p = [origin[0] + (head[0] - origin[0]) * BODY_AT, origin[1] + (head[1] - origin[1]) * BODY_AT];
          }
        } else if (name !== "origin") {
          p = anchorPosition(scene, actor.id, name, ts, pose);
        }
        return { at: [p[0] + e.offset[0] * (flip ? -1 : 1), p[1] + e.offset[1]], flip };
      }
      if (prop) {
        const pl = propPlacement(scene, prop, ts);
        return { at: [pl.x + e.offset[0], pl.y + e.offset[1]], flip: false };
      }
      return { at: [e.x, e.y], flip: false };
    };
    // Its velocity, from its placement (cheap: no pose).
    const velocity = (ts: number): Vec2 => {
      if (!actor && !prop) return [0, 0];
      const pos = (q: number): Vec2 => (actor ? apply(actorPlacement(actor, q), [0, 0]) : (() => { const pl = propPlacement(scene, prop!, q); return [pl.x, pl.y] as Vec2; })());
      const a = pos(ts - VELOCITY_DT), b = pos(ts);
      return [(b[0] - a[0]) / VELOCITY_DT, (b[1] - a[1]) / VELOCITY_DT];
    };
    const state = (ts: number): EmitterState => {
      if (s.space === "screen") return { at: [e.x, e.y], velocity: [0, 0], flip: false };
      if (s.space === "local") return { at: [0, 0], velocity: velocity(ts), flip: sceneAt(ts).flip };
      const here = sceneAt(ts);
      return { at: here.at, velocity: velocity(ts), flip: here.flip };
    };
    let transform: Mat | undefined;
    if (s.space === "world") transform = viewMatrix(scene, cam, 1);
    else if (s.space === "local") {
      const here = sceneAt(t, actor ? poses.get(actor.id) : undefined).at;
      transform = multiply(viewMatrix(scene, cam, 1), [1, 0, 0, 1, here[0], here[1]]);
    }
    const markup = particlesMarkup(e, t, state, visibleArea(transform, scene.width, scene.height));
    if (!markup) return;
    let z: number;
    if (e.z !== undefined) z = e.z;
    else if (actor) z = actorState(actor.id).z + (s.layer === "behind" ? -0.01 : 0.5);
    else if (prop) z = propPlacement(scene, prop, t, poses).z + (s.layer === "behind" ? -0.01 : 0.01);
    else if (s.layer === "behind") {
      const under = scene.actors.map((a) => actorState(a.id)).filter((q) => q.opacity > 0.01).map((q) => q.z);
      z = under.length ? Math.min(...under) - 0.02 : 0;
    } else z = 999;
    out.push({ z, node: { kind: "markup", key: `particles-${i}`, ...(transform ? { transform } : {}), markup: sanitizeSvg(markup) } });
  });
  return out;
}

/** The frame's rectangle in the space a transform maps to the screen (its axis-aligned bounds). */
function visibleArea(m: Mat | undefined, w: number, h: number): [number, number, number, number] {
  if (!m) return [0, 0, w, h];
  const inv = invert(m);
  const pts = ([[0, 0], [w, 0], [0, h], [w, h]] as Vec2[]).map((p) => apply(inv, p));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
