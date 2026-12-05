/**
 * The subset of the Lottie (bodymovin) JSON format this package writes. Field names are Lottie's
 * own (short keys); see https://lottiefiles.github.io/lottie-docs/ for the full format.
 */

/** A keyframe: time `t` (frames), start value `s`; `h: 1` holds the value until the next keyframe. */
export interface LottieKeyframe {
  t: number;
  s: number[] | LottieBezier[];
  h?: 1;
  i?: { x: number[]; y: number[] };
  o?: { x: number[]; y: number[] };
}

/** A property: static (`a: 0`, `k` the value) or animated (`a: 1`, `k` keyframes). */
export type LottieProperty<T = number[]> = { a: 0; k: T } | { a: 1; k: LottieKeyframe[] };

/** One sub-path: vertices `v`, in / out tangents relative to each vertex, closed `c`. */
export interface LottieBezier {
  c: boolean;
  v: [number, number][];
  i: [number, number][];
  o: [number, number][];
}

export interface LottieTransform {
  a: LottieProperty;
  p: LottieProperty;
  s: LottieProperty;
  r: LottieProperty<number>;
  o: LottieProperty<number>;
  sk?: LottieProperty<number>;
  sa?: LottieProperty<number>;
}

export type LottieShape =
  | { ty: "gr"; nm?: string; it: LottieShape[] }
  | { ty: "sh"; nm?: string; ks: LottieProperty<LottieBezier> }
  | { ty: "fl"; nm?: string; c: LottieProperty; o: LottieProperty<number>; r: 1 | 2 }
  | {
      ty: "gf";
      nm?: string;
      o: LottieProperty<number>;
      r: 1 | 2;
      t: 1 | 2;
      s: LottieProperty;
      e: LottieProperty;
      g: { p: number; k: LottieProperty };
    }
  | {
      ty: "st";
      nm?: string;
      c: LottieProperty;
      o: LottieProperty<number>;
      w: LottieProperty<number>;
      lc: 1 | 2 | 3;
      lj: 1 | 2 | 3;
      ml: number;
      d?: { n: "d" | "g" | "o"; nm: string; v: LottieProperty<number> }[];
    }
  | ({ ty: "tr"; nm?: string } & LottieTransform);

export interface LottieLayerBase {
  ddd: 0;
  ind: number;
  nm: string;
  parent?: number;
  ks: LottieTransform;
  ip: number;
  op: number;
  st: number;
  sr: 1;
  ao: 0;
  bm: 0;
}

export type LottieLayer =
  | (LottieLayerBase & { ty: 3 })
  | (LottieLayerBase & { ty: 4; shapes: LottieShape[] })
  | (LottieLayerBase & { ty: 2; refId: string })
  | (LottieLayerBase & { ty: 1; sc: string; sw: number; sh: number });

export interface LottieAsset {
  id: string;
  w: number;
  h: number;
  u: string;
  p: string;
  e: 1;
}

export interface LottieAnimation {
  v: string;
  fr: number;
  ip: number;
  op: number;
  w: number;
  h: number;
  nm: string;
  ddd: 0;
  assets: LottieAsset[];
  layers: LottieLayer[];
  meta?: { g: string };
}
