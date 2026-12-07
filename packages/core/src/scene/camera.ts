/** The camera at a time: tracks, rigs (follow, frame, paths, moves), punches, shakes and the view matrix. */

import { bakeFollow, bakeFrame, type CameraPose, type CameraState, clampToBounds, fitBox, handheldOffset, pathPoint, punchFactor, rigBounds, rigWeight, sampleFollow, sampleFrame } from "../camera";
import { getEasing } from "../easing";
import { sampleTrack } from "../keyframes";
import { apply, clamp, fromTRS, lerp, type Mat, multiply, noise1, type Vec2 } from "../math";
import { anchorPosition } from "./actorPose";
import { actorPlacement, actorPlacementState, inSmoothTime } from "./placement";
import { propPlacement } from "./props";
import type { CameraChannel, CompiledScene } from "./types";

function cameraTrack(scene: CompiledScene, k: CameraChannel, t: number, d: number): number {
  const tr = scene.camera[k];
  return tr ? (sampleTrack(tr, t) as number) : d;
}

/** Scene-space bounding box of actors/props (for automatic framing). */
function targetsBox(scene: CompiledScene, ids: string[], t: number, faces = false): [number, number, number, number] {
  let box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  const add = (x: number, y: number) => {
    box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
  };
  for (const id of ids) {
    const actor = scene.actors.find((a) => a.id === id);
    // Not there yet (invisible: waiting to come in) or gone: not framed.
    if (actor && actorPlacementState(actor, t).opacity <= 0.01) continue;
    if (actor && faces) {
      // A face: the posed face (or head) anchor, with room for the whole head around it.
      const name = actor.rig.anchors.face ? "face" : actor.rig.anchors.head ? "head" : undefined;
      const m = actorPlacement(actor, t);
      const [, by0, , by1] = rigBounds(actor.rig);
      const s = Math.abs(by1 - by0) * Math.hypot(m[0], m[1]) * 0.14;
      const p = name ? anchorPosition(scene, id, name, t) : apply(m, [0, by0 * 0.8]);
      add(p[0] - s, p[1] - s * 1.3);
      add(p[0] + s, p[1] + s * 1.2);
      continue;
    }
    if (actor) {
      const m = actorPlacement(actor, t);
      const [x0, y0, x1, y1] = rigBounds(actor.rig);
      for (const c of [
        [x0, y0],
        [x1, y0],
        [x0, y1],
        [x1, y1],
      ] as Vec2[])
        add(...apply(m, c));
      continue;
    }
    const prop = scene.props.find((p) => p.id === id);
    if (prop) {
      const p = propPlacement(scene, prop, t);
      add(p.x - 50, p.y - 50);
      add(p.x + 50, p.y + 50);
    }
  }
  return box;
}

/**
 * Camera at time t: tracks → curved paths → framing → follows → punch-ins → handheld → shakes →
 * scene bounds.
 */
export function cameraAt(scene: CompiledScene, t: number): CameraState {
  const cam = scene.doc.camera ?? {};
  const state: CameraState = {
    x: cameraTrack(scene, "x", t, cam.x ?? scene.width / 2),
    y: cameraTrack(scene, "y", t, cam.y ?? scene.height / 2),
    zoom: cameraTrack(scene, "zoom", t, cam.zoom ?? 1),
    rotation: cameraTrack(scene, "rotation", t, cam.rotation ?? 0),
    dolly: cameraTrack(scene, "dolly", t, 0),
    focus: cameraTrack(scene, "focus", t, 1),
    blur: cameraTrack(scene, "blur", t, 0),
    focusRange: cameraTrack(scene, "focusRange", t, 0.5),
    motionBlur: cameraTrack(scene, "motionBlur", t, 0),
  };

  let k = -1;
  for (let i = 0; i < scene.cameraSegments.length; i++) if (scene.cameraSegments[i].start <= t) k = i;
  const pose = segmentPose(scene, k, t, { x: state.x, y: state.y, zoom: state.zoom, rotation: state.rotation });
  state.x = pose.x;
  state.y = pose.y;
  state.zoom = pose.zoom;
  state.rotation = pose.rotation;

  for (const pu of scene.punches) state.zoom *= punchFactor(pu, t);
  state.zoom = Math.max(ZOOM_MIN, state.zoom);

  const hh = handheldOffset(cameraTrack(scene, "handheld", t, 0), t);
  state.x += hh.x / state.zoom;
  state.y += hh.y / state.zoom;
  state.rotation += hh.rotation;

  for (const s of scene.shakes) {
    const u = (t - s.start) / s.duration;
    if (u < 0 || u > 1) continue;
    const fade = Math.pow(1 - u, 2);
    state.x += noise1(s.seed, t * s.frequency) * s.amount * fade;
    state.y += noise1(s.seed + 7, t * s.frequency) * s.amount * fade;
  }

  clampToBounds(state, scene.bounds, scene.width, scene.height);
  return state;
}

/** Zoom never reaches 0 (a track or punch going there would divide by it). */
const ZOOM_MIN = 1e-3;
const logLerp = (a: number, b: number, u: number) => Math.exp(lerp(Math.log(Math.max(ZOOM_MIN, a)), Math.log(Math.max(ZOOM_MIN, b)), u));

