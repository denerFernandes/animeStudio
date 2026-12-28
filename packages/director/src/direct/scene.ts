/**
 * One block = one continuous scene: the `BlockScene` state, its basic helpers, and the method groups
 * of the other `direct/` modules installed on it.
 */
import type { Rig3dValues, Rig } from "@anime-studio/core";
import type { Beat, SetDef, Block, Kit, Issue, When, Animation, CastMember, Place, Mark } from "../types";
import { type Action, type Key, type Walk, type PropState, r3, SLOT } from "./shared";
import type { Timeline } from "./timeline";
import { closest } from "./vocabulary";
import * as cast from "./cast";
import * as motion from "./motion";
import * as props from "./props";
import * as graphics from "./graphics";
import * as propsInHand from "./props-in-hand";
import * as arms from "./arms";
import * as beat from "./beat";
import * as fixtures from "./fixtures";
import * as lighting from "./lighting";
import * as throws from "./throws";
import * as propLayers from "./prop-layers";
import * as riding from "./riding";
import * as handHolding from "./hand-holding";
import * as gestures from "./gestures";
import * as contact from "./contact";
import * as hiding from "./hiding";
import * as doors from "./doors";
import * as flight from "./flight";
import * as furniture from "./furniture";
import * as sitting from "./sitting";
import * as lying from "./lying";
import * as camera from "./camera";
import * as dialogue from "./dialogue";
import * as timing from "./timing";
import * as life from "./life";
import * as build from "./build";

