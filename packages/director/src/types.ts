import type { SceneDoc, SequenceDoc, ToonDoc } from "@anime-studio/core";
import type { RigInfo } from "@anime-studio/kit";

/** A spoken (or sung, or sound-effect) line with its timing in the episode audio. */
export interface Line {
  i: number;
  /** Start / end (s). */
  s: number;
  e: number;
  text: string;
  /** Cast name, a narrator name, "song" (everybody present sings) or "sfx". */
  speaker: string;
  words?: { w: string; s: number; e: number }[] | null;
  /** When the voice actually stops (s), if measured from the audio; lip sync lasts until then. */
  voiceEnd?: number;
  /** A sung line: everybody present sings it. */
  song?: boolean;
  /**
   * The line's voice (an audio file as the pipeline resolves it), starting at `s`: the director
   * plays it with the line — as the speaker's speech (so music beds duck under it and a replay
   * mutes it), or as a plain sound for a narrator or a speaker who is not in the block.
   */
  audio?: string;
  /** Volume of `audio` (default 1). */
  volume?: number;
}

/** A moment in the episode, always relative to a line. */
export interface When {
  line: number;
  /** A word of that line (first occurrence, case and accents ignored). */
  word?: string;
  /** The end of the line instead of its start. */
  end?: boolean;
  /** Extra seconds. */
  offset?: number;
}

/** A place: a set mark, a mark plus an offset (px), someone (next to them), or a prop. */
export type Place = string | { mark: string; dx?: number } | { near: string; side?: "left" | "right" };

export interface CastEntry {
  id: string;
  /** Where they stand when the block starts (default: spread around the set's "center"). */
  at?: string;
  /** Slots to the left (−) or right (+) of `at`. */
  offset?: number;
  facing?: "left" | "right";
  emotion?: string;
  /** Frames per drawing for this one (default the block's `animation.twos`; `false` or 1: smooth). */
  twos?: boolean | number;
  /**
   * Wardrobe for this block: wardrobe control → pose (e.g. `{ "outfit": "swim", "backpack": "off" }`).
   * Every block starts from the rig's defaults; only what is listed here changes.
   */
  wear?: Record<string, string>;
  /**
   * They enter later instead of being there from the start: at that moment (a `When`: line, word,
   * end, offset), from a side (beyond the set's edge, or through its door), from the top (dropping
   * in, or flying in with `fly`), or out of something that stands in the block (`from`: the id of a
   * fixture, a piece of furniture or a vehicle: they are inside it until then, then its door opens
   * and they come out to `at`). `door: false` leaves its door to `fixture` beats.
   */
  enter?: When & { from: "left" | "right" | "top" | (string & {}); run?: boolean; fly?: boolean; door?: boolean };
  /**
   * Inside something that stands in the block (the id of a fixture, a piece of furniture or a
   * vehicle) when the block starts: in the block, but nothing of them is drawn (nor what they
   * hold) until an `enter` beat `from` it brings them out. Who went in before a cut is declared
   * inside in the block after it.
   */
  inside?: string;
}

export interface VehicleEntry {
  id: string;
  /** Kind in `kit.vehicles`. */
  kind: string;
  /** Where it stands (default: next to its first rider, or the centre). */
  at?: Place;
  facing?: "left" | "right";
  /** Its wardrobe controls (e.g. `{ "trainingWheels": "on" }`). */
  wear?: Record<string, string>;
  color?: string;
  /** Frames per drawing (default the block's `animation.twos`; `false` or 1: smooth). */
  twos?: boolean | number;
}

export interface FurnitureEntry {
  id: string;
  /** Kind in `kit.furniture`. */
  kind: string;
  at?: Place;
  /** Which way its front faces (a chair's seat front; a bed's head is behind). */
  facing?: "left" | "right";
  wear?: Record<string, string>;
  color?: string;
}

