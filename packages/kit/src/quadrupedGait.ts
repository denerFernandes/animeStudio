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
  /**
   * The whole body rising in the gait's suspensions (px), `hops` times a cycle (default 1), highest
   * at `hopPhase`: a gallop's flight. The body is back on its line at the middle of each stance.
   */
  hop?: number;
  hops?: number;
  hopPhase?: number;
  /** The neck's own tilt during the gait (degrees: + lowered): a galloping horse's neck stretched forward. */
  neck?: number;
  /** The whole body tipped nose-down through the gait (degrees): a runner's level, driving topline. */
  tip?: number;
  /**
   * The tail carried out behind through the gait (degrees added to the first tail bone: the way that
   * streams it back), and how many tail bones follow it through with a lag (`tail1`…, default 1).
   */
  tailLift?: number;
  tailBones?: number;
  /**
   * A gallop's or a bound's swing, where the feet spend most of the cycle in the air. Each foot
   * follows through behind its lift-off point with the leg stretched (`kick`, a fraction of `a`), is
   * carried forward tucked, and reaches ahead of its landing point with the leg stretched (`reach`,
   * a fraction of `a`) before it paws back into the ground at the ground's speed: the extended and
   * the gathered poses of a run. Without it the feet swing as in a walk or a trot.
   */
  /**
   * The feet land tilted by this (degrees), the toe down first and the heel behind it, in line with
   * the slanting leg (a hoof at the end of a straight leg reaching forward), and straighten up over
   * the first half of the stance. The toe stays where it landed.
   */
  lean?: { fore: number; hind: number };
  flight?: {
    kick: { hind: number; fore: number };
    reach: { hind: number; fore: number };
    /**
     * When in its swing (0..1) each foot ends its follow-through and when it arrives stretched ahead
     * (default hind `[0.25, 0.8]`, fore `[0.15, 0.6]`). The front foot is carried forward folded under
     * the shoulder through the gathered suspension and unfolds into its reach at the end.
     */
    carry?: { hind?: [number, number]; fore?: [number, number] };
  };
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