/**
 * Camera pose produced by segment `k` at time t (k = -1: the base tracks, given as `base`).
 * Moves and paths start from the camera's actual pose when they begin; follows and frames blend
 * from the previous segment's (continuing) pose to their dynamic target.
 */
function segmentPose(scene: CompiledScene, k: number, t: number, base: CameraPose): CameraPose {
  if (k < 0) return base;
  const seg = scene.cameraSegments[k];
  const baseAt = (tt: number): CameraPose =>
    k === 0
      ? {
          x: cameraTrack(scene, "x", tt, base.x),
          y: cameraTrack(scene, "y", tt, base.y),
          zoom: cameraTrack(scene, "zoom", tt, base.zoom),
          rotation: cameraTrack(scene, "rotation", tt, base.rotation),
        }
      : base;
  const prevAt = (tt: number): CameraPose => segmentPose(scene, k - 1, tt, baseAt(tt));
  const frozen = (): CameraPose => {
    if (seg.kind !== "move" && seg.kind !== "path" && seg.kind !== "hold") return prevAt(seg.start);
    seg.from ??= prevAt(seg.start);
    return seg.from;
  };
  switch (seg.kind) {
    case "hold":
      return frozen();
    case "move": {
      const f = frozen();
      const u = seg.duration > 0 ? getEasing(seg.ease)(clamp((t - seg.start) / seg.duration, 0, 1)) : 1;
      return {
        x: lerp(f.x, seg.x ?? f.x, u),
        y: lerp(f.y, seg.y ?? f.y, u),
        zoom: logLerp(f.zoom, seg.zoom ?? f.zoom, u),
        rotation: lerp(f.rotation, seg.rotation ?? f.rotation, u),
      };
    }
    case "path": {
      const f = frozen();
      const u = seg.duration > 0 ? getEasing(seg.ease)(clamp((t - seg.start) / seg.duration, 0, 1)) : 1;
      const [x, y] = pathPoint([[f.x, f.y], ...seg.points], u);
      return { x, y, zoom: logLerp(f.zoom, seg.zoom ?? f.zoom, u), rotation: f.rotation };
    }
    case "follow": {
      const fl = seg.follow;
      const w = rigWeight(fl.start, Infinity, fl.blend, t);
      const actor = scene.actors.find((a) => a.id === fl.actor)!;
      // The camera is not a drawing: it follows the actor's smooth motion (a pan over characters on twos).
      fl.samples ??= inSmoothTime(() =>
        bakeFollow(fl, scene.duration, (tt) => {
          const m = actorPlacement(actor, tt);
          return [m[4], m[5]];
        }),
      );
      const [fx, fy] = sampleFollow(fl.samples, fl.start, t);
      const prev = prevAt(t);
      return {
        x: lerp(prev.x, fx, w),
        y: fl.axes === "xy" ? lerp(prev.y, fy, w) : prev.y,
        zoom: seg.zoom !== undefined ? logLerp(prev.zoom, seg.zoom, w) : prev.zoom,
        rotation: prev.rotation,
      };
    }
    case "frame": {
      const fr = seg.frame;
      const w = rigWeight(fr.start, Infinity, fr.blend, t);
      // Framed over the targets' smooth motion, like a follow.
      fr.samples ??= inSmoothTime(() => {
        const fitAt = (tt: number) => {
          const raw = targetsBox(scene, fr.targets, tt, fr.on === "face");
          const box: typeof raw = fr.band ? [raw[0], fr.band[0], raw[2], fr.band[1]] : raw;
          return Number.isFinite(box[0]) ? fitBox(box, scene.width, scene.height, fr.padding, fr.minZoom, fr.maxZoom) : null;
        };
        // Locked off: the framing of one moment, held (the targets act inside a still picture).
        if (fr.lock === undefined) return bakeFrame(fr, scene.duration, fitAt);
        const still = fitAt(Math.min(scene.duration, fr.start + fr.lock));
        return bakeFrame(fr, scene.duration, () => still);
      });
      const prev = prevAt(t);
      const fit = sampleFrame(fr.samples, fr.start, t);
      if (!fit) return prev;
      return { x: lerp(prev.x, fit.x, w), y: lerp(prev.y, fit.y, w), zoom: logLerp(prev.zoom, fit.zoom, w), rotation: prev.rotation };
    }
  }
}

/**
 * Scene → screen matrix for a given parallax depth. `dolly` scales depths relative to the subject
 * plane (parallax 1): positive values push the background away while the subject keeps its size.
 */
export function viewMatrix(scene: CompiledScene, cam: CameraState, parallax = 1): Mat {
  const cx = lerp(scene.width / 2, cam.x, parallax);
  const cy = lerp(scene.height / 2, cam.y, parallax);
  // Screen-fixed items (parallax 0) are not in the scene: the dolly leaves them alone.
  const zoom = Math.pow(cam.zoom, parallax) * (parallax > 0 ? Math.exp(-(cam.dolly ?? 0) * (1 - parallax)) : 1);
  // A camera roll turns the whole picture alike: rotating each depth by a different angle would
  // shear the scene. Only screen-fixed items (parallax 0) stay upright.
  return multiply(fromTRS(scene.width / 2, scene.height / 2, parallax > 0 ? cam.rotation : 0, zoom, zoom), fromTRS(-cx, -cy, 0));
}
