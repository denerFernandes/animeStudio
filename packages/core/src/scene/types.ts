/** The compiled scene's types (what `compileScene` produces and evaluation reads). */

import type { ClipSpace, CompositeBlend, ItemFilter, ScrollKey } from "../anime";
import type { AudioClip } from "../audio";
import type { CameraBounds, CameraPunch, CameraSegment } from "../camera";
import type { LyingPose } from "../fall";
import type { ActorDef, LayerDef, LightingDef, LipsyncDoc, MouthCue, PropDef, SceneDoc, ToonDoc } from "../format/schema";
import type { FxLayer, FxType } from "../fx";
import type { Track } from "../keyframes";
import type { Vec2 } from "../math";
import type { CompiledParticles } from "../particles";
import type { HangBake, PhysicsBake } from "../physics";
import type { ClipInstance } from "../pose";
import type { FaceClear } from "../pose3d";
import type { Rig, RigTrack } from "../rig";
import type { Surface } from "../surface";
import type { TransitionMode, TransitionType, WipeDirection } from "../transitions";
import type { SceneWarning } from "./errors";

/** Placement channels; `flip` and `z` are stepped (a side, a depth order: nothing in between). */
import type { FootLockBake } from "./footLock";

export const PLACEMENT = ["x", "y", "rotation", "scale", "opacity", "flip", "z"] as const;
export type PlacementProp = (typeof PLACEMENT)[number];

export interface CompiledActor {
  id: string;
  def: ActorDef;
  rig: Rig;
  seed: number;
  /** The scene's `clock`: what its time 0 is on the film's clock (the behaviours run on that clock). */
  clock: number;
  /** Frames per drawing (1 = smooth, 2 = on twos…): the actor's own `twos`, else the scene's. */
  twos: number;
  /**
   * Frames per drawing over time, when `timing` actions change it (absent otherwise: `twos` all
   * along): from each span's `frame` (scene frame index) on, `twos` frames per drawing, the drawings
   * counted from that frame. The first span starts at frame 0 with `twos`.
   */
  timing?: TimingSpan[];
  /** Moving-hold drift 0..1: the actor's own `holds`, else the scene's (0 for things that are not alive). */
  holds: number;
  /** Blend mode, filter presets, clip and mask (only present when the actor has any). */
  composite?: CompiledLook;
  clips: ClipInstance[];
  tracks: RigTrack[];
  placement: Partial<Record<PlacementProp, Track>>;
  /** Look tracks per aim control: values are target ids, scene points or null. */
  look: Record<string, Track>;
  /**
   * Resolved ground: y follows the surface; feet adapt to its slope. `lift` is how far above it the
   * actor is (a `fall`'s flight and the lying body's thickness): what the `y` channel would say.
   */
  ground?: { surface: Surface; offset: number; feet: string[]; lift?: Track };
  /** Riding another actor (`mount` actions), in time order. */
  mounts?: MountKey[];
  /** IK chains held on another actor's anchor or a scene point (`reach` actions), per chain. */
  reach?: Record<string, ReachKey[]>;
  /** Lazily computed. */
  bake?: PhysicsBake;
  /**
   * Lazily computed (`actorFaceBake`): on a 2.5D rig, how the picture-space face clearance moved each
   * arm at each step of the scene (`rate` Hz; undefined where it moved none).
   */
  faceBake?: { rate: number; arms: (FaceClear[] | undefined)[] };
  /** The foot locking bake (`footLock.ts`), once computed; `null`: none (no legs, or `footLock: false`). */
  footLock?: FootLockBake | null;
}

/** An actor down after a `fall` (compile time): what `getUp` needs to bring it back up. */
export interface FallState {
  at: number;
  land: number;
  /** The floor it lies on (scene y; for a grounded actor, the height over its surface: 0). */
  floor: number;
  dir: 1 | -1;
  pose: LyingPose;
  scale: number | [number, number];
  shadows: string[];
  clips: ClipInstance[];
}