export class BlockScene {
  readonly actors: Record<string, unknown>[] = [];
  readonly props: Record<string, unknown>[] = [];
  readonly script: Action[] = [];
  readonly tracks: Record<string, Key[]> = {};
  walks: Walk[] = [];
  x0: Record<string, number> = {};
  facing0: Record<string, boolean> = {};
  propKinds = new Map<string, string>();
  /** The drawings back to the old view after a turn around (dropped if a new view follows). */
  turnBack = new Set<Action>();
  busy: { actor: string; t0: number; t1: number }[] = [];
  /** Views taken, by time (`back`: turning back after lying down, dropped if a new view comes first). */
  views: { actor: string; t: number; view: string; back?: boolean }[] = [];
  holds: { actor: string; t0: number; t1: number }[] = [];
  /** 2.5D rigs: the pose set in 3D (sitting), what the arms rest at, props hung on the body. */
  pose3d = new Map<string, Rig3dValues>();
  restArms = new Map<string, Rig3dValues>();
  hung = new Map<string, { actor: string; fit: Record<string, string | number> }>();
  lastHang = new Map<string, Record<string, string | number>>();
  /** Limb angles set per actor and channel — [when it is reached, value, when it starts]: the next one goes the short way. */
  angles = new Map<string, [number, number, number][]>();
  /** When an arm is moved by a beat (automatic gestures keep out of the way). */
  armBusy: { actor: string; side: string; t0: number; t1: number }[] = [];
  /** Which hand holds a prop ("F" near / "B" far): it keeps holding when the holder turns round. */
  handOf = new Map<string, "F" | "B">();
  /** The hand holding each prop over time (a turn round swaps it), so a later grab finds the right one. */
  handLog = new Map<string, [number, "F" | "B"][]>();
  /** Grabs back into the holding hand at a later moment: their anchor is settled when the block is built. */
  regrabs: { action: Action; prop: string; t: number; actor?: string }[] = [];
  /** Hand-in-hand clips (and their busy windows) that last until the hands let go. */
  holdClips: { actor: string; t0: number; clip: Action; busy: { actor: string; t0: number; t1: number } }[] = [];
  /** `enter` beats staged as the cast entry's entrance (the first per actor), per actor. */
  placedEnters = new Map<Beat, Set<string>>();
  /** What a held prop is doing: fitted to the body (its fit, the hand's 3D target) until a moment. */
  inUse = new Map<string, { actor: string; fit?: Record<string, unknown>[]; target?: [number, number, number]; until: number }>();
  /** Who holds whose hand (a on the left), so a new hold extends the chain instead of breaking it. */
  /** Hands held: `a`'s near hand in `b`'s far one. `beside`: side by side in depth (`a` the farther one), `linked` arm in arm. */
  handPairs: { a: string; b: string; t0: number; t1: number; beside?: boolean; linked?: boolean; busy?: { t1: number }[] }[] = [];
  faces: { actor: string; t: number }[] = [];
  /** When each actor started crossing to the far ground (smaller from then on). */
  crossed = new Map<string, number>();
  /** Front-view gestures waiting for the posed face positions (resolved at the end of the build). */
  pendingGestures: { actor: string; clip: string; at: number; until: number }[] = [];
  /** Props that fall out of a hand: their keys, from where the hand is then (known once the block is staged). */
  pendingFalls: { prop: string; at: number; keys: Record<"x" | "y" | "rotation", [Key, Key]> }[] = [];
  /** IK reach targets set by the staging, per actor and chain (to come back to after a gesture). */
  reachLog: { actor: string; chain: string; t: number; target: unknown }[] = [];
  /** Riding: who is on which vehicle, and when. */
  rides: { rider: string; vehicle: string; t0: number; t1: number }[] = [];
  /** Block vehicles (id → kind, scale) and the ones lying on their side. */
  vehicleOf = new Map<string, { kind: string; scale: number }>();
  fallen = new Set<string>();
  /** Block furniture (id → kind, scale). */
  furnitureOf = new Map<string, { kind: string; scale: number; y: number; cover?: string }>();
  /** Sitting / lying (on furniture or the ground) and lying after a fall, until they get up. */
  rests: { actor: string; kind: "sit" | "lie" | "fallen"; on: string | null; t0: number; t1: number; y?: number; front?: boolean; tuck?: boolean; sleep?: boolean; /** When they fell asleep and when they woke. */ slept?: number; woke?: number; hipY?: number; seatX?: number; seatFront?: boolean; /** Which seat of the place they are on (0: the first). */ seat?: number; /** Lying back from a seat on the ground or in the set: where they sat, and stand up again (x). */ stand?: number; clip?: Action; /** Turned to another view to lie down (from which one). */ turned?: { from: string; to: string }; /** Lying in a way of the rig's own (tucked in, or its lying clip): from when it is down, and where when that is up on something. */ own?: { down: number; up?: [number, number] }; fold?: { rotation: number; dir: number; mount?: { on: string; anchor: string; point: [number, number] }; ground?: { x: number; y: number; floor: number; stand?: number } } }[] = [];
  /** How high a character's tucked drawing is, as a share of the standing one, by character and view. */
  tuckShares = new Map<string, number>();
  /** Compiled rigs of the kit's characters (the lying geometry of `lyingPose`), by character. */
  rigs = new Map<string, Rig>();
  propStates = new Map<string, PropState>();
  /** Walks of the cast, leaning into the move once the block is staged (`animation.anticipation`). */
  leans: { walk: Walk; run: boolean }[] = [];
  /** Limb keys of `arm3d`'s arcs (their in-betweens are timed already: no settle is added), and whether one is being set. */
  arcKeys = new Set<Action>();
  inArc = false;
  cam: Record<string, unknown>;
  readonly present: string[] = [];
  readonly t0: number;
  readonly t1: number;
  readonly setDef: SetDef;

