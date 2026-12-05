/**
 * Quadruped gaits (`quadrupedGait`): four feet each on its own phase, planted feet fixed on the
 * ground while the body travels over them, and the body moving as two offset bouncing balls (the
 * shoulders with the front legs, the hips with the hind legs), the head a third ball lagging the
 * shoulders and the tail following the hips through.
 */
import { rr } from "./critter";
import type { P, Tracks } from "./rig";

/**
 * A quadruped's gait: each foot planted for `duty` of the cycle (gliding back from +a to −a at the
 * body's speed: no sliding), touching down at its own phase. Hind feet are the `footF` / `footB`
 * IK chains, front feet `handF` / `handB` (F: the near side).
 */
export interface QuadrupedGait {
  /** One cycle (s). */
  dur: number;
  /** Half the planted foot's travel (px). */
  a: number;
  /** The fraction of the cycle each foot is planted (a walk ~0.65, a trot ~0.42, a gallop ~0.3). */
  duty: number;
  /** Touchdown phase of each foot (fraction of the cycle). */
  phases: { hindF: number; hindB: number; foreF: number; foreB: number };
  /** How high the swinging hind and front feet rise (px). */
  lift: { hind: number; fore: number };
  /** Up-and-down of the hips (px, half the range), how many bobs a cycle, and the phase of their lowest point. */
  bob: number;
  bobs: number;
  bobPhase: number;
  /**
   * The phase of the shoulders' lowest point: the second bouncing ball (default `bobPhase`: the
   * body bobs level). It takes effect with `spine`.
   */
  shoulderPhase?: number;
  /**
   * The spine's arms (px): from the hips bone's joint (the loin) back to the hip joint and forward
   * to the shoulders. With them the hips and the shoulders bob separately: the body tilts about
   * the loin so each end moves on its own phase.
   */
  spine?: { rump: number; chest: number };
  /** The body rocking nose-down/rump-down once a cycle (degrees, a gallop's seesaw) and its phase (nose lowest). */
  pitch?: number;
  pitchPhase?: number;
  /** The spine flexing (degrees: + arched, gathered) once a cycle and the phase it is most arched. */
  flex?: number;
  flexPhase?: number;
  /** The spine stretching (px: the chest moving forward of the hips) when least arched, squashing when most arched. */
  stretch?: number;
  /** The head nodding (degrees), nods a cycle, and the phase it is lowest. */
  nod: number;
  nods: number;
  nodPhase: number;
  /** The tail swinging (degrees), following the hips through. */
  tail: number;
  /** Hips and shoulders lowered (px): a stalk, a gallop's reach. */
  crouch?: number;
  /** The front paw curling back in the swing (degrees). */
  fold?: number;
  /** The swinging front foot reaches this fraction of `a` past its landing point (then paws back into it). */
  reach?: number;
  /** Paw length (px): the paw rolls about its toes before lifting (used when `toe` is not given). */
  paw?: number;
  /**
   * From each IK target (the front wrist, the hind ankle) to the tip of its toe on the ground, at
   * rest (px): the foot rolls about that toe at the end of the stance, so the toe stays put while
   * the heel lifts.
   */
  toe?: { fore: P; hind: P };
  /**
   * Where under the body each pair of feet travels (px, added to their x offsets): the middle of the
   * stance moved from the rest position (a hind foot standing behind the hip joint strides on both
   * sides of it). Default 0.
   */
  center?: { fore: number; hind: number };
  /** The neck's own tilt during the gait (degrees: + lowered). */
  neck?: number;
}

const wrap1 = (p: number) => ((p % 1) + 1) % 1;
const rt = (t: number) => Math.round(t * 1e4) / 1e4;
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const rot = (v: P, deg: number): P => {
  const a = (deg * Math.PI) / 180;
  return [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];
};

/**
 * One foot's tracks over a cycle (`x`, `y` IK offsets and the foot's rotation), from its touchdown
 * phase: planted from +a back to −a (linear: the ground's speed), rolling about its toe at the end
 * (the toe fixed, the heel lifting), then the swing — lifted (the front foot folded back at the
 * wrist, `fold`), carried forward, reaching past its landing point (`reach`) and set down. Keys are
 * sampled from the curve, wrapped round the loop, with seam keys at 0 and the cycle's end.
 */
