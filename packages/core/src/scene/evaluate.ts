/** `evaluateScene`: a full frame of a compiled scene at a time; frame/time conversions. */

import { scrollOffset, tiledMarkup } from "../anime";
import { cssBlur, depthBlur } from "../camera";
import { BEHIND_FX, BODY_ANCHOR_AT, FX_DEFAULT_ANCHOR, fxMarkup, GLYPH_FX, SCREEN_FX } from "../fx";
import { isEffect } from "../fxlib";
import { keyLight, lightingAt, overlayMarkup, projectLights, shadingMarkup } from "../lighting";
import { apply, invert, type Mat, multiply, type Vec2 } from "../math";
import type { EvaluatedPose } from "../pose";
import { nodeToString, readableNodes, renderCharacter, type RenderFrame, type RenderNode } from "../render";
import { namespaceIds } from "../rig";
import { sanitizeSvg } from "../sanitize";
import { particleNodes } from "../sceneParticles";
import { transitionCoverage, transitionMarkup } from "../transitions";
import { actorPose } from "./actorPose";
import { cameraAt, viewMatrix } from "./camera";
import { afterimageNodes, applyLook, boilFilter, cullOffFrame, type FrameItem, fxTargetScreen, impactItems, smearAmount, stretchWarp, transitionCenter } from "./drawing";
import { actorPlacement, actorPlacementState, drawingTime, inSmoothTime, placementMatrix, samplePlacement } from "./placement";
import { carryHold, cordPath, propPlacement } from "./props";
import { type ActorSmear, ghostNodes, limbGhosts, limbSpeeds, poseHeight, SMEAR_BODY, SMEAR_PROP, smearAlong } from "./smears";
import { behindRidden, screenBox } from "./targets";
import type { CompiledScene } from "./types";

