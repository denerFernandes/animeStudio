export type EasingName =
  | "linear"
  | "step"
  | "hold"
  | "easeIn"
  | "easeOut"
  | "easeInOut"
  | "sineIn"
  | "sineOut"
  | "sineInOut"
  | "backIn"
  | "backOut"
  | "backInOut"
  | "elasticOut"
  | "bounceOut";

/**
 * A second-order spring (`{ spring: { damping?, response? } }`): the motion of a mass on a damped
 * spring pulled from the start value to the end value (the step response of
 * y + k1·y′ + k2·y″ = x + k3·x′, after t3ssel8r's "procedural animation" filter), settling by the end
 * of the segment. `damping` (ζ, default 0.5): 1 arrives without overshooting, lower overshoots and
 * bounces more, higher creeps in. `response` (r, default 0): how it sets off — 0 eases out of the
 * start, above 1 overshoots at once, below 0 first goes the other way (anticipation).
 */
export interface SpringEase {
  spring: { damping?: number; response?: number };
}

/** An easing name, CSS-style cubic-bezier control points `[x1, y1, x2, y2]`, or a spring. */
export type Ease = EasingName | [number, number, number, number] | SpringEase;

export const EASING_NAMES: EasingName[] = [
  "linear",
  "step",
  "hold",
  "easeIn",
  "easeOut",
  "easeInOut",
  "sineIn",
  "sineOut",
  "sineInOut",
  "backIn",
  "backOut",
  "backInOut",
  "elasticOut",
  "bounceOut",
];

const BACK = 1.70158;

function bounceOut(t: number): number {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
  if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
  return n1 * (t -= 2.625 / d1) * t + 0.984375;
}

const named: Record<EasingName, (t: number) => number> = {
  linear: (t) => t,
  step: (t) => (t >= 1 ? 1 : 0),
  // On a key, `hold` shapes the segment after it (the key's value is held until the next key, which
  // snaps in; see `sampleTrack`). Used alone as the ease of one move, it holds the start to the end.
  hold: (t) => (t >= 1 ? 1 : 0),
  easeIn: (t) => t * t * t,
  easeOut: (t) => 1 - Math.pow(1 - t, 3),
  easeInOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  sineIn: (t) => 1 - Math.cos((t * Math.PI) / 2),
  sineOut: (t) => Math.sin((t * Math.PI) / 2),
  sineInOut: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  backIn: (t) => (BACK + 1) * t * t * t - BACK * t * t,
  backOut: (t) => 1 + (BACK + 1) * Math.pow(t - 1, 3) + BACK * Math.pow(t - 1, 2),
  backInOut: (t) => {
    const c2 = BACK * 1.525;
    return t < 0.5
      ? (Math.pow(2 * t, 2) * ((c2 + 1) * 2 * t - c2)) / 2
      : (Math.pow(2 * t - 2, 2) * ((c2 + 1) * (t * 2 - 2) + c2) + 2) / 2;
  },
  elasticOut: (t) => {
    if (t === 0 || t === 1) return t;
    const c4 = (2 * Math.PI) / 3;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  },
  bounceOut,
};

/** Solves a CSS cubic-bezier timing function (Newton-Raphson with bisection fallback). */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const e = sx(t) - x;
      if (Math.abs(e) < 1e-6) return sy(t);
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    let lo = 0;
    let hi = 1;
    t = x;
    for (let i = 0; i < 30; i++) {
      const v = sx(t);
      if (Math.abs(v - x) < 1e-6) break;
      if (v < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return sy(t);
  };
}

const bezierCache = new Map<string, (t: number) => number>();

/**
 * The normalised step response of a second-order spring over a segment (0 → 1 on [0, 1]). Its natural
 * frequency is chosen so that the envelope has fallen to 1% at the end; the 1% left is taken out by
 * the end (· u⁴), so the segment lands exactly on its value.
 */
export function springEasing(damping = 0.5, response = 0): (t: number) => number {
  const z = Math.min(4, Math.max(0.05, damping)), r = response;
  // e^{−ζωT} = 1% at T = 1 (an overdamped spring: its slow root −ω(ζ − √(ζ²−1)) instead).
  const slow = z > 1 ? z - Math.sqrt(z * z - 1) : z;
  const w = Math.log(100) / slow;
  const v0 = r * z * w; // y′(0⁺) = k3 / k2 = r·ζ·ω
  let err: (u: number) => number; // y − 1, from −1 at 0
  if (z < 1 - 1e-6) {
    const wd = w * Math.sqrt(1 - z * z), b = (v0 - z * w) / wd;
    err = (u) => Math.exp(-z * w * u) * (-Math.cos(wd * u) + b * Math.sin(wd * u));
  } else if (z <= 1 + 1e-6) {
    const b = v0 - w;
    err = (u) => (-1 + b * u) * Math.exp(-w * u);
  } else {
    const q = Math.sqrt(z * z - 1), s1 = -w * (z - q), s2 = -w * (z + q);
    const c1 = (v0 + s2) / (s1 - s2), c2 = -1 - c1;
    err = (u) => c1 * Math.exp(s1 * u) + c2 * Math.exp(s2 * u);
  }
  const end = err(1);
  return (u) => (u <= 0 ? 0 : u >= 1 ? 1 : 1 + err(u) - end * u * u * u * u);
}

export function getEasing(ease: Ease | undefined): (t: number) => number {
  if (ease === undefined) return named.linear;
  if (typeof ease === "string") return named[ease] ?? named.linear;
  if (!Array.isArray(ease)) {
    const key = `spring:${ease.spring.damping ?? 0.5},${ease.spring.response ?? 0}`;
    let fn = bezierCache.get(key);
    if (!fn) bezierCache.set(key, (fn = springEasing(ease.spring.damping, ease.spring.response)));
    return fn;
  }
  const key = ease.join(",");
  let fn = bezierCache.get(key);
  if (!fn) {
    fn = cubicBezier(ease[0], ease[1], ease[2], ease[3]);
    bezierCache.set(key, fn);
  }
  return fn;
}