function footTracks(g: QuadrupedGait, phase: number, fore: boolean): { x: Tracks[string]; y: Tracks[string]; rot: Tracks[string] } {
  const d = g.dur, a = g.a, duty = g.duty;
  const lift = fore ? g.lift.fore : g.lift.hind;
  const toe: P = (fore ? g.toe?.fore : g.toe?.hind) ?? [g.paw ?? a * 0.4, 0];
  const rollStart = duty * 0.8;
  const roll = fore ? 22 : 30;
  // The IK target's offset when the foot has turned by `deg` about its toe.
  const rolled = (deg: number): P => {
    const r = rot([-toe[0], -toe[1]], deg);
    return [toe[0] + r[0], toe[1] + r[1]];
  };
  const endRoll = rolled(roll);
  const at = (lp: number) => {
    if (lp <= duty) {
      const x0 = a - (2 * a * lp) / duty;
      const k = lp <= rollStart ? 0 : (lp - rollStart) / (duty - rollStart);
      const deg = roll * k * k;
      const o = rolled(deg);
      return { x: x0 + o[0], y: o[1], rot: deg };
    }
    const s = (lp - duty) / (1 - duty);
    // From the rolled foot at lift-off to the flat foot at touchdown.
    const x0 = -a + endRoll[0] * (1 - smooth(0, 0.5, s));
    const y0 = endRoll[1] * (1 - smooth(0, 0.4, s));
    if (fore) {
      const fold = g.fold ?? 55;
      const e = smooth(0.1, 0.9, s);
      const reach = (g.reach ?? 0.1) * a * Math.sin(Math.PI * Math.min(1, s / 0.92)) ** 2 * smooth(0.3, 0.8, s);
      const r = s < 0.72 ? roll * (1 - smooth(0, 0.2, s)) + fold * Math.sin((Math.PI * s) / 0.72) ** 0.8 : -8 * Math.sin((Math.PI * (s - 0.72)) / 0.28);
      return { x: x0 + (a - x0) * e + reach, y: y0 - lift * Math.sin(Math.PI * s ** 0.85), rot: r };
    }
    const e = smooth(0.05, 0.95, s);
    const r = s < 0.25 ? roll + (38 - roll) * Math.sin((Math.PI * s) / 0.5) : 38 * (1 - smooth(0.25, 0.85, s)) - 5 * Math.sin(Math.PI * smooth(0.6, 1, s));
    return { x: x0 + (a - x0) * e, y: y0 - lift * Math.sin(Math.PI * s) ** 1.1, rot: r };
  };
  // Local phases of the keys: touchdown, the start of the roll, two roll keys, lift-off, then the swing.
  const local = [0, rollStart, rollStart + (duty - rollStart) / 3, rollStart + (2 * (duty - rollStart)) / 3, duty, ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => duty + ((1 - duty) * k) / 10)];
  type K = { t: number; lp: number };
  const keys: K[] = local.map((lp) => {
    const t = rt(wrap1(lp + phase) * d);
    return { lp, t: t >= rt(d) ? 0 : t };
  });
  const seamLp = wrap1(-phase);
  if (!keys.some((k) => k.t === 0 || k.t === rt(d))) keys.push({ lp: seamLp, t: 0 });
  keys.sort((p, q) => p.t - q.t);
  if (keys[0].t !== 0) keys.unshift({ lp: seamLp, t: 0 });
  keys.push({ lp: keys[0].lp, t: rt(d) });
  const planted = (p: K, q: K) => p.lp >= 0 && p.lp < rollStart + 1e-9 && q.lp <= rollStart + 1e-9 && q.lp > p.lp;
  const out = (f: (v: ReturnType<typeof at>) => number, linear: boolean) =>
    keys.map((k, i) => {
      const v = rr(f(at(k.lp)));
      return linear && i > 0 && planted(keys[i - 1], k) ? [k.t, v, "linear"] : [k.t, v];
    });
  const cx = (fore ? g.center?.fore : g.center?.hind) ?? 0;
  return { x: out((v) => v.x + cx, true), y: out((v) => v.y, true), rot: out((v) => v.rot, false) };
}