export interface MountKey {
  t: number;
  on: string | null;
  anchor: string;
  point: Vec2;
  blend: number;
  /** Parts drawn just behind the ridden actor. */
  behind?: string[];
  /** Keeps the rider's own facing (`facing: "own"`) instead of the ridden actor's. */
  own?: boolean;
}

export interface ReachKey {
  t: number;
  target: { actor: string; anchor: string } | { prop: string; point: Vec2; from?: number } | Vec2 | null;
  blend: number;
}

export interface Grab {
  actor: string;
  anchor: string;
  /** Other anchors whose hands hold it too (two-handed): drawn over it like the holding hand. */
  also?: string[];
  /** Fitted to the body: prop points on actor anchors (see the `grab` action). */
  fit?: ({ point: Vec2; anchor: string } | { point: Vec2; angle: number; fixed?: boolean } | { point: Vec2; dir: [number, number, number]; view?: string; face?: [number, number, number]; fixed?: boolean })[];
  /** Hung from the hand by its handle, swinging like a pendulum (see the `grab` action's `hang`), resolved. */
  hang?: GrabHang;
  start: number;
  end: number;
  releaseVelocity?: Vec2;
  /** Released with `keep`: it stays where it was let go. */
  keep?: boolean;
  /** The hung prop's swing over the grab, lazily computed (`hangBake`). */
  hangBake?: HangBake;
  /** Drinks taken from it while it is held (the `drink` action). */
  drinks?: GrabDrink[];
}

/** A `drink` from a held prop, with its defaults resolved. */
export interface GrabDrink {
  /** From the hand setting off to it being back. */
  start: number;
  end: number;
  /** The points of the prop's art at the lips, and at its other end. */
  lip: Vec2;
  bottom: Vec2;
  /** How far above the lips the bottom ends, in degrees. */
  tip: number;
}

/** A `grab`'s `hang`, with its defaults resolved. */
export interface GrabHang {
  /** The prop's handle (art coordinates), placed on the anchor. */
  point: Vec2;
  /** Handle → centre of mass, in the prop's art px (scaled with the prop). */
  length: number;
  /** 0..1 (mapped to a damping ratio of 0.04–1). */
  damping: number;
  /** Degrees either side of the vertical. */
  limit: number;
  /** px/s², down. */
  gravity: number;
}

/** A span of constant cartoon timing (see `CompiledActor.timing`). */
export interface TimingSpan {
  frame: number;
  twos: number;
}

/** How a layer, prop or actor is composited (its `blend`, `filter`, `clip` and `mask`), resolved and sanitized. */
export interface CompiledLook {
  blend?: CompositeBlend;
  filter?: ItemFilter;
  clip?: { art: string; space: ClipSpace };
  mask?: { art: string; space: ClipSpace };
  /** The art's measured size (layers and props with a filter): room is left around it for blurs and glows. */
  size?: [number, number];
}

/** An `afterimage` action: copies of the actor's past drawings left behind it. */
export interface CompiledAfterimage {
  actor: string;
  start: number;
  duration: number;
  count: number;
  /** Seconds between copies. */
  spacing: number;
  color: string;
  tint: number;
  opacity: number;
}

/** A `stretch` action: the actor's drawing stretched along `angle` by `1 + amount × envelope`. */
export interface CompiledStretch {
  actor: string;
  start: number;
  duration: number;
  amount: number;
  angle: number;
  anchor: string;
}

export interface CompiledProp {
  id: string;
  def: PropDef;
  /** Blend mode, filter presets, clip and mask (only present when the prop has any). */
  composite?: CompiledLook;
  markup: string;
  placement: Partial<Record<PlacementProp, Track>>;
  grabs: Grab[];
  impulses: { at: number; vector: Vec2 }[];
  ground?: { surface: Surface; offset: number };
  /** Resting on another prop (`put`), in time order: carried with it from `t` (null: left there). */
  rides?: { t: number; on: string | null }[];
}

export interface CompiledLayer {
  id: string;
  def: LayerDef;
  placement: Partial<Record<PlacementProp, Track>>;
  /** Scrolling art: its speed at the start (art px/s) and its changes (`scroll` actions). Only when it scrolls. */
  scroll?: { initial: Vec2; keys: ScrollKey[] };
  /** Blend mode, filter presets, clip and mask (only present when the layer has any). */
  composite?: CompiledLook;
}

