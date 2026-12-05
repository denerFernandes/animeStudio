/**
 * A structural check of Lottie JSON: the top-level fields, every layer's type and timing, unique
 * indices and existing parents (without cycles), transforms, shape items, keyframes in time order
 * with values of a constant size, image layers pointing at assets. It catches what makes players
 * fail or draw nothing; it does not render.
 */
export interface LottieIssue {
  path: string;
  message: string;
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function validateLottie(input: unknown): LottieIssue[] {
  const issues: LottieIssue[] = [];
  const bad = (path: string, message: string) => issues.push({ path, message });
  if (!isObj(input)) return [{ path: "", message: "not an object" }];
  const a = input;
  if (typeof a.v !== "string") bad("v", "version string missing");
  for (const k of ["fr", "ip", "op", "w", "h"]) if (!isNum(a[k])) bad(k, "number missing");
  if (isNum(a.fr) && a.fr <= 0) bad("fr", "frame rate must be positive");
  if (isNum(a.ip) && isNum(a.op) && a.op <= a.ip) bad("op", "out point must be after the in point");
  if (!Array.isArray(a.layers)) {
    bad("layers", "array missing");
    return issues;
  }
  const assets = new Map<string, Record<string, unknown>>();
  if (a.assets !== undefined && !Array.isArray(a.assets)) bad("assets", "must be an array");
  for (const [i, asset] of ((a.assets as unknown[]) ?? []).entries()) {
    if (!isObj(asset) || typeof asset.id !== "string") {
      bad(`assets[${i}]`, "asset needs an id");
      continue;
    }
    if (typeof asset.p === "string" && !(isNum(asset.w) && isNum(asset.h))) bad(`assets[${i}]`, "image asset needs w and h");
    assets.set(asset.id, asset);
  }

  const checkLayers = (layers: unknown[], path: string) => {
    const inds = new Map<number, Record<string, unknown>>();
    layers.forEach((l, i) => {
      const p = `${path}[${i}]`;
      if (!isObj(l)) return bad(p, "layer is not an object");
      if (![0, 1, 2, 3, 4, 5].includes(l.ty as number)) bad(`${p}.ty`, `unsupported layer type ${String(l.ty)}`);
      if (!isNum(l.ind)) bad(`${p}.ind`, "index missing");
      else if (inds.has(l.ind)) bad(`${p}.ind`, `duplicate index ${l.ind}`);
      else inds.set(l.ind, l);
      for (const k of ["ip", "op", "st"]) if (!isNum(l[k])) bad(`${p}.${k}`, "number missing");
      if (isNum(l.ip) && isNum(l.op) && l.op <= l.ip) bad(`${p}.op`, "out point must be after the in point");
      checkTransform(l.ks, `${p}.ks`);
      if (l.ty === 4) {
        if (!Array.isArray(l.shapes)) bad(`${p}.shapes`, "shape layer needs shapes");
        else checkShapes(l.shapes, `${p}.shapes`);
      }
      if (l.ty === 2 && !assets.has(l.refId as string)) bad(`${p}.refId`, `no asset "${String(l.refId)}"`);
      if (l.ty === 1 && !(typeof l.sc === "string" && isNum(l.sw) && isNum(l.sh))) bad(p, "solid layer needs sc, sw and sh");
      if (l.ty === 0) {
        const asset = assets.get(l.refId as string);
        if (!asset || !Array.isArray(asset.layers)) bad(`${p}.refId`, "precomposition asset missing");
      }
    });
    // Parents exist and never loop.
    for (const [ind, l] of inds) {
      const seen = new Set([ind]);
      let cur = l;
      while (cur.parent !== undefined) {
        const parent = inds.get(cur.parent as number);
        if (!parent) {
          bad(`${path}[${layers.indexOf(cur)}].parent`, `no layer with index ${String(cur.parent)}`);
          break;
        }
        if (seen.has(parent.ind as number)) {
          bad(`${path}[${layers.indexOf(l)}].parent`, "parenting cycle");
          break;
        }
        seen.add(parent.ind as number);
        cur = parent;
      }
    }
  };

  const checkProperty = (prop: unknown, path: string, kind: "number" | "vector" | "shape" | "gradient") => {
    if (!isObj(prop)) return bad(path, "property missing");
    if (prop.a === 1) {
      if (!Array.isArray(prop.k) || prop.k.length === 0) return bad(path, "animated property needs keyframes");
      let lastT = -Infinity;
      let size: string | undefined;
      const keys = prop.k as unknown[];
      keys.forEach((kf, i) => {
        if (!isObj(kf) || !isNum(kf.t)) return bad(`${path}.k[${i}]`, "keyframe needs a time");
        if (kf.t < lastT) bad(`${path}.k[${i}].t`, "keyframes out of time order");
        lastT = kf.t;
        if (kf.s === undefined) {
          if (i !== keys.length - 1) bad(`${path}.k[${i}]`, "keyframe needs a value");
          return;
        }
        if (!Array.isArray(kf.s)) return bad(`${path}.k[${i}].s`, "value must be an array");
        if (kind === "shape") (kf.s as unknown[]).forEach((b, j) => checkBezier(b, `${path}.k[${i}].s[${j}]`));
        else if (!(kf.s as unknown[]).every(isNum)) bad(`${path}.k[${i}].s`, "values must be numbers");
        const n = kind === "shape" ? JSON.stringify((kf.s as { v: unknown[] }[]).map((b) => b?.v?.length)) : String((kf.s as unknown[]).length);
        if (size !== undefined && size !== n) bad(`${path}.k[${i}].s`, "value size changes between keyframes");
        size = n;
        if (i < keys.length - 1 && kf.h !== 1 && !(isObj(kf.i) && isObj(kf.o))) bad(`${path}.k[${i}]`, "keyframe needs in/out easing (i, o) or h: 1");
      });
    } else if (prop.a === 0 || prop.a === undefined) {
      if (kind === "number" && !isNum(prop.k)) bad(path, "number expected");
      if ((kind === "vector" || kind === "gradient") && !(Array.isArray(prop.k) && prop.k.every(isNum))) bad(path, "number array expected");
      if (kind === "shape") checkBezier(prop.k, path);
    } else bad(`${path}.a`, "a must be 0 or 1");
  };

  const checkBezier = (b: unknown, path: string) => {
    if (!isObj(b) || !Array.isArray(b.v) || !Array.isArray(b.i) || !Array.isArray(b.o)) return bad(path, "bezier needs v, i and o");
    if (b.v.length !== b.i.length || b.v.length !== b.o.length) bad(path, "v, i and o must have the same length");
    for (const pts of [b.v, b.i, b.o] as unknown[][]) if (!pts.every((p) => Array.isArray(p) && p.length === 2 && p.every(isNum))) return bad(path, "points must be [x, y] numbers");
  };

  const checkTransform = (ks: unknown, path: string, shape = false) => {
    if (!isObj(ks)) return bad(path, "transform missing");
    for (const k of ["p", "s"]) if (ks[k] !== undefined) checkProperty(ks[k], `${path}.${k}`, "vector");
    if (ks.a !== undefined) checkProperty(ks.a, `${path}.a`, "vector");
    for (const k of ["r", "o", "sk", "sa"]) if (ks[k] !== undefined) checkProperty(ks[k], `${path}.${k}`, "number");
    if (!shape && ks.p === undefined) bad(`${path}.p`, "position missing");
  };

  const checkShapes = (shapes: unknown[], path: string) => {
    shapes.forEach((s, i) => {
      const p = `${path}[${i}]`;
      if (!isObj(s)) return bad(p, "shape is not an object");
      switch (s.ty) {
        case "gr":
          if (!Array.isArray(s.it)) return bad(`${p}.it`, "group needs items");
          checkShapes(s.it, `${p}.it`);
          if ((s.it as Record<string, unknown>[]).at(-1)?.ty !== "tr") bad(`${p}.it`, "a group's last item must be its transform (tr)");
          break;
        case "sh":
          checkProperty(s.ks, `${p}.ks`, "shape");
          break;
        case "fl":
          checkProperty(s.c, `${p}.c`, "vector");
          checkProperty(s.o, `${p}.o`, "number");
          break;
        case "st":
          checkProperty(s.c, `${p}.c`, "vector");
          checkProperty(s.o, `${p}.o`, "number");
          checkProperty(s.w, `${p}.w`, "number");
          break;
        case "gf":
          checkProperty(s.s, `${p}.s`, "vector");
          checkProperty(s.e, `${p}.e`, "vector");
          checkProperty(s.o, `${p}.o`, "number");
          if (!isObj(s.g) || !isNum(s.g.p)) bad(`${p}.g`, "gradient needs a stop count");
          else checkProperty(s.g.k, `${p}.g.k`, "gradient");
          break;
        case "tr":
          checkTransform(s, p, true);
          break;
        case "el":
        case "rc":
        case "sr":
        case "tm":
        case "rd":
        case "gs":
        case "mm":
        case "rp":
          break;
        default:
          bad(`${p}.ty`, `unknown shape type ${String(s.ty)}`);
      }
    });
  };

  checkLayers(a.layers, "layers");
  for (const [i, asset] of ((a.assets as unknown[]) ?? []).entries()) {
    if (isObj(asset) && Array.isArray(asset.layers)) checkLayers(asset.layers, `assets[${i}].layers`);
  }
  return issues;
}