  // State used by the method groups (in their modules).
  /** Where each photo of the album is (scene px: its centre and size), for the camera. */
  photoSpots = new Map<string, { x: number; y: number; w: number; h: number }>();
  /** Hung props carried: by whom, in which hand, from when to when (and the arm kept busy meanwhile). */
  carries: { actor: string; prop: string; side: "F" | "B"; t0: number; t1: number; busy: { actor: string; side: string; t0: number; t1: number } }[] = [];
  /** The clips a thing played once and holds (a `fixture` beat, a door opened for someone), per thing: each is held on its last pose under the next ones. */
  heldClips = new Map<string, Action[]>();
  /** Who is inside what when the block starts (`inside` on the cast entry, or an entrance out of it). */
  insideOf = new Map<string, string>();
  /** Where someone inside goes when they come out, unless the beat says (`to`): their cast mark, or where they stood before going in. */
  insideHome = new Map<string, number>();
  /** Entrances out of something from the cast entries (`enter: { from: "<id>" }`): staged with the beats, in time order. */
  comingOut: Beat[] = [];
  /** When a door is needed open ([from, until], episode time) and from when it is spoken for (`claim`: someone sets off for it), per use: uses close together share one opening. */
  doorUses: { thing: string; claim: number; t0: number; t1: number }[] = [];
  /** When something that stands in the block moves off (a vehicle pulling away): nobody goes through its door from then on. */
  departs = new Map<string, number>();
  /** Until when each doorway is taken by someone going through it (the next one waits). */
  doorFree = new Map<string, number>();
  /** Who goes through a door, and when (episode time): the check knows they appear and vanish in the doorway on purpose. */
  throughDoor: { actor: string; t: number }[] = [];
  /** The light mood now (and when it last changed): layers, lights and fixtures follow it. */
  mood = "day";
  /** Pairs brought close on purpose (a hug, a high five, a hand-over, a punch…), when: the check lets them be nose to nose. */
  closeOK: { a: string; b: string; t0: number; t1: number }[] = [];
  /** Who hides behind what, and when (the check does not report their covered face then). */
  hidings: { actor: string; behind: string; t0: number; t1: number; crouch: number; lean: number }[] = [];
  /**
   * Camera moves the staging asked for ([from, until, momentary], episode time): the automatic camera
   * keeps out of them; after a momentary one it frames the conversation again at once.
   */
  camBeats: [number, number, boolean?][] = [];
  /** Takes (reaction and double takes) per actor: the face and the body are theirs while they last. */
  takes: { actor: string; t0: number; t1: number }[] = [];
  /** Props pulled along the floor (`kit.props.<kind>.pull`): by whom, in which hand, from when to when. */
  pulls: { actor: string; prop: string; side: "F" | "B"; t0: number; t1: number; busy: { actor: string; side: string; t0: number; t1: number }; offsets: [number, [number, number]][] }[] = [];
  /** Music beds to write into the scene (`Music.embed`): episode times, levels. */
  beds: { src: string; start: number; end: number; volume: number; duck: number; fade: number }[] = [];
  /** The last shot the staging asked for (a `reaction` cuts back to it). */
  lastShot?: camera.Shot;
  /** Actors frozen by a `freeze` beat: [from, until] (episode time). */
  freezes: { actor: string; t0: number; t1: number }[] = [];
  /** Sleepers gone quiet by a `quiet` beat (no Zzz): [from, until] (episode time). */
  quiets: { actor: string; t0: number; t1: number }[] = [];
  /** Blinks staged on head turns (saccades keep out of them). */
  blinkLog: { actor: string; t0: number; t1: number }[] = [];

  constructor(
    readonly block: Block,
    readonly kit: Kit,
    readonly time: Timeline,
    readonly issues: Issue[],
    first = false,
    /** A moment of another block as a frozen frame (for photos). */
    readonly photoOf: (block: string, when: When, key: string) => string | undefined = () => undefined,
    /** Cartoon timing of the characters (the block's, else the staging's). */
    readonly animation?: Animation,
    /** How the camera behaves where no beat says otherwise (`Staging.camera.style`). */
    readonly cameraStyle: "dynamic" | "conversation" = "dynamic",
    /** Every shot that is not a move is a hard cut to a locked-off framing (`Staging.camera.cut: "hard"`). */
    readonly hardCuts = false,
  ) {
    // The first block starts the episode (whatever cuts show before its first line).
    this.t0 = first ? 0 : time.blockStart(block);
    this.t1 = time.blockEnd(block);
    const set = kit.sets[block.set];
    if (!set) throw new Error(`block "${block.id}": unknown set "${block.set}" (sets: ${Object.keys(kit.sets).join(", ")})`);
    this.setDef = set;
    this.cam = { x: this.mark("center").x, y: (kit.height ?? 1080) / 2, zoom: 1, ...(set.bounds ? { bounds: set.bounds } : {}) };
  }

