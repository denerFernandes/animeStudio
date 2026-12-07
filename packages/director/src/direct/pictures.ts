/**
 * Picture checks: SVG transforms and bounds of markup, and what reads badly in a frame.
 */
import { compileScene, type RenderNode, multiply as multiplyMat, renderCharacter, actorPose, actorPlacement, apply, anchorPosition } from "@anime-studio/core";
import { svgBounds } from "@anime-studio/kit";
import type { Block, Kit, Issue, When } from "../types";
import { speakerId, STAGED } from "./shared";
import type { Timeline } from "./timeline";

/** A 2D affine matrix [a, b, c, d, e, f] (SVG's: x' = a·x + c·y + e, y' = b·x + d·y + f). */
type Affine = [number, number, number, number, number, number];
const IDENTITY: Affine = [1, 0, 0, 1, 0, 0];
const mulAffine = (m: Affine, n: Affine): Affine => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const onAffine = (m: Affine, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** An SVG `transform` attribute as one matrix (translate, scale, rotate(a[, cx, cy]), matrix, skewX, skewY; applied left to right). */
export function parseTransform(src: string | undefined): Affine {
  let m: Affine = IDENTITY;
  for (const f of (src ?? "").matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)) {
    const v = (f[2].match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number);
    const rad = ((v[0] ?? 0) * Math.PI) / 180;
    let n: Affine;
    switch (f[1]) {
      case "matrix":
        n = v.length >= 6 ? [v[0], v[1], v[2], v[3], v[4], v[5]] : IDENTITY;
        break;
      case "translate":
        n = [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0];
        break;
      case "scale":
        n = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
        break;
      case "rotate": {
        const [c, s] = [Math.cos(rad), Math.sin(rad)], [cx, cy] = [v[1] ?? 0, v[2] ?? 0];
        // About (cx, cy): translate(cx, cy) rotate(a) translate(−cx, −cy).
        n = [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
        break;
      }
      case "skewX":
        n = [1, 0, Math.tan(rad), 1, 0, 0];
        break;
      default:
        n = [1, Math.tan(rad), 0, 1, 0, 0];
    }
    m = mulAffine(m, n);
  }
  return m;
}

/**
 * Rough boxes of the shapes of an SVG drawing (absolute paths, polygons, rects, circles, ellipses)
 * in its own coordinates, after the `transform`s of the groups they are in and their own (a gate
 * drawn moved by a `<g transform>` is measured where it is drawn).
 */
export function markupBoxes(svg: string): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const box = (m: Affine, pts: [number, number][]) => {
    if (!pts.length) return;
    const ps = pts.map(([x, y]) => onAffine(m, x, y));
    const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]);
    out.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
  };
  const corners = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const pairs = (src: string): [number, number][] => {
    const nums = (src.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
    const pts: [number, number][] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
    return pts;
  };
  // Every open tag pushes its transform (a group's, or a shape's for its own children), every close
  // tag pops it; a self-closing tag's transform applies to itself only.
  const stack: Affine[] = [IDENTITY];
  for (const tag of svg.matchAll(/<(\/?)([a-zA-Z][\w:-]*)\b([^>]*?)(\/?)>/g)) {
    const [, closing, name, attrs, self] = tag;
    if (closing) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const m = mulAffine(stack[stack.length - 1], parseTransform(/\btransform=["']([^"']*)["']/.exec(attrs)?.[1]));
    if (!self) stack.push(m);
    const a = (k: string) => Number(new RegExp(`\\b${k}=["'](-?[\\d.]+(?:e-?\\d+)?)["']`).exec(attrs)?.[1] ?? NaN);
    const d = /\bd=["']([^"']+)["']/.exec(attrs)?.[1];
    // Relative paths: their numbers are offsets.
    if (d !== undefined && !/[a-df-z]/.test(d)) box(m, pairs(d));
    if (name === "polygon" || name === "polyline") box(m, pairs(/\bpoints=["']([^"']+)["']/.exec(attrs)?.[1] ?? ""));
    else if (name === "rect") {
      const [x, y, w, h] = [a("x") || 0, a("y") || 0, a("width"), a("height")];
      if (Number.isFinite(w) && Number.isFinite(h)) box(m, corners(x, y, x + w, y + h));
    } else if (name === "circle" || name === "ellipse") {
      const [cx, cy] = [a("cx") || 0, a("cy") || 0];
      const rx = Number.isFinite(a("r")) ? a("r") : a("rx"), ry = Number.isFinite(a("r")) ? a("r") : a("ry");
      if (Number.isFinite(rx) && Number.isFinite(ry)) box(m, corners(cx - rx, cy - ry, cx + rx, cy + ry));
    }
  }
  return out;
}