/** Evaluates a full scene frame at time `t` (seconds). Pure and deterministic. */
export function evaluateScene(scene: CompiledScene, t: number): RenderFrame {
  const cam = cameraAt(scene, t);
  // Motion blur compares each item's screen placement with the previous frame.
  const dtPrev = 1 / scene.fps;
  const camPrev = cam.motionBlur > 0 ? cameraAt(scene, Math.max(0, t - dtPrev)) : null;
  const blurFor = (depth: number, m: Mat, mPrev: Mat | null): string | undefined => {
    const dof = depthBlur(cam, depth);
    let mx = 0;
    let my = 0;
    if (camPrev && mPrev) {
      mx = Math.abs(m[4] - mPrev[4]) * cam.motionBlur * 0.5;
      my = Math.abs(m[5] - mPrev[5]) * cam.motionBlur * 0.5;
    }
    if (dof <= 0 && mx <= 0 && my <= 0) return undefined;
    return cssBlur(Math.hypot(dof, mx), Math.hypot(dof, my));
  };

  let items: FrameItem[] = [];
  let order = 0;
  /** Per-frame defs of looks (filters, clips, masks), afterimage tints and impact frames. */
  const lookDefs: string[] = [];

  for (const layer of scene.layers) {
    const depth = layer.def.parallax ?? 1;
    const p = samplePlacement(layer.placement, layer.def, t);
    const view = viewMatrix(scene, cam, depth);
    const base = multiply(view, placementMatrix(p));
    // Scrolling art slides inside the layer's frame (the offset counts for motion blur too).
    const scrolled = (m: Mat, at: number): Mat => {
      if (!layer.scroll) return m;
      const o = scrollOffset(layer.scroll.initial, layer.scroll.keys, Math.max(0, at));
      return multiply(m, [1, 0, 0, 1, o[0], o[1]]);
    };
    const m = scrolled(base, t);
    const mPrev = camPrev ? scrolled(multiply(viewMatrix(scene, camPrev, depth), placementMatrix(samplePlacement(layer.placement, layer.def, t - dtPrev))), t - dtPrev) : null;
    const tile = layer.def.tile;
    const nodes: RenderNode[] = [
      {
        kind: "markup",
        key: `layer-${layer.id}`,
        transform: m,
        opacity: p.opacity < 1 ? p.opacity : undefined,
        filter: blurFor(depth, m, mPrev),
        markup: tile && (tile.x || tile.y) ? tiledMarkup(`tile-${layer.id}`, layer.def.art, m, [tile.x, tile.y], scene.width, scene.height) : layer.def.art,
      },
    ];
    applyLook(layer.composite, `layer-${layer.id}`, nodes, view, base, lookDefs);
    items.push({ z: p.z, order: order++, node: nodes[0] });
  }

  const light = scene.lighting ? lightingAt(scene.lighting.def, scene.lighting.tracks, t) : null;
  const screenLights = light ? projectLights(light, (parallax) => viewMatrix(scene, cam, parallax)) : [];
  const key = light ? keyLight(light, screenLights) : undefined;

  const poses = new Map<string, EvaluatedPose>();
  // Smears: a fast move drawn stretched along its path (cartoon timing). Off: nothing below runs.
  const smear = scene.animation.smear ?? 0;
  const smears = new Map<string, ActorSmear>();
  // Whole-drawing warps of each actor (smear stretch, `stretch` actions): what it holds is warped too.
  const warps = new Map<string, Mat>();
  // The `stretch` part alone: effects at the actor's anchors move with it.
  const stretchWarps = new Map<string, Mat>();
  // Line boil: one filter per actor and prop in this frame's defs (layers stay still). Off: none.
  const boil = scene.animation.boil ?? 0;
  let boilDefs = "";
  // Crowd shots: more lit actors on screen than `shading.crowd` → no rim light.
  const crowded = !!(light?.shading.crowd && scene.actors.filter((a) => a.def.shading !== false && actorPlacementState(a, t).opacity > 0.01 && a.rig.anchors.head).length > light.shading.crowd);
  // Props held in a hand drawn behind the body (seen from behind, the phone in front of the chest): drawn
  // behind their holder too.
  const heldBehind = new Set<string>();
  for (const actor of scene.actors) {
    const depth = actor.def.parallax ?? 1;
    const pose = actorPose(scene, actor, t);
    poses.set(actor.id, pose);
    const p = actorPlacementState(actor, t);
    const view = viewMatrix(scene, cam, depth);
    const m0 = multiply(view, placementMatrix(p));
    const mPrev = camPrev ? multiply(viewMatrix(scene, camPrev, depth), actorPlacement(actor, t - dtPrev)) : null;
    // Smears compare this drawing with the previous one (on twos, a held frame shows its change
    // frame's smear: it is the same drawing), both seen through this frame's camera — the camera's
    // own move is not a smear. The first drawing has nothing to compare with.
    let sm: ActorSmear | undefined;
    const smearA = scene.smearSpans ? smearAmount(scene, actor, drawingTime(scene, actor, t)) : smear;
    if (smearA > 0) {
      const td = drawingTime(scene, actor, t);
      // The previous drawing: the one shown on the frame before this drawing's first frame.
      const tp = actor.timing ? (td - 1 / scene.fps >= -1e-9 ? drawingTime(scene, actor, td - 1 / scene.fps) : -1) : td - actor.twos / scene.fps;
      if (tp >= -1e-9) {
        const pp = actorPlacementState(actor, tp);
        const o = apply(view, [p.x, p.y]);
        const op = apply(view, [pp.x, pp.y]);
        const tall = poseHeight(actor.rig, pose) * Math.hypot(m0[2], m0[3]);
        const q = limbSpeeds(actor.rig, pose, actorPose(scene, actor, tp), m0);
        sm = {
          amount: smearA,
          place: placementMatrix(p),
          body: smearAlong(smearA, o, [o[0] - op[0], o[1] - op[1]], tall, SMEAR_BODY, 0.25 * tall)?.m,
          ...limbGhosts(scene, actor, td, tp, q, smearA),
        };
        smears.set(actor.id, sm);
      }
    }
    // A `stretch` under way stretches the (smeared) drawing on screen; what the hand holds goes with it.
    const stretched = scene.stretches ? stretchWarp(scene, actor, pose, m0, drawingTime(scene, actor, t)) : undefined;
    const warp = stretched ? (sm?.body ? multiply(stretched, sm.body) : stretched) : sm?.body;
    if (warp) warps.set(actor.id, warp);
    if (stretched) stretchWarps.set(actor.id, stretched);
    const m = warp ? multiply(warp, m0) : m0;
    /** The parts `only` keeps: their limb ghosts (if any), then the drawing itself. */
    const draw = (prefix: string, only?: (id: string) => boolean): RenderNode[] => [
      ...(sm?.ghosts.length ? ghostNodes(actor.rig, sm.ghosts, prefix, only) : []),
      ...renderCharacter(actor.rig, pose, prefix, only),
    ];
    const z = p.z;
    const artId = `actor-art-${actor.id}`;
    // Riding: some parts (the far leg…) are drawn just behind the ridden actor.
    const under = behindRidden(scene, actor, t);
    // Holding a prop: the prop is drawn just above the actor and the holding hand above the prop
    // (the fingers wrap around it).
    // A 2.5D rig's hand drawn before the body (behind it, from this view): what it holds goes behind too.
    if (actor.rig.rig3d) {
      const ord = pose.drawOrder ?? actor.rig.drawOrder;
      const body = new Set(actor.rig.rig3d.body);
      const start = ord.findIndex((pt) => "bone" in pt && body.has((pt as { bone: number }).bone));
      for (const pr of scene.props) for (const g of pr.grabs) {
        if (g.actor !== actor.id || t < g.start || t >= g.end || g.hang) continue;
        const bone = actor.rig.anchors[g.anchor]?.bone;
        const at = ord.findIndex((pt) => "bone" in pt && (pt as { bone: number }).bone === bone);
        if (start >= 0 && at >= 0 && at < start) heldBehind.add(pr.id);
      }
    }
    // (Not over a flat prop's front: the hand holds it from behind, only its back is wrapped by the
    // fingers; nor over a prop held behind the body.)
    // (Nor a carrying hand on the far side of what it carries: `carryHold`'s `behind`.)
    const holdBones = new Set(scene.props.flatMap((pr) => pr.grabs.filter((g) => g.actor === actor.id && t >= g.start && t < g.end && !heldBehind.has(pr.id) && !(pr.def.back && propPlacement(scene, pr, t, poses).side === "front")).flatMap((g) => {
      const behind = carryHold(scene, pr, g, t)?.behind ?? [];
      return [g.anchor, ...(g.also ?? [])].filter((an) => !behind.includes(an)).map((an) => actor.rig.anchors[an]?.bone);
    })).filter((b): b is number => b !== undefined));
    const overParts = new Set(holdBones.size ? actor.rig.parts.filter((pt) => "bone" in pt && holdBones.has((pt as { bone: number }).bone)).map((pt) => pt.id) : []);
    // The boil follows the actor's drawings; the held hand and the parts behind a mount share it.
    const boiled = boil > 0 ? boilFilter(`actor-${actor.id}`, boil, drawingTime(scene, actor, t), scene.fps, m) : undefined;
    if (boiled) boilDefs += boiled.def;
    const actorNode: RenderNode = {
      kind: "group",
      key: `actor-${actor.id}`,
      id: artId,
      transform: m,
      opacity: p.opacity < 1 ? p.opacity : undefined,
      // Motion blur measures the unsmeared move; with smears on, it blurs the smeared drawing.
      filter: blurFor(depth, m0, mPrev),
      ...(boiled ? { svgFilter: boiled.ref } : {}),
      children: draw(`${actor.id}-`, under || overParts.size ? (id) => !under?.parts.has(id) && !overParts.has(id) : undefined),
    };
    const looked: { z: number; node: RenderNode }[] = [];
    if (overParts.size) {
      const node: RenderNode = { ...actorNode, key: `actor-${actor.id}-hand`, id: undefined, children: draw(`${actor.id}-h-`, (id) => overParts.has(id)) };
      looked.push({ z: z + 2e-3, node });
    }
    if (under) {
      const node: RenderNode = { ...actorNode, key: `actor-${actor.id}-behind`, id: undefined, children: draw(`${actor.id}-b-`, (id) => under.parts.has(id)) };
      looked.push({ z: under.z - 1e-3, node });
    }
    // Afterimages: tinted copies of past drawings, just behind the actor, where it was then.
    if (scene.afterimages) looked.push(...afterimageNodes(scene, actor, t, view, z, lookDefs));
    looked.push({ z, node: actorNode });
    if (actor.composite) {
      const nodes = looked.map((l) => l.node);
      applyLook(actor.composite, `actor-${actor.id}`, nodes, view, m0, lookDefs);
      nodes.forEach((n, i) => (looked[i].node = n));
    }
    for (const l of looked) items.push({ z: l.z, order: order++, node: l.node });
    // Shading copies the actor's art, so it must fade with it (and vanish with a hidden actor). It is
    // the most expensive part of a frame without a GPU: skipped for actors too small to show it, and
    // without the rim light in crowd shots (`shading.crowd`).
    const box = light && actor.def.shading !== false && p.opacity > 0.01 ? screenBox(actor, pose, m) : undefined;
    const tall = box ? (box[3] - box[1]) * 0.7 : 0; // the box has a margin around the bones
    if (light && box && tall >= light.shading.minHeight) {
      // Shade around the actor's middle (head anchor if any, else ~100 px above its origin).
      const head = actor.rig.anchors.head;
      const local: Vec2 = head ? [head.at[0] * 0.5, head.at[1] * 0.5] : [0, -100];
      // The masks get their own copy of the (unblurred, id-less) actor art. A boiled copy keeps its
      // boil, so the masks wobble with the drawing: the copy's references are namespaced by the
      // shading (`shade-<actor id>`), so its boil filter gets a namespaced twin.
      const main = looked[looked.length - 1].node as typeof actorNode;
      const art = nodeToString({ ...main, id: undefined, filter: undefined, opacity: undefined, blend: undefined });
      const lit = crowded ? { ...light, shading: { ...light.shading, rimOpacity: 0 } } : light;
      const shade = shadingMarkup(lit, key, actor.id, art, apply(m0, local), Math.hypot(m0[0], m0[1]), scene.width, scene.height, box);
      const markup = shade && boiled ? namespaceIds(boiled.def, `shade-${actor.id}`) + shade : shade;
      if (markup) items.push({ z, order: order++, node: { kind: "markup", key: `shade-${actor.id}`, markup: p.opacity < 1 ? `<g opacity="${p.opacity}">${markup}</g>` : markup } });
    }
  }

  for (const prop of scene.props) {
    const depth = prop.def.parallax ?? 1;
    const p = propPlacement(scene, prop, t, poses);
    // (Not there: nothing drawn — a hidden prop's art can be large, e.g. an album's other pages.)
    if (p.opacity <= 0.001) continue;
    const holder = prop.grabs.find((g) => t >= g.start && t < g.end);
    const holderActor = holder ? scene.actors.find((a) => a.id === holder.actor) : undefined;
    const holderZ = holderActor ? actorPlacementState(holderActor, t).z : undefined;
    const m0 = multiply(viewMatrix(scene, cam, depth), placementMatrix(p));
    const mPrev = camPrev ? multiply(viewMatrix(scene, camPrev, depth), placementMatrix(propPlacement(scene, prop, t - dtPrev))) : null;
    let m = m0;
    const ghosts: RenderNode[] = [];
    if (holder && holderActor) {
      // Held: it stretches with its holder's whole body, and has ghosts with the holding hand's
      // (as many, as faded): the prop where the in-between pose's hand holds it, carried from the
      // holder's place at that smooth time to its place now.
      const sm = smears.get(holder.actor);
      const warp = warps.get(holder.actor);
      if (warp) m = multiply(warp, m0);
      const bone = holderActor.rig.anchors[holder.anchor]?.bone;
      const hq = sm && bone !== undefined ? sm.boneQ[bone] : 0;
      if (sm && hq > 0) {
        const view = viewMatrix(scene, cam, depth);
        for (const g of sm.ghosts) {
          if (g.of !== (hq < 0.5 ? 1 : 2) || g.time < holder.start || g.time >= holder.end) continue;
          const gp = inSmoothTime(() => placementMatrix(propPlacement(scene, prop, g.time, new Map([[holder.actor, g.pose]]))));
          const ga = inSmoothTime(() => actorPlacement(holderActor, g.time));
          const gm = multiply(view, multiply(sm.place, multiply(invert(ga), gp)));
          ghosts.push({ kind: "markup", key: `prop-${prop.id}-g${g.k}`, transform: warp ? multiply(warp, gm) : gm, opacity: p.opacity * g.opacity * sm.amount * hq, markup: prop.markup });
        }
      }
    } else if (smear > 0 && t - dtPrev >= -1e-9) {
      // Free: smooth, so it is compared with the previous frame, through this frame's camera. Its
      // size is estimated from its scale (40 px art at scale 1).
      const view = viewMatrix(scene, cam, depth);
      const pp = propPlacement(scene, prop, t - dtPrev);
      const o = apply(view, [p.x, p.y]);
      const op = apply(view, [pp.x, pp.y]);
      const extent = 40 * Math.sqrt(Math.abs(m0[0] * m0[3] - m0[1] * m0[2]));
      const st = smearAlong(smear, o, [o[0] - op[0], o[1] - op[1]], extent, SMEAR_PROP, 0.5 * extent);
      if (st) m = multiply(st.m, m0);
    }
    if (prop.def.cord) {
      const vm = viewMatrix(scene, cam, depth);
      const d = cordPath(scene, prop.def.cord, placementMatrix(p), vm, t, poses);
      if (d) {
        const c = prop.def.cord;
        items.push({
          z: c.z ?? (holder ? (holderZ ?? 0) - 1e-3 : p.z - 1e-3),
          order: order++,
          node: { kind: "path", key: `cord-${prop.id}`, d, attrs: { fill: "none", stroke: c.color ?? "#2a2a2a", "stroke-width": Math.round((c.width ?? 3) * Math.hypot(vm[0], vm[1]) * 100) / 100, "stroke-linecap": "round", "stroke-linejoin": "round" } },
        });
      }
    }
    // Held: just above its holder (under the holding hand, above the rest of the body).
    const propZ = holder ? (holderZ ?? 0) + (heldBehind.has(prop.id) ? -1e-3 : 1e-3) : p.z;
    // A held prop boils with its holder's drawings; a free prop is smooth (every two frames).
    const boiled = boil > 0 ? boilFilter(`prop-${prop.id}`, boil, holderActor ? drawingTime(scene, holderActor, t) : t, scene.fps, m) : undefined;
    if (boiled) boilDefs += boiled.def;
    const propNodes: RenderNode[] = [
      ...ghosts,
      {
        kind: "markup",
        key: `prop-${prop.id}`,
        transform: m,
        opacity: p.opacity < 1 ? p.opacity : undefined,
        filter: blurFor(depth, m0, mPrev),
        ...(boiled ? { svgFilter: boiled.ref } : {}),
        markup: p.side === "back" && prop.def.back ? prop.def.back : prop.markup,
      },
    ];
    applyLook(prop.composite, `prop-${prop.id}`, propNodes, viewMatrix(scene, cam, depth), m0, lookDefs);
    for (const node of propNodes) items.push({ z: propZ, order: order++, node });
  }

  // Cartoon effects, attached to actors (follow, flip and scale with them) or at scene points.
  for (const e of scene.fx) {
    const u = (t - e.start) / e.duration;
    if (u < 0 || u > 1) continue;
    // A silhouette, inverted or posterized impact frame restyles the frame instead (`impactItems`).
    if (e.type === "impactFrame" && e.variant && e.variant !== "flash") continue;
    let m: Mat;
    let z = 100;
    // The side the actor faces (speech balloons lean that way).
    let dir = 1;
    let backdrop: { color: string; box: [number, number, number, number] } | undefined;
    if (SCREEN_FX.includes(e.type)) {
      // Fixed to the frame: x/y are screen coordinates (defaults resolved when compiled).
      m = [e.scale, 0, 0, e.scale, e.x, e.y];
      z = e.type === "caption" ? 1e6 : e.type === "impactFrame" ? 1e6 + 1 : 999;
      // Speed / focus lines behind the actors (over the set) or replacing the set: just under the
      // given actor, else under every actor on screen (and under their auras). Nobody there: on top.
      if (e.layer && e.layer !== "over") {
        const under = (e.actor ? scene.actors.filter((a) => a.id === e.actor) : scene.actors)
          .map((a) => actorPlacementState(a, t))
          .filter((p) => p.opacity > 0.01)
          .map((p) => p.z);
        if (under.length) z = Math.min(...under) - 0.02;
        if (e.layer === "replace") {
          // The whole frame, in fx space (the lines' origin and scale).
          const s = e.scale || 1;
          backdrop = { color: e.type === "speedLines" ? e.color : (e.fill ?? "#ffffff"), box: [-e.x / s, -e.y / s, scene.width / s, scene.height / s] };
        }
      }
    } else if (e.actor) {
      const actor = scene.actors.find((a) => a.id === e.actor)!;
      const pose = poses.get(actor.id)!;
      const name = e.anchor ?? FX_DEFAULT_ANCHOR[e.type] ?? (actor.rig.anchors.head ? "head" : "origin");
      const anchorAt = (n: string): Vec2 => {
        const a = actor.rig.anchors[n];
        return apply(multiply(pose.world[a.bone], actor.rig.bones[a.bone].setupWorldInv), a.at);
      };
      let local: Vec2 = [0, 0];
      if (name === "body" && !actor.rig.anchors.body) {
        // The chest: most of the way from the feet up to the head (the feet when there is no head).
        const head = actor.rig.anchors.head ? anchorAt("head") : ([0, 0] as Vec2);
        local = [head[0] * BODY_ANCHOR_AT, head[1] * BODY_ANCHOR_AT];
      } else if (name !== "origin") {
        local = anchorAt(name);
      }
      const am = multiply(viewMatrix(scene, cam, actor.def.parallax ?? 1), actorPlacement(actor, t));
      // A `stretch` under way carries the effect's anchor with the stretched drawing (not its size).
      const sw = stretchWarps.get(actor.id);
      const p0 = apply(am, [local[0] + e.offset[0], local[1] + e.offset[1]]);
      const p = sw ? apply(sw, p0) : p0;
      // Keep the actor's flip and scale, but not its rotation (effects stay upright). Symbols that
      // read like text (?, !, Z, notes) are never mirrored: they are moved to the other side instead.
      const sx = Math.hypot(am[0], am[1]) * e.scale;
      const det = am[0] * am[3] - am[1] * am[2];
      const glyph = GLYPH_FX.includes(e.type);
      m = [det < 0 && !glyph ? -sx : sx, 0, 0, sx, p[0], p[1]];
      if (det < 0) dir = -1;
      z = actorPlacementState(actor, t).z + (BEHIND_FX.includes(e.type) || (isEffect(e.type) && e.layer === "behind") ? -0.01 : 0.5);
      // A balloon is read over the whole picture (other actors, foreground layers), under screen effects.
      if (e.type === "speech") z = 998;
    } else {
      const v = viewMatrix(scene, cam, 1);
      const pr = e.prop ? scene.props.find((q) => q.id === e.prop) : undefined;
      const at: Vec2 = pr ? (() => { const pl = propPlacement(scene, pr, t, poses); return [pl.x + e.offset[0], pl.y + e.offset[1]] as Vec2; })() : [e.x, e.y];
      const p = apply(v, at);
      const s = Math.hypot(v[0], v[1]) * e.scale;
      m = [s, 0, 0, s, p[0], p[1]];
      if (e.type === "speech") z = 998;
      if (isEffect(e.type)) {
        // Effects-library types: on a prop just over it; at a point over the actors; `behind`: under
        // every actor on screen.
        if (pr) z = propPlacement(scene, pr, t, poses).z + 0.01;
        if (e.layer === "behind") {
          const under = scene.actors.map((a) => actorPlacementState(a, t)).filter((q) => q.opacity > 0.01).map((q) => q.z);
          z = Math.min(pr ? z - 0.02 : 100, ...under) - 0.02;
        }
      }
    }
    // beam / lightning: the other end, in fx space (the inverse of the fx matrix: scale, flip, move).
    let to: Vec2 | undefined;
    if (e.to !== undefined) {
      const sp = fxTargetScreen(scene, cam, e.to, t, poses);
      to = [(sp[0] - m[4]) / m[0], (sp[1] - m[5]) / m[3]];
    }
    // (Colours come from the document: the effect's markup is sanitized like art.)
    const markup = sanitizeSvg(fxMarkup(e.type, u, t - e.start, { color: e.color, fill: e.fill, seed: e.seed, text: e.text, variant: e.variant, angle: e.angle, width: scene.width, height: scene.height, duration: e.duration, ...(e.type === "speech" ? { dir } : {}), ...(backdrop ? { backdrop } : {}), ...(to ? { to } : {}), ...(e.tilt !== undefined ? { tilt: e.tilt } : {}) }));
    items.push({ z, order: order++, node: { kind: "markup", key: `fx-${e.seed}-${e.start}`, transform: m, markup } });
  }

  // Particle emitters.
  for (const node of particleNodes(scene, cam, t, poses, (id) => actorPlacementState(scene.actors.find((a) => a.id === id)!, t))) items.push({ ...node, order: order++ });

  if (light) {
    const markup = sanitizeSvg(overlayMarkup(light, screenLights, scene.width, scene.height));
    if (markup) items.push({ z: Infinity, order: order++, node: { kind: "markup", key: "lighting", markup } });
  }

  // Screen transitions (fade, iris, wipe, flash) on top of everything.
  scene.transitions.forEach((tr, i) => {
    const u = (t - tr.start) / tr.duration;
    if (u < 0 || u > 1) return;
    const markup = sanitizeSvg(transitionMarkup({
      type: tr.type,
      coverage: transitionCoverage(tr.mode, u),
      uncovering: tr.mode === "in" || (tr.mode === "outIn" && u > 0.5),
      color: tr.color,
      direction: tr.direction,
      center: transitionCenter(scene, cam, tr.target, t, poses),
      width: scene.width,
      height: scene.height,
      id: String(i),
    }));
    if (markup) items.push({ z: Infinity, order: order++ + 1e6, node: { kind: "markup", key: `transition-${i}`, markup } });
  });

  items.sort((a, b) => a.z - b.z || a.order - b.order);
  items = cullOffFrame(impactItems(scene, t, items, lookDefs), scene.width, scene.height);
  return {
    width: scene.width,
    height: scene.height,
    background: scene.background,
    defs: scene.defs + boilDefs + lookDefs.join(""),
    // (Lettering reads the right way round on a drawing shown mirrored: a rig or a prop facing the
    // other way.)
    nodes: readableNodes(items.map((i) => i.node)),
  };
}

/** Frame index → seconds. */
export const frameTime = (scene: CompiledScene, frame: number): number => frame / scene.fps;
/** Frames in a scene (floating point noise in `duration × fps` does not add one). */
export const frameCount = (scene: CompiledScene): number => Math.ceil(scene.duration * scene.fps - 1e-6);
