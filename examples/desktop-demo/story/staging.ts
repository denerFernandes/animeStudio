/**
 * "The Queue" — the staging for the director: seven blocks, one per shot (one scene each in the
 * project), timed on seven sound lines (the film is wordless: every line is a sound cue, `speaker:
 * "sfx"`). Beats hang on the lines with an `offset` in seconds.
 *
 * The place: one screen wide (sets.ts). The portable toilet stands at the left end of the
 * pavement, its queue beside it; the stop's pole, where the bus's front door opens, at the right
 * end, the shelter between the two. The toilet and the bus are a whole picture apart, and every
 * wide shot shows both: going to one means leaving the other. Everything comes in from the right —
 * Leo's run, the buses — towards the toilet.
 *
 * Beat sheet (36 s, 16:9)
 *   1 Late        0.0– 5.0  Main Street, morning traffic. Leo runs along the shops with a big
 *                            coffee, the camera running with him.
 *   2 The queue   5.0–11.0  The bus stop. A little old lady, Ida, waits at the far end of it, by a
 *                            portable toilet. Leo runs in, past the stop's pole, and lines up
 *                            behind her: a queue is a queue. Sips.
 *   3 No stop    11.0–18.5  The 88 comes up behind them … and drives straight past the empty
 *                            pole. Leo waves it down, then after it, too late; shrugs at Ida, who
 *                            does not care. He finishes his coffee.
 *   4 Occupied   18.5–21.8  A flush. The toilet's door opens: Gus steps out, relieved (sparkles),
 *                            and goes his way. Ida scuttles in — she was queuing for the toilet.
 *   4b Oh no     21.8–25.5  Leo's double take into a scared "oh no", the camera pushing in. Wide:
 *                            the door shut, OCCUPIED, the bus stop a whole picture behind him. He
 *                            looks at his empty cup… and now he needs to go.
 *   5 Torn       25.5–30.0  He tries the door: locked. Behind his back, at the other end of the
 *                            stop, the next 88 pulls in at the pole and opens its doors. He looks
 *                            at the bus, at the door, at the bus.
 *   6 Left       30.0–36.0  He runs for the bus — its doors close when he is half-way, and he
 *                            cannot hold it: back to the toilet, still locked, as the bus pulls away
 *                            past him. He turns to us, teary, the camera pushing in, on a sad
 *                            "wah-wah-wah-waah".
 */
import type { Line, Staging } from "@anime-studio/director";

/** Shot starts (episode seconds) and the end of the film. */
export const SHOTS = [
  { id: "late", name: "1 Late", s: 0, set: "avenue" },
  { id: "queue", name: "2 The queue", s: 5.0, set: "stop" },
  { id: "nostop", name: "3 No stop", s: 11.0, set: "stop" },
  { id: "occupied", name: "4 Occupied", s: 18.5, set: "stop" },
  // Leo's reaction and the wide after it: a shot of its own. Ida is inside the toilet now.
  { id: "ohno", name: "4b Oh no", s: 21.8, set: "stop" },
  { id: "torn", name: "5 Torn", s: 25.5, set: "stop" },
  { id: "left", name: "6 Left behind", s: 30.0, set: "stop" },
] as const;
export const END = 36.0;

export const LINES: Line[] = SHOTS.map((sh, i) => ({
  i,
  speaker: "sfx",
  text: `(${sh.name})`,
  s: sh.s,
  // The episode ends 0.6 s after the last line.
  e: i + 1 < SHOTS.length ? SHOTS[i + 1].s - 0.1 : END - 0.6,
}));

/** A moment: line `i` plus `dt` seconds. */
const at = (line: number, dt = 0) => ({ line, offset: dt });
/**
 * The wide shot of the stop: all of it, the toilet at one end and the bus's door at the other (the
 * set is one screen wide: the camera on its middle, at its widest).
 */
const WIDE = { type: "wide", who: [] as string[], mark: "stop" };
/** When Leo, running in, has lined up behind Ida (seconds into shot 2). */
const QUEUED = 3.4;
/** Ida sets off for the door IDA_GO seconds into shot 4 and is inside at IDA_IN (the door shuts behind her as the shot ends). */
const IDA_GO = 1.4, IDA_IN = 2.4;
const sfx = (line: number, dt: number, name: string, volume = 1) => ({ ...at(line, dt), do: "sound", src: `sfx:${name}`, volume });