/**
 * A graphic fixed to the screen (not the set): `art` (a `kit.graphics` name, or SVG markup drawn
 * around its origin) at `at` (screen px), from `from` to `until` (default the block's span), coming in
 * with `enter`, moving while it is there with `idle`, going with `exit`.
 */
export interface Graphic {
  id: string;
  art: string;
  at: [number, number];
  from?: When;
  until?: When;
  enter?: "pop" | "drop" | "stamp" | "spin" | "fade" | "slideLeft" | "slideRight" | "slideUp" | "slideDown" | "flyIn";
  idle?: "wobble" | "float" | "twinkle" | "pulse";
  exit?: "pop" | "fade" | "drop" | "slideLeft" | "slideRight" | "slideUp" | "slideDown";
  /** Moving steadily (px/s): a background pattern rolling. */
  scroll?: [number, number];
  scale?: number;
  rotation?: number;
  color?: string;
  /** Above (+) or under (−) the other graphics (default 0); all are above the set. */
  z?: number;
}

export interface PropEntry {
  id: string;
  kind: string;
  color?: string;
  heldBy?: string;
  at?: Place;
  /** Tied by a cord (a phone's to its box): from a set mark or a scene point to the prop's `point` (a point of the kind, default `cord`). */
  cord?: { from: string | [number, number]; point?: string };
}

/** How a prop kind's cord looks: rest length, coils (0: a plain string), coil radius, width, colour. */
export interface PropCord { length?: number; coils?: number; radius?: number; width?: number; color?: string }

export type Beat = When & { do: string; until?: When; [k: string]: unknown };

export interface Block {
  id: string;
  set: string;
  /** First line of the block. */
  from: number;
  /** First line after the block (exclusive). */
  to: number;
  cast: CastEntry[];
  props?: PropEntry[];
  /** Cartoon timing of this block (default the staging's). */
  animation?: Animation;
  /**
   * An insert: built on the same lines as the others but not part of the live action — it shows only
   * where a cut `insert`s it (a montage: icons, a logo, another place between the verses).
   */
  insert?: boolean;
  /** How this block comes in after the previous one (default a straight cut): `fade`, `flash`, `crossfade`, `iris`, `wipe`. */
  transition?: string;
  /** A photo album lying open in the set: pages with photos of other blocks, turning, closing. */
  album?: import("./album").Album;
  /** Motion graphics on the screen (a logo, stickers, an icon, flying letters): see `Graphic`. */
  graphics?: Graphic[];
  /** Vehicles standing in the block that the cast can ride (a bicycle, a scooter…). */
  vehicles?: VehicleEntry[];
  /** Light mood at the start of the block (default: the set's `mood`, else "day"). */
  mood?: string;
  /** Furniture in the block (chairs, beds…) to sit or lie on. */
  furniture?: FurnitureEntry[];
  camera?: { type: string; who?: string | string[]; mark?: string };
  beats?: Beat[];
  /**
   * Expectations and ignored checks for this block's scene (its `checks`, FORMAT §3.11), verified
   * by `check()` with the engine's `checkScene`: times are seconds from the block's start; refer to
   * the cast by their ids and to props by theirs.
   */
  checks?: import("@anime-studio/core").ChecksDef;
}

export interface Cut {
  line: number;
  word?: string;
  /** Seconds after (or before) that moment, as in a beat. */
  offset?: number;
  /** At the end of the line instead of its start. */
  end?: boolean;
  /** Show a window of an earlier block (muted speech) instead of the live action. */
  replay?: { block: string; line: number; word?: string };
  /**
   * Rewind the tape: what was shown plays backwards, fast and silent, under a VHS overlay, from this
   * cut back to that moment, until `until` (default the end of `line`).
   */
  rewind?: { line: number; word?: string; end?: boolean; offset?: number };
  /** Cut to an insert block (`insert: true`), in step with it (it is timed on the same lines). */
  insert?: string;
  /** Back to the live action after it (default a straight cut; a replay flashes back). */
  transitionOut?: string;
  /** Until this moment (default: the end of `line`). */
  until?: When;
  transition?: string;
}