  t = (abs: number) => r3(Math.min(this.t1 - this.t0, Math.max(0, abs - this.t0)));
  /** Anticipation and settle, 0..1 (the block's `animation`, else the staging's; 0: off). */
  get anticipation() {
    return Math.min(1, Math.max(0, Number(this.animation?.anticipation ?? 0) || 0));
  }
  push(a: Action) {
    // A pose the character does not draw is an error in a scene (it used to draw the default in
    // silence): the director's own choices (a happy start, a scared face before a fall) are left
    // out for such a character; staged ones are reported where they are staged (`stagedEmotion`).
    if (a.action === "pose" && !this.hasPose(String(a.actor), String(a.control), a.value)) return;
    this.script.push(a);
  }
  /** Whether the actor's character has this pose (a name or `{ name: weight }`; null: unset) on a pose control. */
  hasPose(actor: string, control: string, value: unknown): boolean {
    const doc = this.kit.characters[this.characterOf(actor)];
    const c = doc?.controls?.[control] as { type?: string; poses?: Record<string, unknown> } | undefined;
    if (!c || c.type !== "pose" || value === null || value === undefined) return true;
    const views = control === "view" ? ((doc as { rig3d?: { views?: Record<string, number> } }).rig3d?.views ?? {}) : {};
    const names = typeof value === "string" ? [value] : typeof value === "object" && !Array.isArray(value) ? Object.keys(value) : [];
    return names.every((n) => n in (c.poses ?? {}) || n in views);
  }
  /** A staged emotion: a warning naming the character's emotions when it has no such pose. */
  stagedEmotion(actor: string, value: unknown): boolean {
    if (this.hasPose(actor, "emotion", value)) return true;
    const poses = Object.keys((this.kit.characters[this.characterOf(actor)]?.controls?.emotion as { poses?: Record<string, unknown> } | undefined)?.poses ?? {});
    const hint = typeof value === "string" && poses.length ? closest(value, poses) : ` (emotions: ${poses.join(", ") || "none"})`;
    this.issue("warning", `${actor} has no emotion ${JSON.stringify(value)}${hint}`);
    return false;
  }
  mark(name: string) {
    if (typeof name !== "string") {
      this.issue("error", `expected a mark name, got ${JSON.stringify(name)} (cast "at" takes a mark; use "offset" to move along)`);
      return { x: (this.kit.width ?? 1920) / 2 };
    }
    const m = this.setDef.marks[name];
    if (m) return m;
    if (name === "center") return { x: (this.kit.width ?? 1920) / 2 };
    if (name === "left") return { x: 160 };
    if (name === "right") return { x: (this.kit.width ?? 1920) - 160 };
    this.issue("error", `unknown mark "${name}" in set "${this.block.set}"${closest(name, [...Object.keys(this.setDef.marks), "center", "left", "right"])}`);
    return { x: (this.kit.width ?? 1920) / 2 };
  }
  issue(severity: Issue["severity"], message: string) {
    this.issues.push({ severity, where: `block ${this.block.id}`, message });
  }
  /** Episode time of a `When` (a word the line does not have is reported and timed on the line). */
  when(w: When): number {
    return this.time.at(w, (m) => this.issue("warning", m));
  }
  member(id: string): CastMember | undefined {
    return this.kit.cast[id];
  }
  scaleOf(id: string) {
    return this.member(id)?.scale ?? 1;
  }
  /**
   * A cast member's speed (scene px/s, at their scale): from the cast entry, else the defaults — for
   * a run, the rig's own `run` clip's natural speed (its stride per cycle, at 1×: the legs at the
   * cadence they were drawn at, a long-striding cartoon run not played in slow motion), else 380.
   */
  speedOf(id: string, mode: "walk" | "run" | "fly" = "walk") {
    const own = this.member(id)?.speed?.[mode];
    if (own === undefined && mode === "run") {
      const run = this.kit.characters[this.characterOf(id)]?.clips?.run as { stride?: number; duration?: number } | undefined;
      if (run?.stride && run.duration) return (run.stride / run.duration) * this.scaleOf(id);
    }
    return (own ?? (mode === "run" ? 380 : mode === "fly" ? 360 : 170)) * this.scaleOf(id);
  }
  /**
   * The set mark a place refers to — a mark name or `{ mark, dx }` (its x moved by `dx`) — with its
   * `y` (a place on the far ground, a seat) and the rest of the mark; undefined for someone or a prop.
   */
  markOf(p: Place | undefined): Mark | undefined {
    if (p === undefined) return undefined;
    if (typeof p === "string") return this.present.includes(p) || this.propStates.has(p) ? undefined : this.setDef.marks[p];
    if (!("mark" in p)) return undefined;
    const m = this.setDef.marks[p.mark];
    return m ? { ...m, x: m.x + (p.dx ?? 0) } : undefined;
  }
  /** Smallest distance between two characters standing side by side, `a` left of `b`, so that
   *  neither covers the other: what `a` reaches to the right plus what `b` reaches to the left. */
  pairGap(a: string, b: string, aRight = true, bRight = true): number {
    const ea = this.member(a)?.rig.extent ?? { front: 60, back: 60 };
    const eb = this.member(b)?.rig.extent ?? { front: 60, back: 60 };
    return ((aRight ? ea.front : ea.back) * this.scaleOf(a) + (bRight ? eb.back : eb.front) * this.scaleOf(b)) * 0.95 + 20;
  }
  /** Scene x of a place at a given time. Next to someone = beside them, never on top of them. */
  placeX(p: Place, abs: number, who?: string): number {
    const beside = (target: string, side?: "left" | "right") => {
      const tx = this.xAt(target, abs);
      const left = side ? side === "left" : !!who && this.xAt(who, abs) < tx;
      // The walker ends facing the target.
      return left ? tx - (who ? this.pairGap(who, target, true, false) : SLOT) : tx + (who ? this.pairGap(target, who, true, false) : SLOT);
    };
    if (typeof p === "string") {
      if (this.present.includes(p)) return beside(p);
      if (this.propStates.has(p)) return this.propX(p, abs);
      return this.mark(p).x;
    }
    if ("mark" in p) return this.mark(p.mark).x + (p.dx ?? 0);
    return beside(p.near, p.side);
  }
  xAt(actor: string, abs: number): number {
    let x = this.x0[actor] ?? 960;
    for (const w of this.walks.filter((w) => w.actor === actor).sort((a, b) => a.t0 - b.t0)) {
      if (abs >= w.t1) x = w.x1;
      else if (abs > w.t0) x = w.x0 + ((w.x1 - w.x0) * (abs - w.t0)) / (w.t1 - w.t0);
    }
    return x;
  }
  viewAt(actor: string, abs: number) {
    return this.views.filter((v) => v.actor === actor && v.t <= abs).sort((a, b) => b.t - a.t)[0]?.view ?? "profile";
  }