/** A cubic Hermite span from (0, v0, slope m0) to (1, v1, slope m1), at u. */
const hermite = (v0: number, m0: number, v1: number, m1: number, u: number) => {
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * v1 + (u3 - u2) * m1;
};
/** A smooth curve through `pts` ([s, v], s rising), with Catmull–Rom slopes (flat at both ends), at s. */
const through = (pts: [number, number][], s: number) => {
  const n = pts.length;
  if (s <= pts[0][0]) return pts[0][1];
  if (s >= pts[n - 1][0]) return pts[n - 1][1];
  let i = 0;
  while (s > pts[i + 1][0]) i++;
  const slope = (k: number) => (k <= 0 || k >= n - 1 ? 0 : (pts[k + 1][1] - pts[k - 1][1]) / (pts[k + 1][0] - pts[k - 1][0]));
  const h = pts[i + 1][0] - pts[i][0];
  return hermite(pts[i][1], slope(i) * h, pts[i + 1][1], slope(i + 1) * h, (s - pts[i][0]) / h);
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
  // A foot that lands tilted (`lean`) straightens up over the first half of its stance.
  const lean = (fore ? g.lean?.fore : g.lean?.hind) ?? 0;
  const leanEnd = duty * 0.5;
  const landed = rolled(-lean);
  /**
   * The swing of a run (`flight`), at s in 0..1: the follow-through behind the lift-off point, the
   * tucked carry forward, the reach ahead of the landing point and the paw back into it.
   */
  const flightSwing = (s: number) => {
    const fl = g.flight!;
    const kick = (fore ? fl.kick.fore : fl.kick.hind) * a, reach = (fore ? fl.reach.fore : fl.reach.hind) * a;
    // The ground's speed in swing units: the foot leaves and meets the ground moving back with it.
    const v = (2 * a * (1 - duty)) / duty;
    // The front foot comes forward early and waits stretched ahead; the hind one trails longer.
    const [sk, sr] = (fore ? fl.carry?.fore : fl.carry?.hind) ?? (fore ? [0.15, 0.6] : [0.25, 0.8]);
    const sm = (sk + sr) / 2;
    // Lift-off: the toe at −a, the foot rolled about it; touchdown: the foot tilted about its toe at +a.
    const w0 = 1 - smooth(0, 0.3, s), w1 = smooth(0.8, 1, s);
    const ox = endRoll[0] * w0 + landed[0] * w1, oy = endRoll[1] * w0 + landed[1] * w1;
    let x: number;
    if (s <= sk) x = hermite(-a, -Math.min(v * sk, 2.5 * kick), -a - kick, 0, s / sk);
    else if (s <= sr) {
      // The front foot comes under the shoulder as the leg folds (it never trails back toward the
      // hind legs), is carried forward folded, and unfolds into its reach late (it does not wait
      // stretched out in front); the hind foot comes under the hip before it rises (the stifle
      // stays forward of the hip: the thigh never swings back past the vertical), then reaches.
      const u = (s - sk) / (sr - sk);
      x = -a - kick + (2 * a + kick + reach) * through(fore ? [[0, 0], [0.3, 0.42], [0.62, 0.66], [1, 1]] : [[0, 0], [0.3, 0.42], [0.7, 0.8], [1, 1]], u);
    }
    else x = hermite(a + reach, 0, a, -Math.min(v * (1 - sr), 2.5 * reach), (s - sr) / (1 - sr));
    // The front foot is highest folded under the chest and comes down as the leg straightens ahead;
    // the hind foot flicks up behind as the hock folds and comes through under the belly.
    const y = fore
      ? through([[0, 0], [sk, 0.25], [0.22, 0.85], [0.45, 1], [0.65, 0.85], [sr, 0.55], [(sr + 1) / 2, 0.3], [1, 0]], s)
      : through([[0, 0], [sk, 0.3], [sk + (sr - sk) * 0.35, 0.85], [sm, 1], [sr, 0.45], [1, 0]], s);
    const fold = g.fold ?? 55;
    const r = fore
      ? through([[0, roll], [sk, fold * 0.6], [0.25, fold], [0.5, fold * 0.8], [sr, -lean - 12], [1, -lean]], s)
      : through([[0, roll], [sk, 55], [sm, 35], [sr, -lean - 5], [1, -lean]], s);
    return { x: x + ox, y: oy - lift * y, rot: r };
  };
  const at = (lp: number) => {
    if (lp <= duty) {
      const x0 = a - (2 * a * lp) / duty;
      const k = lp <= rollStart ? 0 : (lp - rollStart) / (duty - rollStart);
      const deg = roll * k * k - (lean ? lean * (1 - smooth(0, leanEnd, lp)) : 0);
      const o = rolled(deg);
      return { x: x0 + o[0], y: o[1], rot: deg };
    }
    const s = (lp - duty) / (1 - duty);
    if (g.flight) return flightSwing(s);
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
  const local = [0, ...(lean ? [0.2, 0.4, 0.6, 0.8, 1].map((k) => leanEnd * k) : []), rollStart, rollStart + (duty - rollStart) / 3, rollStart + (2 * (duty - rollStart)) / 3, duty, ...(g.flight ? Array.from({ length: 15 }, (_, k) => duty + ((1 - duty) * (k + 1)) / 16) : [1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => duty + ((1 - duty) * k) / 10))];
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
  const planted = (p: K, q: K) => p.lp >= (lean ? leanEnd - 1e-9 : 0) && p.lp < rollStart + 1e-9 && q.lp <= rollStart + 1e-9 && q.lp > p.lp;
  const out = (f: (v: ReturnType<typeof at>) => number, linear: boolean) =>
    keys.map((k, i) => {
      const v = rr(f(at(k.lp)));
      return linear && i > 0 && planted(keys[i - 1], k) ? [k.t, v, "linear"] : [k.t, v];
    });
  const cx = (fore ? g.center?.fore : g.center?.hind) ?? 0;
  return { x: out((v) => v.x + cx, true), y: out((v) => v.y, true), rot: out((v) => v.rot, false) };
}

/**
 * The body's motion over the cycle (phase 0..1): the hips bone's height offset (px, + down), its
 * rotation, the body bone's own rotation and forward shift, and the parts they are made of.
 */
function bodyMotion(g: QuadrupedGait) {
  const TAU = Math.PI * 2;
  const crouch = g.crouch ?? 0;
  const hop = (p: number) => (g.hop ? g.hop * ((1 + Math.cos(TAU * (g.hops ?? 1) * (p - (g.hopPhase ?? 0)))) / 2) ** 2 : 0);
  const shPhase = g.shoulderPhase ?? g.bobPhase;
  const hipDy = (p: number) => crouch + g.bob * Math.cos(TAU * g.bobs * (p - g.bobPhase)) - hop(p);
  const shDy = (p: number) => crouch + g.bob * Math.cos(TAU * g.bobs * (p - shPhase)) - hop(p);
  const sp = g.spine;
  const arm = sp ? sp.rump + sp.chest : 1;
  // The body's tilt that puts each end at its own height (degrees, + chest down).
  const tilt = (p: number) => (sp ? (Math.asin(Math.max(-1, Math.min(1, (shDy(p) - hipDy(p)) / arm))) * 180) / Math.PI : 0);
  const pitch = (p: number) => (g.pitch ?? 0) * Math.cos(TAU * (p - (g.pitchPhase ?? 0)));
  const flex = (p: number) => (g.flex ?? 0) * Math.cos(TAU * (p - (g.flexPhase ?? 0)));
  // In a run the back arches up between the two ends (the loin rises as the spine gathers and sinks
  // as it stretches), so the hips and the shoulders stay on their own lines.
  const arch = (p: number) => (g.flight && sp ? (arm / 2) * Math.sin((flex(p) * Math.PI) / 180) : 0);
  return {
    tilt, pitch, flex,
    turns: !!(g.tip || g.pitch || g.flex || (sp && shPhase !== g.bobPhase)),
    y: (p: number) => (sp ? (hipDy(p) * sp.chest + shDy(p) * sp.rump) / arm : hipDy(p)) - arch(p),
    hipsRot: (p: number) => (g.tip ?? 0) + tilt(p) + pitch(p) - flex(p),
    bodyRot: (p: number) => 2 * flex(p),
    bodyX: (p: number) => (g.stretch ? -g.stretch * Math.cos(TAU * (p - (g.flexPhase ?? 0))) : 0),
  };
}

/** A leg for `gaitCrouch`: its root joint, its IK end at rest (the front wrist, the hind ankle) and its length. */
export interface GaitLeg { root: P; end: P; length: number }

/**
 * How far a gait must lower the body (`crouch`, px) for its legs to reach every planted position:
 * over each foot's stance, with the body where the gait puts it at that moment (bob, hop, and with
 * `pivot` — the hips and body bones' joint — its tilt, flex and stretch), the leg at most
 * `straight` (default 0.975) of its length.
 */
export function gaitCrouch(g: Omit<QuadrupedGait, "crouch">, legs: { fore: GaitLeg; hind: GaitLeg; pivot?: P }, straight = 0.975): number {
  const gait = { ...g, crouch: 0, dur: 1 } as QuadrupedGait;
  const body = bodyMotion(gait);
  const n = 16;
  const at = (tr: Tracks[string], t: number) => {
    let i = 0;
    while (i < tr.length - 2 && (tr[i + 1][0] as number) < t) i++;
    const t0 = tr[i][0] as number, t1 = tr[i + 1][0] as number;
    return (tr[i][1] as number) + ((tr[i + 1][1] as number) - (tr[i][1] as number)) * ((t - t0) / (t1 - t0 || 1));
  };
  let need = 0;
  for (const [phase, fore] of [[g.phases.hindF, false], [g.phases.hindB, false], [g.phases.foreF, true], [g.phases.foreB, true]] as const) {
    const leg = fore ? legs.fore : legs.hind;
    const f = footTracks(gait, 0, fore);
    for (let k = 0; k <= n; k++) {
      const lp = (g.duty * k) / n, p = phase + lp;
      // The root where the body's motion carries it (without the crouch).
      let root: P = [leg.root[0], leg.root[1] + body.y(p)];
      if (legs.pivot) {
        const v: P = [leg.root[0] - legs.pivot[0], leg.root[1] - legs.pivot[1]];
        const own = fore ? rot(v, body.bodyRot(p)) : v;
        const w = rot([own[0] + (fore ? body.bodyX(p) : 0), own[1]], body.hipsRot(p));
        root = [legs.pivot[0] + w[0], legs.pivot[1] + w[1] + body.y(p)];
      }
      const dx = Math.abs(leg.end[0] + at(f.x, lp) - root[0]);
      const h = leg.end[1] + at(f.y, lp) - root[1];
      need = Math.max(need, h - Math.sqrt(Math.max(0, (leg.length * straight) ** 2 - dx * dx)));
    }
  }
  return rr(need);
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
  const n = Math.max(16, g.bobs * 12, g.hop ? (g.hops ?? 1) * 12 : 0);
  const body = bodyMotion(g);
  const { tilt, pitch, flex } = body;
  t["bones.hips.y"] = loopOf(d, n, body.y);
  if (body.turns) {
    t["bones.hips.rotation"] = loopOf(d, n, body.hipsRot);
    t["bones.body.rotation"] = loopOf(d, n, body.bodyRot);
  }
  if (g.stretch) t["bones.body.x"] = loopOf(d, n, body.bodyX);
  // The neck carries the nod and keeps the head steadier than the body (half the body's tilt back).
  const nod = (p: number) => g.nod * Math.cos(TAU * g.nods * (p - g.nodPhase));
  t["bones.neck.rotation"] = loopOf(d, n, (p) => (g.neck ?? 0) + nod(p) - 0.5 * (tilt(p) + pitch(p) + flex(p)));
  t["bones.head.rotation"] = loopOf(d, n, (p) => -0.4 * nod(p - 0.08));
  // The tail follows the hips through, a little behind them.
  for (let k = 0; k < (g.tailBones ?? 1); k++) {
    t[`bones.tail${k + 1}.rotation`] = loopOf(d, n, (p) => (k ? 0 : g.tailLift ?? 0) + (g.tail / (k + 1)) * Math.sin(TAU * g.bobs * (p - g.bobPhase - 0.12 * (k + 1))));
  }
  return { duration: d, loop: true, stride: rr((2 * g.a) / g.duty), tracks: t };
}