export interface AudioEvent extends AudioClip {
  /** Audio id from the scene's `audio` map. */
  id: string;
  /** Path/URL from the scene's `audio` map. */
  src: string;
  start: number;
  volume: number;
  kind: "speech" | "sound";
}

export interface CompiledFx {
  type: FxType;
  start: number;
  duration: number;
  actor?: string;
  anchor?: string;
  prop?: string;
  offset: Vec2;
  x: number;
  y: number;
  scale: number;
  color: string;
  fill?: string;
  seed: number;
  text?: string;
  variant?: string;
  angle?: number;
  /** speedLines/focusLines: behind the actors, replacing the set, or over everything; effects-library types: behind or over. */
  layer?: FxLayer;
  /** beam / lightning: the other end (actor id, prop id or scene point). */
  to?: string | Vec2;
  /** magicCircle / shockwave / splash: ground-ring roundness. */
  tilt?: number;
}

export interface CompiledTransition {
  type: TransitionType;
  start: number;
  duration: number;
  mode: TransitionMode;
  color: string;
  direction: WipeDirection;
  target?: string | Vec2;
}

export interface Shake {
  start: number;
  duration: number;
  amount: number;
  frequency: number;
  seed: number;
}

/** Rigid-body results provided by `@anime-studio/rigid`. */
export interface RigidBodySampler {
  sample(propId: string, t: number): { x: number; y: number; rotation: number } | undefined;
}

export interface CompiledScene {
  doc: SceneDoc;
  width: number;
  height: number;
  fps: number;
  duration: number;
  background?: string;
  defs: string;
  layers: CompiledLayer[];
  actors: CompiledActor[];
  props: CompiledProp[];
  camera: Partial<Record<CameraChannel, Track>>;
  shakes: Shake[];
  /** Camera actions in time order (director model). */
  cameraSegments: CameraSegment[];
  punches: CameraPunch[];
  bounds?: CameraBounds;
  transitions: CompiledTransition[];
  surfaces: Record<string, Surface>;
  fx: CompiledFx[];
  /** Particle emitters (`particles` actions). */
  particles: CompiledParticles[];
  audio: AudioEvent[];
  lighting?: { def: LightingDef; tracks: Record<string, Track> };
  /**
   * Cartoon timing, resolved: frames per drawing of the characters, the moving-hold amount (0..1),
   * the smear amount (0..1; only present when smears are on), the arcs amount (0..1; only
   * present when arcs are on: a reaching hand or foot travels along an arc, not a straight line)
   * and the line boil amount (0..1; only present when the boil is on: the outlines of actors and
   * props wobble, redrawn every two frames).
   */
  animation: { twos: number; holds: number; smear?: number; arcs?: number; boil?: number };
  /** `afterimage` actions (only present when there are some). */
  afterimages?: CompiledAfterimage[];
  /** `stretch` actions (only present when there are some). */
  stretches?: CompiledStretch[];
  /** `smear` actions: spans where an actor smears whatever `animation.smear` says (only present when there are some). */
  smearSpans?: { actor: string; start: number; end: number; amount: number }[];
  rigid?: RigidBodySampler;
  /**
   * What compiles but is probably a mistake (two `walkTo` of one actor overlapping in time), for
   * `validateScene` to report as warnings. Only present when there is something to say.
   */
  warnings?: SceneWarning[];
}

export const CAMERA_CHANNELS = ["x", "y", "zoom", "rotation", "handheld", "dolly", "focus", "blur", "focusRange", "motionBlur"] as const;
export type CameraChannel = (typeof CAMERA_CHANNELS)[number];

export interface SceneAssets {
  /** Character documents by the ids used in `scene.characters`. */
  characters: Record<string, ToonDoc>;
  /** Lip sync cue documents by the ids used in `scene.lipsync`. */
  lipsync?: Record<string, LipsyncDoc | MouthCue[]>;
}