/**
 * Checks of the staged picture, sampled every quarter second: a cast member whose posed body goes
 * past the edge of the set (its `bounds`), and a face covered by something in front of it (a prop,
 * a fixture, furniture or a vehicle drawn over it).
 */
export function pictureIssues(sc: ReturnType<typeof compileScene>, block: Block, kit: Kit, time: Timeline, t0: number): Issue[] {
  const issues: Issue[] = [];
  const set = kit.sets[block.set];
  const cast = new Set(block.cast.map((c) => c.id));
  const lineAt = (t: number) => time.lines.filter((l) => l.s <= t0 + t).pop()?.i ?? block.from;
  const reported = new Set<string>();
  const report = (key: string, t: number, message: string) => {
    if (reported.has(key)) return;
    reported.add(key);
    issues.push({ severity: "error", where: `block ${block.id}`, message: `around line ${lineAt(t)}: ${message}` });
  };
  // Boxes of the scenery in front, posed (scene space): the rig rendered at that moment — bones moved
  // by its clips, the variant shown — and each drawn node measured through its transforms.
  const nodeBoxes = new Map<string, Map<string, [number, number, number, number] | undefined>>();
  const measure = (markup: string, m: Affine) => {
    const byMat = nodeBoxes.get(markup) ?? nodeBoxes.set(markup, new Map()).get(markup)!;
    const key = m.map((v) => v.toFixed(2)).join(",");
    if (!byMat.has(key)) byMat.set(key, svgBounds(markup, m));
    return byMat.get(key);
  };
  const posed = new Map<string, [number, number, number, number][]>();
  let posedAt = -1;
  const boxesAt = (other: (typeof sc.actors)[number], t: number) => {
    // (One rendering per rig and moment, shared by every face tested against it.)
    if (posedAt !== t) {
      posed.clear();
      posedAt = t;
    }
    if (posed.has(other.id)) return posed.get(other.id)!;
    const out: [number, number, number, number][] = [];
    const walk = (nodes: RenderNode[], m: Affine) => {
      for (const n of nodes) {
        if (n.opacity !== undefined && n.opacity <= 0.01) continue;
        if (n.kind === "group") walk(n.children, n.transform ? (multiplyMat(m, n.transform) as Affine) : m);
        else if (n.kind === "markup") {
          const b = measure(n.markup, n.transform ? (multiplyMat(m, n.transform) as Affine) : m);
          if (b) out.push(b);
        } else if (n.attrs.fill !== "none" || n.attrs.stroke) {
          const b = measure(`<path d="${n.d}" fill="#000"/>`, m);
          if (b) out.push(b);
        }
      }
    };
    walk(renderCharacter(other.rig, actorPose(sc, other, t)), actorPlacement(other, t) as Affine);
    posed.set(other.id, out);
    return out;
  };
  // Blankets (a bed's `meta.cover`) are meant to lie over whoever sleeps there, up to the chin.
  const covers = new Set(
    Object.values(kit.furniture ?? {})
      .map((f) => (kit.characters[f.character]?.meta as { cover?: { character?: string } } | undefined)?.cover?.character)
      .filter(Boolean) as string[],
  );
  const opacityAt = (id: string, t: number) => {
    const tr = (sc.doc as { tracks?: Record<string, [number, number][]> }).tracks?.[`actors.${id}.opacity`];
    if (!tr?.length) return 1;
    let v = tr[0][1];
    for (const [k, val] of tr) if (k <= t) v = val;
    return v;
  };
  // Covered faces count only when it matters: standing still behind something for more than half a
  // second, or speaking while covered. Walking past behind a tree, a car or a post is fine.
  const coveredFor = new Map<string, number>();
  const sideOf = new Map<string, number>();
  const speaking = (id: string, t: number) => time.lines.some((l) => l.s <= t0 + t && l.e >= t0 + t && speakerId(kit, l.speaker) === id);
  const moving = (actor: (typeof sc.actors)[number], t: number) => Math.abs(actorPlacement(actor, t + 0.4)[4] - actorPlacement(actor, t - 0.4)[4]) > 6;
  // Hiding on purpose ("hide" beats, until `until` or the end of the block): a covered face is the point.
  const hides = (block.beats ?? []).filter((b) => b.do === "hide").flatMap((b) => {
    const who = (Array.isArray(b.who) ? b.who : [b.who]) as string[];
    const a = time.at(b) - t0, z = b.until ? time.at(b.until as When) - t0 : Infinity;
    return who.map((w) => ({ actor: w, t0: a, t1: z }));
  });
  const hidingAt = (id: string, t: number) => hides.some((h) => h.actor === id && h.t0 <= t && h.t1 > t);
  for (let t = 0.25; t < sc.duration; t += 0.25) {
    for (const actor of sc.actors) {
      if (!cast.has(actor.id) || opacityAt(actor.id, t) <= 0.01) continue;
      // Past the edge of the set: the posed bones (the art reaches a little further).
      if (set?.bounds) {
        const pose = actorPose(sc, actor, t);
        const m = actorPlacement(actor, t);
        const xs = actor.rig.bones.flatMap((b) => [apply(m, apply(pose.world[b.index], [0, 0]))[0], apply(m, apply(pose.world[b.index], [b.length, 0]))[0]]);
        const [x0, , x1] = set.bounds;
        // (Coming in from beyond the edge or going out past it is fine: only someone standing across it.)
        // (Wholly beyond it after an `exit`, or before coming in, is gone: out of every shot of the set.)
        const across = Math.max(...xs) > x0 && Math.min(...xs) < x1;
        const exited = (block.beats ?? []).some((b) => b.do === "exit" && (b.who === actor.id || (Array.isArray(b.who) && b.who.includes(actor.id))) && time.at(b) - t0 <= t);
        if ((Math.min(...xs) < x0 || Math.max(...xs) > x1) && (across || !exited) && !moving(actor, t))
          report(`edge:${actor.id}`, t, `${actor.id} goes past the edge of set "${block.set}" (x ${Math.round(Math.min(...xs))}…${Math.round(Math.max(...xs))}, the set spans ${x0}…${x1}): keep the action inside`);
      }
      // A face covered by something drawn in front of it.
      const anchor = actor.rig.anchors.face ? "face" : actor.rig.anchors.head ? "head" : undefined;
      if (!anchor || hidingAt(actor.id, t)) continue;
      const [fx, fy] = anchorPosition(sc, actor.id, anchor, t);
      const z = actor.def.z ?? 0;
      for (const other of sc.actors) {
        let covered = false;
        if (other === actor || cast.has(other.id) || covers.has(other.def.character) || (other.def.z ?? 0) <= z || opacityAt(other.id, t) <= 0.01) continue;
        for (const [bx0, by0, bx1, by1] of boxesAt(other, t)) {
          if (fx > bx0 && fx < bx1 && fy > by0 && fy < by1) {
            const key = `${actor.id}:${other.id}`;
            const run = (coveredFor.get(key) ?? 0) + 0.25;
            coveredFor.set(key, run);
            const talking = speaking(actor.id, t);
            if (talking || (run > 0.5 && !moving(actor, t)))
              report(`cover:${key}`, t, `${other.id} is drawn over ${actor.id}'s face${talking ? " while they speak" : ""}: move it (or what is on it) away from the face`);
            covered = true;
            break;
          }
        }
        if (!covered) coveredFor.delete(`${actor.id}:${other.id}`);
      }
      // Two characters standing nose to nose: their faces closer than what their heads reach towards
      // each other (`rig.extent`, measured from the drawing, at their posed scale) for more than half
      // a second while still — they need a step between them. Not when a beat brings them close on
      // purpose (a hug, a high five, hand in hand, a hand-over, a piggyback, a punch: its window) nor
      // sitting side by side.
      const staged = STAGED.get(sc.doc);
      for (const other of sc.actors) {
        if (other.id <= actor.id || !cast.has(other.id) || opacityAt(other.id, t) <= 0.01 || hidingAt(other.id, t)) continue;
        const oa = other.rig.anchors.face ? "face" : other.rig.anchors.head ? "head" : undefined;
        const ma = kit.cast[actor.id], mo = kit.cast[other.id];
        if (!oa || !ma?.rig || !mo?.rig) continue;
        const key = `close:${actor.id}:${other.id}`;
        const meant = staged?.pairs.some((p) => ((p.a === actor.id && p.b === other.id) || (p.a === other.id && p.b === actor.id)) && p.t0 <= t && p.t1 > t);
        const sitting = (id: string) => !!staged?.seated.some((r) => r.actor === id && r.t0 <= t && r.t1 > t);
        if (meant || (sitting(actor.id) && sitting(other.id))) {
          coveredFor.delete(key);
          continue;
        }
        const [ox, oy] = anchorPosition(sc, other.id, oa, t);
        // Nobody walks through anybody: two characters on the same ground line whose faces change
        // sides between two looks (a quarter of a second apart) crossed each other's body — one of
        // them has to go round (another depth: a mark's `y`) or stop before the other.
        {
          // (A side counts a good step away: arriving next to someone is not crossing them.)
          const pm = actorPlacement(actor, t), pn = actorPlacement(other, t), side = Math.abs(fx - ox) > 30 ? Math.sign(fx - ox) : 0;
          const was = sideOf.get(key);
          sideOf.set(key, side || was || 0);
          if (was && side && was !== side && Math.abs(pm[5] - pn[5]) < 12 && Math.abs(fy - oy) < 400)
            report(`through:${actor.id}:${other.id}`, t, `${moving(actor, t) ? actor.id : other.id} walks through ${moving(actor, t) ? other.id : actor.id}: bodies do not pass through each other — stop before them, or walk past on another depth (a mark with its own y)`);
        }
        // Each one's reach towards the other: the front of the head when facing them, else the back.
        const pa = actorPlacement(actor, t), po = actorPlacement(other, t);
        const reachTo = (m: number[], e: { front: number; back: number }, towards: number) => ((m[0] >= 0) === towards >= 0 ? e.front : e.back) * Math.hypot(m[0], m[1]);
        const need = 0.9 * (reachTo(pa, ma.rig.extent, ox - fx) + reachTo(po, mo.rig.extent, fx - ox));
        if (Math.abs(fx - ox) < need && Math.abs(fy - oy) < need && !moving(actor, t) && !moving(other, t)) {
          const run = (coveredFor.get(key) ?? 0) + 0.25;
          coveredFor.set(key, run);
          if (run > 0.5) report(key, t, `${actor.id} and ${other.id} stand too close (faces ${Math.round(Math.abs(fx - ox))} px apart, at least ${Math.round(need)}): keep a step between them — stop at a mark further away`);
        } else coveredFor.delete(key);
      }
    }
  }
  return issues;
}