export interface Text {
  line: number;
  text: string;
  until?: When;
}

/** What the AI writes (see docs/DIRECTOR.md). */
export interface Music {
  /** Audio file (as the composition resolves it). */
  src: string;
  /** Starts at this moment (default: the beginning). */
  from?: When;
  /** Ends at this moment (default: the end), fading out over `fade`. */
  until?: When;
  /** Volume when nobody speaks (default 0.5) and under speech (default 0.15). */
  volume?: number;
  duck?: number;
  /** Fade in/out (s, default 1). */
  fade?: number;
  /**
   * Also written into the scenes: each block plays the bed as a looping `sound` carried across the
   * cuts (`from`), ducking under the lines that have `audio` — so `toon video` and anything else
   * that plays the scenes' own audio has the music. Do not play `Directed.music` as well then.
   */
  embed?: boolean;
}

/**
 * Cartoon timing of the characters (the scene's `animation`, FORMAT §3.8): `twos` — frames per
 * drawing (`true` = 2: the classic "on twos"; the camera, free props and lighting stay smooth);
 * `holds` — moving holds, 0..1: a held pose keeps drifting subtly instead of freezing;
 * `anticipation` — 0..1 (default 0: off): walks lean back before setting off, into the move and
 * past upright on arrival, landings squash and settle, free limb moves overshoot and settle
 * (from 0.5). Staged by the director: it never reaches the scene's `animation`.
 * `life` — 0..1 (default 0: off): blinks on head turns, saccades while listening, head accents on
 * stressed words (staged by the director, never in the scene). `arcs` — 0..1 (default 0: off): IK
 * moves travel along arcs (the director's paired `ik.<id>.x/y` moves; the scene's reach blends).
 * `smear` and `boil` go to the scene as they are.
 */
export interface Animation {
  twos?: boolean | number;
  holds?: number;
  anticipation?: number;
  life?: number;
  arcs?: number;
  /** Passed on to the scene (FORMAT §3.8): smears on fast moves, line boil on the outlines. */
  smear?: number;
  boil?: number;
}

export interface Staging {
  blocks: Block[];
  /** Cartoon timing for every block (a block's own `animation` overrides it). */
  animation?: Animation;
  cuts?: Cut[];
  texts?: Text[];
  /** A music bed under the episode: it ducks under the dialogue (not under songs). */
  music?: Music[];
  /** What the story needed but the kit does not have (ignored by the director; a to-do list). */
  missing?: unknown[];
  /**
   * How the camera behaves where no `camera` beat says otherwise. `dynamic` (default): the block's
   * camera and the beats only. `conversation`: a stable framing of whoever takes part in the exchange
   * (two-shot / group), re-framed only when they change, someone comes or goes, or every 12 s at most.
   */
  camera?: {
    style?: "dynamic" | "conversation";
    /**
     * `hard`: comedy cutting — every shot that is not a move by nature (`follow`, `push-in`,
     * `pull-out`, `reveal`, `cross`, `on`, `crash`, `whip`) is a straight cut to a locked-off framing:
     * measured at the cut and held still, so the camera never drifts over a line. Default `blend`.
     * A camera beat's own `cut` / `lock` override it.
     */
    cut?: "blend" | "hard";
  };
}

/**
 * A prop that hangs from the hand and swings like a pendulum (a lantern, a bucket, a handbag): the
 * point of its art the hand holds (default its top), the string's length (px), damping, the largest
 * swing (degrees). Passed to the scene's `grab` as `hang`.
 */
export interface PropHang { point?: [number, number]; length?: number; damping?: number; limit?: number }