export const STAGING: Staging = {
  animation: { anticipation: 1, life: 1, arcs: 1 },
  camera: { cut: "hard" },
  music: [{ src: "music:bed", volume: 0.6, duck: 0.88, fade: 0.4, embed: true }],
  blocks: [
    // 1 ── Late: Main Street, the run with the camera following ──────────────────────────────
    {
      id: "late",
      set: "avenue",
      from: 0,
      to: 1,
      cast: [{ id: "leo", at: "cafe", emotion: "determined", enter: { line: 0, offset: 0.15, from: "right", run: true } }],
      props: [{ id: "coffee", kind: "coffee", heldBy: "leo" }],
      // The end of the street he comes in at, held (nobody is in the picture yet); then with him.
      camera: { type: "wide", who: [], mark: "corner" },
      beats: [
        { ...at(0, 0.9), do: "camera", type: "follow", who: "leo" },
        { ...at(0, 0.3), do: "vehicle", kind: "car", lane: "near", dir: "left", color: "#4f8fd8" },
        { ...at(0, 1.7), do: "vehicle", kind: "car", lane: "far", dir: "right", color: "#e3b04b" },
        { ...at(0, 2.9), do: "vehicle", kind: "car", lane: "near", dir: "left", color: "#9cc28a" },
        { ...at(0, 3.8), do: "vehicle", kind: "car", lane: "far", dir: "right", color: "#e2584a" },
        sfx(0, 0, "traffic", 1),
        sfx(0, 0.25, "carBy", 0.7),
        sfx(0, 2.85, "carBy", 0.7),
      ],
    },
    // 2 ── The queue: Ida by the toilet, Leo runs the length of the stop and lines up behind her ──
    {
      id: "queue",
      set: "stop",
      from: 1,
      to: 2,
      cast: [
        // (Out of the picture, past the pole, when the shot starts.)
        { id: "leo", at: "offRight", facing: "left", emotion: "determined" },
        { id: "ida", at: "queue1", facing: "left", emotion: "calm" },
      ],
      props: [
        { id: "coffee", kind: "coffee", heldBy: "leo" },
        { id: "handbag", kind: "handbag", heldBy: "ida" },
      ],
      camera: WIDE,
      beats: [
        sfx(1, 0, "traffic", 0.9),
        // The whole length of the stop, flat out (`until`: faster than his run), past the pole.
        { ...at(1, 0.05), do: "run", who: "leo", to: "queue2", until: at(1, QUEUED) },
        { ...at(1, QUEUED - 0.5), do: "look", who: "ida", target: "leo" },
        { ...at(1, QUEUED + 0.1), do: "emotion", who: "leo", value: "happy" },
        { ...at(1, QUEUED + 0.5), do: "look", who: "ida", target: "wc" },
        // Is it coming?
        { ...at(1, QUEUED + 0.6), do: "look", who: "leo", target: "right" },
        { ...at(1, 4.5), do: "camera", type: "two-shot", who: ["leo", "ida"], cut: true, lock: true },
        { ...at(1, 4.6), do: "look", who: "leo", target: "ida" },
        { ...at(1, 4.8), do: "gesture", who: "leo", clip: "drink" },
        sfx(1, 5.1, "sip", 0.9),
      ],
    },
    // 3 ── No stop: the 88 drives past the empty pole; Leo finishes his coffee ─────────────────
    {
      id: "nostop",
      set: "stop",
      from: 2,
      to: 3,
      cast: [
        { id: "leo", at: "queue2", facing: "left", emotion: "happy" },
        { id: "ida", at: "queue1", facing: "left", emotion: "calm" },
      ],
      props: [
        { id: "coffee", kind: "coffee", heldBy: "leo" },
        { id: "handbag", kind: "handbag", heldBy: "ida" },
      ],
      camera: { type: "two-shot", who: ["leo", "ida"] },
      beats: [
        sfx(2, 0, "traffic", 0.8),
        sfx(2, 0.2, "busBy", 0.9),
        // It comes up behind them: he turns to it and waves it down …
        { ...at(2, 0.5), do: "face", who: "leo", direction: "right" },
        { ...at(2, 0.9), do: "emotion", who: "leo", value: "excited" },
        { ...at(2, 1.0), do: "vehicle", kind: "bus", lane: "near", dir: "left" },
        { ...at(2, 1.2), do: "gesture", who: "leo", clip: "wave" },
        // … and it is gone.
        { ...at(2, 2.75), do: "face", who: "leo", direction: "left" },
        { ...at(2, 2.95), do: "take", who: "leo", target: "left" },
        { ...at(2, 3.5), do: "emotion", who: "leo", value: "angry" },
        { ...at(2, 4.3), do: "look", who: "leo", target: "ida" },
        { ...at(2, 4.4), do: "gesture", who: "leo", clip: "shrug" },
        { ...at(2, 4.7), do: "look", who: "ida", target: "leo" },
        // The whole stop: the pole nobody stands at, a long way behind them.
        { ...at(2, 5.0), do: "camera", ...WIDE, cut: true, lock: true },
        { ...at(2, 5.2), do: "look", who: "ida", target: "wc" },
        { ...at(2, 5.3), do: "emotion", who: "leo", value: "annoyed" },
        { ...at(2, 5.8), do: "gesture", who: "leo", clip: "drink" },
        sfx(2, 6.0, "slurp", 0.9),
        { ...at(2, 7.0), do: "look", who: "leo", target: "coffee" },
      ],
    },
    // 4 ── Occupied: the flush, the door, Gus comes out, Ida goes in ───────────────────────────
    {
      id: "occupied",
      set: "stop",
      from: 3,
      to: 4,
      cast: [
        { id: "leo", at: "queue2", facing: "left", emotion: "annoyed" },
        { id: "ida", at: "queue1", facing: "left", emotion: "calm" },
        // (In the toilet until its door opens; then on his way, out of the picture.)
        { id: "gus", at: "offLeft", facing: "left", emotion: "happy", inside: "wc" },
      ],
      props: [
        { id: "coffee", kind: "coffee", heldBy: "leo" },
        { id: "handbag", kind: "handbag", heldBy: "ida" },
      ],
      // The toilet and its queue.
      camera: { type: "group", who: ["wc", "ida", "leo"] },
      beats: [
        sfx(3, 0, "traffic", 0.7),
        sfx(3, -0.2, "flush", 0.9),
        { ...at(3, 0.3), do: "fixture", id: "wc", value: "vacant" },
        sfx(3, 0.3, "latch", 0.9),
        // The door opens and Gus steps out; it stays open for Ida, who is next.
        { ...at(3, 0.4), do: "enter", who: "gus", from: "wc" },
        sfx(3, 0.42, "creak", 0.8),
        { ...at(3, 0.8), do: "emotion", who: "ida", value: "happy" },
        { ...at(3, 1.05), do: "fx", type: "sparkle", who: "gus" },
        sfx(3, 1.05, "chime", 0.7),
        // She was queuing for the toilet: in she goes, as fast as her legs will carry her.
        { ...at(3, IDA_GO), do: "exit", who: "ida", through: "wc", run: true, until: at(3, IDA_IN) },
        sfx(3, IDA_GO + 0.05, "patter", 0.9),
        { ...at(3, IDA_GO + 0.3), do: "look", who: "leo", target: "ida" },
      ],
    },
    // 4b ── Oh no: the reaction; wide, the door shut, the bus stop far behind him ──────────────
    {
      id: "ohno",
      set: "stop",
      from: 4,
      to: 5,
      cast: [{ id: "leo", at: "queue2", facing: "left", emotion: "annoyed" }],
      props: [{ id: "coffee", kind: "coffee", heldBy: "leo" }],
      // A medium on him, pushed in to a close-up on the "oh no" (the take, then `gape`: eyes wide,
      // brows up, the mouth a shocked O).
      camera: { type: "medium", who: "leo" },
      beats: [
        // The door has just shut behind her: the bolt goes across as the cut lands.
        { ...at(4, -0.25), do: "fixture", id: "wc", value: "vacant" },
        { ...at(4, 0.0), do: "fixture", id: "wc", value: "occupied" },
        sfx(4, 0.0, "latch", 1),
        sfx(4, 0, "traffic", 0.7),
        { ...at(4, 0.15), do: "take", who: "leo", target: "wc", double: true },
        sfx(4, 0.2, "boing", 0.7),
        { ...at(4, 0.72), do: "emotion", who: "leo", value: "gape" },
        { ...at(4, 0.7), do: "camera", type: "push-in", who: "leo", to: "close", duration: 0.8 },
        // The whole stop: he is first in the queue now — for the toilet — and the bus stops over there.
        { ...at(4, 1.6), do: "camera", ...WIDE, cut: true, lock: true },
        { ...at(4, 1.9), do: "look", who: "leo", target: "pole" },
        { ...at(4, 2.4), do: "look", who: "leo", target: "wc" },
        { ...at(4, 2.75), do: "emotion", who: "leo", value: "nervous" },
        { ...at(4, 2.95), do: "look", who: "leo", target: "coffee" },
        { ...at(4, 3.1), do: "fx", type: "sweat", who: "leo" },
      ],
    },
    // 5 ── Torn: he tries the door as the next 88 pulls in at the other end of the stop ────────
    {
      id: "torn",
      set: "stop",
      from: 5,
      to: 6,
      cast: [{ id: "leo", at: "queue2", facing: "left", emotion: "nervous" }],
      props: [{ id: "coffee", kind: "coffee", heldBy: "leo" }],
      camera: WIDE,
      beats: [
        sfx(5, 0, "traffic", 0.7),
        // To the door, and the handle: locked. And again.
        { ...at(5, 0.0), do: "run", who: "leo", to: "wcHandle", until: at(5, 0.75) },
        { ...at(5, 0.85), do: "press", who: "leo", at: "wc.handle" },
        sfx(5, 0.9, "rattle", 0.9),
        { ...at(5, 1.2), do: "fx", type: "sweat", who: "leo" },
        { ...at(5, 2.35), do: "press", who: "leo", at: "wc.handle" },
        sfx(5, 2.4, "rattle", 0.8),
        // Behind his back, a whole picture away: the next 88 pulls in (2.6 s over it), brakes and
        // opens its doors.
        sfx(5, 0.5, "busIn", 0.9),
        { ...at(5, 0.6), do: "vehicle", kind: "bus", lane: "near", dir: "left", id: "bus", stop: "busStop", duration: 2.6 },
        { ...at(5, 3.25), do: "fixture", id: "bus", value: "open" },
        sfx(5, 3.25, "doors", 0.8),
        { ...at(5, 3.3), do: "face", who: "leo", direction: "right" },
        { ...at(5, 3.45), do: "take", who: "leo", target: "bus" },
        { ...at(5, 3.75), do: "camera", type: "close", who: "leo", cut: true, lock: true },
        { ...at(5, 3.85), do: "look", who: "leo", target: "wc" },
        { ...at(5, 4.05), do: "look", who: "leo", target: "bus" },
      ],
    },
    // 6 ── Left behind: he runs for the bus, cannot hold it, and it pulls away past him ────────
    {
      id: "left",
      set: "stop",
      from: 6,
      to: 7,
      cast: [{ id: "leo", at: "wcHandle", facing: "right", emotion: "nervous" }],
      props: [{ id: "coffee", kind: "coffee", heldBy: "leo" }],
      camera: WIDE,
      beats: [
        // The 88 stands at the stop, its doors open (the cut found it so).
        { ...at(6, -0.25), do: "fixture", id: "bus", value: "open", done: true },
        { ...at(6, 1.2), do: "vehicle", kind: "bus", lane: "near", dir: "left", id: "bus", from: "busStop", duration: 2.6 },
        sfx(6, 0, "traffic", 0.7),
        // Leo runs for it. The doors close when he is half-way — and he cannot hold it any longer.
        { ...at(6, 0.1), do: "run", who: "leo", to: "halfway", until: at(6, 1.15) },
        sfx(6, 0.12, "whoosh", 0.7),
        { ...at(6, 0.7), do: "fixture", id: "bus", value: "close" },
        sfx(6, 0.7, "doors", 0.8),
        { ...at(6, 1.15), do: "emotion", who: "leo", value: "wince" },
        sfx(6, 1.15, "busOut", 0.9),
        // Back to the toilet, the bus pulling away past him: still locked.
        { ...at(6, 1.5), do: "run", who: "leo", to: "wcHandle", until: at(6, 2.5) },
        { ...at(6, 2.55), do: "press", who: "leo", at: "wc.handle" },
        sfx(6, 2.6, "rattle", 0.9),
        // The look to the audience, on the saddest trombone.
        { ...at(6, 3.0), do: "view", who: "leo", value: "front" },
        { ...at(6, 3.05), do: "emotion", who: "leo", value: "teary" },
        { ...at(6, 2.95), do: "camera", type: "push-in", who: "leo", to: "close", duration: 2.4 },
        sfx(6, 3.0, "trombone", 0.9),
      ],
    },
  ],
};