  /** Life in the eyes and head, 0..1 (the block's `animation`, else the staging's; 0: off). */
  get life() {
    return Math.min(1, Math.max(0, Number(this.animation?.life ?? 0) || 0));
  }
  /** Arcs on IK moves, 0..1 (the block's `animation`, else the staging's; 0: off). */
  get arcs() {
    return Math.min(1, Math.max(0, Number(this.animation?.arcs ?? 0) || 0));
  }
}

// The method groups of the other modules, installed on the class as ordinary (non-enumerable)
// methods: `this` in them is the scene.
type CastMethods = typeof cast;
type MotionMethods = typeof motion;
type PropsMethods = typeof props;
type GraphicsMethods = typeof graphics;
type PropsInHandMethods = typeof propsInHand;
type ArmsMethods = typeof arms;
type BeatMethods = typeof beat;
type FixturesMethods = typeof fixtures;
type LightingMethods = typeof lighting;
type ThrowsMethods = typeof throws;
type PropLayersMethods = typeof propLayers;
type RidingMethods = typeof riding;
type HandHoldingMethods = typeof handHolding;
type GesturesMethods = typeof gestures;
type ContactMethods = typeof contact;
type HidingMethods = typeof hiding;
type DoorsMethods = typeof doors;
type FlightMethods = typeof flight;
type FurnitureMethods = typeof furniture;
type SittingMethods = typeof sitting;
type LyingMethods = typeof lying;
type CameraMethods = typeof camera;
type DialogueMethods = typeof dialogue;
type TimingMethods = typeof timing;
type LifeMethods = typeof life;
type BuildMethods = typeof build;
export interface BlockScene extends CastMethods, MotionMethods, PropsMethods, GraphicsMethods, PropsInHandMethods, ArmsMethods, BeatMethods, FixturesMethods, LightingMethods, ThrowsMethods, PropLayersMethods, RidingMethods, HandHoldingMethods, GesturesMethods, ContactMethods, HidingMethods, DoorsMethods, FlightMethods, FurnitureMethods, SittingMethods, LyingMethods, CameraMethods, DialogueMethods, TimingMethods, LifeMethods, BuildMethods {}
for (const group of [cast, motion, props, graphics, propsInHand, arms, beat, fixtures, lighting, throws, propLayers, riding, handHolding, gestures, contact, hiding, doors, flight, furniture, sitting, lying, camera, dialogue, timing, life, build]) {
  for (const [name, value] of Object.entries(group)) Object.defineProperty(BlockScene.prototype, name, { value, writable: true, configurable: true });
}