/**
 * A prop pulled along the floor by a handle (a wheeled suitcase, a shopping trolley, a toy on a
 * string's stick): taken in the far hand (the near one stays free), it trails behind the holder,
 * leaning towards them by `tilt` degrees (default 20), its `wheel` point (a point of the kind,
 * default `wheel`, else the bottom of its art) on the floor and its `handle` point (default
 * `handle`, else `grip`) in the hand, the arm held back and down to it whatever the walk swings.
 */
export interface PropPull { handle?: string; wheel?: string; tilt?: number }

/**
 * A prop carried level on one hand in front of the body (a waiter's tray, a plate, a pizza box): in
 * the far hand (the near one stays free), its `point` (a point of the kind, default `grip`, else its
 * origin) on the palm, kept level whatever the arm and the body do, the hand held in front of the
 * body — `reach` of the arm's length forward of the shoulder (default 0.5) and `drop` of it below the
 * shoulder (default 0.6) — still through walks and talking. A `hold` beat offers it: the arm
 * stretches out towards whoever is in front (until the beat's `until`).
 */
export interface PropTray { point?: string; reach?: number; drop?: number; /** Which hand carries it: `far` (default) or `near` (the arm in full view). */ hand?: "near" | "far" }

export interface Mark {
  x: number;
  y?: number;
  /** A place to sit drawn in the set (bench, log…): seat height above the ground line (scene px). */
  seat?: number;
  /** One can also lie on it (bed, sofa, grass bank): its surface is `seat` px high. */
  lie?: boolean;
  /** A door: who `enter`s from this side (`left` / `right`) comes in through it (appears in the doorway). */
  door?: "left" | "right";
}

export interface SetLayer {
  id: string;
  art: string;
  parallax?: number;
  /**
   * Where the layer is drawn among the actors (default -10: behind everyone). The cast stands at 2,
   * props at 3 (4 in a hand), furniture and block vehicles at 1.9, a vehicle driving by at 1 (the
   * near lane) or 0.3 (the far one), a fixture at its own `z` (default 0): a bus shelter the cast
   * stands in front of and the traffic passes behind is `z: 1.5`, a lamp post or a railing in front
   * of everyone `z: 6`.
   */
  z?: number;
  moods?: string[];
}

export interface SetDef {
  /** Background layers; with `moods` a layer shows only in those light moods (a night sky, a sunset). */
  layers: SetLayer[] | (() => SetLayer[]);
  /** Light mood the set starts in (default "day"); a block's `mood` overrides it. */
  mood?: string;
  /** Feet line of the near ground and (sets with depth) of the far side. */
  ground: { near: number; far?: number };
  /** Character scale multiplier on the far ground. */
  depthScale?: number;
  marks: Record<string, Mark>;
  /** Furniture that is part of the place (sofa, bed, benches, school desks), always there: like block furniture. */
  furniture?: FurnitureEntry[];
  /** Scenery rigs that are always there (traffic light…): a character placed at a mark. */
  fixtures?: {
    id: string;
    character: string;
    mark: string;
    y?: number;
    scale?: number;
    z?: number;
    flip?: boolean;
    channel?: string;
    value?: string;
    /** Same depth as the layer it is drawn on (e.g. a clock on a tower in a parallax 0.6 layer). */
    parallax?: number;
    /** Clip looping from the start (a clock's second hand, a weather vane); default the rig's `loop` clip. */
    clip?: string;
    /** Shown only in these light moods (the moon, twinkling stars). */
    moods?: string[];
    /** Frames per drawing (default the block's `animation.twos`; a clock's hand: `false`, smooth). */
    twos?: boolean | number;
  }[];
  bounds?: [number, number, number, number];
  background?: string;
  /** Scene lighting; a light with `moods` is lit only in those moods (street lamps at night, the sun by day). */
  lighting?: Record<string, unknown>;
}