/** A smooth loop of `f(phase)` sampled `n` times a cycle (with equal seam keys). */
function loopOf(d: number, n: number, f: (p: number) => number): Tracks[string] {
  const keys: (number | string)[][] = [];
  for (let k = 0; k < n; k++) keys.push([rt((k / n) * d), rr(f(k / n))]);
  keys.push([rt(d), keys[0][1]]);
  return keys;
}

/**
 * A quadruped locomotion clip from a gait: the four feet (IK offsets and foot rotations), the hips
 * and shoulders bobbing as two offset balls (with `spine`), the gallop's seesaw, spine flex and
 * stretch, the head's nod lagging the shoulders and the tail following the hips. `stride` is the
 * body's travel per cycle (2a ÷ duty: the planted feet's speed × the cycle), what `walkTo` and the
 * director match the actor's speed to.
 */
export function quadrupedGait(g: QuadrupedGait): { duration: number; loop: boolean; stride: number; tracks: Tracks } {
  const d = g.dur, TAU = Math.PI * 2;
  const t: Tracks = {};
  const feet: [string, number, boolean][] = [["footF", g.phases.hindF, false], ["footB", g.phases.hindB, false], ["handF", g.phases.foreF, true], ["handB", g.phases.foreB, true]];
  for (const [chain, ph, fore] of feet) {
    const f = footTracks(g, ph, fore);
    t[`ik.${chain}.x`] = f.x;
    t[`ik.${chain}.y`] = f.y;
    t[`bones.${chain}.rotation`] = f.rot;
  }
  const crouch = g.crouch ?? 0;
  const n = Math.max(16, g.bobs * 12);
  const hipDy = (p: number) => crouch + g.bob * Math.cos(TAU * g.bobs * (p - g.bobPhase));
  const shPhase = g.shoulderPhase ?? g.bobPhase;
  const shDy = (p: number) => crouch + g.bob * Math.cos(TAU * g.bobs * (p - shPhase));
  const sp = g.spine;
  const arm = sp ? sp.rump + sp.chest : 1;
  // The body's tilt that puts each end at its own height (degrees, + chest down).
  const tilt = (p: number) => (sp ? (Math.asin(Math.max(-1, Math.min(1, (shDy(p) - hipDy(p)) / arm))) * 180) / Math.PI : 0);
  t["bones.hips.y"] = loopOf(d, n, (p) => (sp ? (hipDy(p) * sp.chest + shDy(p) * sp.rump) / arm : hipDy(p)));
  const pitch = (p: number) => (g.pitch ?? 0) * Math.cos(TAU * (p - (g.pitchPhase ?? 0)));
  const flex = (p: number) => (g.flex ?? 0) * Math.cos(TAU * (p - (g.flexPhase ?? 0)));
  if (g.pitch || g.flex || (sp && shPhase !== g.bobPhase)) {
    t["bones.hips.rotation"] = loopOf(d, n, (p) => tilt(p) + pitch(p) - flex(p));
    t["bones.body.rotation"] = loopOf(d, n, (p) => 2 * flex(p));
  }
  if (g.stretch) t["bones.body.x"] = loopOf(d, n, (p) => -(g.stretch ?? 0) * Math.cos(TAU * (p - (g.flexPhase ?? 0))));
  // The neck carries the nod and keeps the head steadier than the body (half the body's tilt back).
  const nod = (p: number) => g.nod * Math.cos(TAU * g.nods * (p - g.nodPhase));
  t["bones.neck.rotation"] = loopOf(d, n, (p) => (g.neck ?? 0) + nod(p) - 0.5 * (tilt(p) + pitch(p) + flex(p)));
  t["bones.head.rotation"] = loopOf(d, n, (p) => -0.4 * nod(p - 0.08));
  // The tail follows the hips through, a little behind them.
  t["bones.tail1.rotation"] = loopOf(d, n, (p) => g.tail * Math.sin(TAU * g.bobs * (p - g.bobPhase - 0.12)));
  return { duration: d, loop: true, stride: rr((2 * g.a) / g.duty), tracks: t };
}