export interface CastMember {
  /** Name used in the script ("Grandma Rose"). */
  name: string;
  /** Other ways the script addresses them ("grandma"). */
  aliases?: string[];
  scale: number;
  rig: RigInfo;
  /** Speed (px/s at scale 1) for walk and run. */
  speed?: { walk: number; run: number; fly?: number };
}

/** The pieces a series (or a one-off video) is made of. */
export interface Kit {
  /** Every rig used by the scenes: cast, vehicles, fixtures, birds… */
  characters: Record<string, ToonDoc>;
  cast: Record<string, CastMember>;
  /** Speaker names that are narration (no character speaks). */
  narrators?: string[];
  sets: Record<string, SetDef>;
  /** Props by kind: art drawn around the origin, and the radius (half height) so it rests on the ground. */
  /**
   * Props by kind: art drawn around the origin, the radius (half height) so it rests on the ground,
   * and contact `points` of the art (a phone's `grip`, `ear`, `mouth`; a glass's `grip`, `lip`) for
   * fitting it to the body (`use` beat, the phone / smoke / drink gestures); `gripFrom`: where the
   * holder's forearm comes from at the grip, degrees in the holder's frame (0 = forward, 90 = from
   * below; default 70, down and a little forward): the elbow goes there. `hang`: carried hanging
   * from the hand, swinging (held in the far hand when it is free, so the near one stays free).
   * `pull`: pulled along the floor behind the holder by its handle (a wheeled suitcase: see `PropPull`).
   * `tray`: carried level on one hand in front of the body (a waiter's tray: see `PropTray`).
   * `back`: the art of its other side — a flat two-sided object (a phone, a tablet, a book, a
   * letter): held, its front (`art`: the screen, the page) faces its holder, so the camera sees the
   * back or the edge (a 2.5D rig). A prop with a `grip` point is carried by it at rest: upright, or
   * (`carry: "down"`; by default one whose `top` is further from its `grip` than 0.45 of the arm: a
   * bat, a torch) pointing down and forward from the fist; `carry: "up"` keeps a long one upright.
   */
  props: Record<string, { art: (o: { color?: string }) => string; back?: (o: { color?: string }) => string; carry?: "up" | "down"; radius: number; points?: Record<string, [number, number]>; gripFrom?: number; cord?: PropCord; hang?: PropHang; pull?: PropPull; tray?: PropTray }>;
  /** Motion graphics by name (a logo's pieces, stickers, icons): art drawn around the origin. */
  graphics?: Record<string, (o: { color?: string }) => string>;
  /**
   * Vehicles by kind. `scale` is for a cast member of scale 1 (a ridden vehicle is multiplied by its
   * rider's scale). A vehicle whose rig has a `seat` anchor can be ridden (see DIRECTOR.md, Riding).
   */
  vehicles?: Record<string, { character: string; scale: number; speed?: number }>;
  /**
   * Sound effects by event (audio files as the composition resolves them, optionally with a
   * volume): played automatically when the staging does these things — hit, dash, fall, land,
   * whip, crash, fly, jump — and by name with the `sound` beat.
   */
  sounds?: Record<string, string | { src: string; volume?: number }>;
  /**
   * Furniture by kind (chairs, benches, sofas, beds): rigs with a `seat` anchor (where the hip joint
   * goes when sitting) and/or a `bed` anchor (where the hip goes when lying). `scale` as for vehicles.
   */
  furniture?: Record<string, { character: string; scale: number }>;
  width?: number;
  height?: number;
  fps?: number;
}

export interface Overlay {
  text: string;
  from: number;
  to: number;
  row: number;
}

export interface Issue {
  severity: "error" | "warning";
  where: string;
  message: string;
}

export interface Directed {
  sequence: SequenceDoc;
  scenes: Record<string, SceneDoc>;
  overlays: Overlay[];
  /** Music beds with their volume envelopes (episode time): play them with `volumeAt`. */
  music: { src: string; start: number; end: number; volume: [number, number][] }[];
  issues: Issue[];
}
