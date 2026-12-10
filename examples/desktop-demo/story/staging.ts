/**
 * "The Queue" — the staging for the director: seven blocks, one per shot (one scene each in the
 * project), timed on seven sound lines (the film is wordless: every line is a sound cue, `speaker:
 * "sfx"`). Beats hang on the lines with an `offset` in seconds.
 *
 * Beat sheet (36 s, 16:9)
 *   1 Late        0.0– 5.0  Main Street, morning traffic. Leo runs along the shops with a big
 *                            coffee, the camera running with him.
 *   2 The queue   5.0–11.0  The bus stop. A little old lady, Ida, stands by the stop's sign in front
 *                            of a portable toilet. Leo runs in and lines up behind her. Sips.
 *   3 No stop    11.0–18.5  The 88 comes … and drives straight past. Leo waves after it, too late;
 *                            shrugs at Ida, who does not care. He sits on the bench and finishes
 *                            his coffee.
 *   4 Occupied   18.5–21.8  A flush. The toilet's door opens: Gus steps out, relieved
 *                            (sparkles). Ida walks in — she was queuing for the toilet.
 *   4b Oh no     21.8–25.5  Leo's double take into a scared "oh no", the camera pushing in. Wide: the door
 *                            shut, he looks at his empty cup… and now he needs to go.
 *   5 Torn       25.5–30.0  Leo hurries to the toilet: locked, occupied. Gus waves down the next 88,
 *                            which pulls in and opens its doors. Leo looks at the bus, at the door,
 *                            at the bus.
 *   6 Left       30.0–36.0  The doors close, the bus pulls away. Leo stays, pacing at the toilet
 *                            door, wincing; then he turns to us, teary, as the camera pushes in.
 *                            Held, with a sad "wah-wah-wah-waah".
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
const sfx = (line: number, dt: number, name: string, volume = 1) => ({ ...at(line, dt), do: "sound", src: `sfx:${name}`, volume });

export const STAGING: Staging = {
  animation: { anticipation: 1, life: 1, arcs: 1 },
  camera: { cut: "hard" },
  music: [{ src: "music:bed", volume: 0.42, duck: 0.88, fade: 0.8, embed: true }],
  blocks: [
    // 1 ── Late: Main Street, the run with the camera following ──────────────────────────────
    {
      id: "late",
      set: "avenue",
      from: 0,
      to: 1,
      cast: [{ id: "leo", at: "corner", emotion: "determined", enter: { line: 0, offset: 0.15, from: "left", run: true } }],
      props: [{ id: "coffee", kind: "coffee", heldBy: "leo" }],
      camera: { type: "wide" },
      beats: [
        { ...at(0, 0.9), do: "camera", type: "follow", who: "leo" },
        { ...at(0, 0.3), do: "vehicle", kind: "car", lane: "near", dir: "left", color: "#4f8fd8" },
        { ...at(0, 1.7), do: "vehicle", kind: "car", lane: "far", dir: "right", color: "#e3b04b" },
        { ...at(0, 2.9), do: "vehicle", kind: "car", lane: "near", dir: "left", color: "#9cc28a" },
        { ...at(0, 3.8), do: "vehicle", kind: "car", lane: "far", dir: "right", color: "#e2584a" },
        sfx(0, 0, "traffic", 0.7),
        sfx(0, 0.25, "carBy", 0.6),
        sfx(0, 2.85, "carBy", 0.6),
      ],
    },
    // 2 ── The queue: Ida by the stop's sign, Leo lines up behind her ─────────────────────────
    {
      id: "queue",
      set: "stop",
      from: 1,
      to: 2,
      cast: [
        { id: "leo", at: "queue2", facing: "right", emotion: "determined", enter: { line: 1, offset: 0.05, from: "left", run: true } },
        { id: "ida", at: "queue1", facing: "right", emotion: "calm" },
      ],
      props: [
        { id: "coffee", kind: "coffee", heldBy: "leo" },
        { id: "handbag", kind: "handbag", heldBy: "ida" },
      ],
      camera: { type: "wide" },
      beats: [
        sfx(1, 0, "traffic", 0.55),
        { ...at(1, 3.5), do: "look", who: "ida", target: "leo" },
        { ...at(1, 3.6), do: "emotion", who: "leo", value: "happy" },
        { ...at(1, 3.8), do: "look", who: "leo", target: "pole" },
        { ...at(1, 4.3), do: "camera", type: "two-shot", who: ["leo", "ida"], cut: true, lock: true },
        { ...at(1, 4.5), do: "look", who: "ida", target: "wc" },
        { ...at(1, 4.6), do: "gesture", who: "leo", clip: "drink" },
        sfx(1, 4.9, "sip", 0.9),
      ],
    },
    // 3 ── No stop: the 88 drives past; Leo sits down and finishes his coffee ──────────────────
    {
      id: "nostop",
      set: "stop",
      from: 2,
      to: 3,
      cast: [
        { id: "leo", at: "queue2", facing: "right", emotion: "happy" },
        { id: "ida", at: "queue1", facing: "right", emotion: "calm" },
      ],
      props: [
        { id: "coffee", kind: "coffee", heldBy: "leo" },
        { id: "handbag", kind: "handbag", heldBy: "ida" },
      ],
      camera: { type: "two-shot", who: ["leo", "ida"] },
      beats: [
        sfx(2, 0, "traffic", 0.5),
        sfx(2, 0.2, "busBy", 1),
        { ...at(2, 0.5), do: "look", who: "leo", target: "right" },
        { ...at(2, 0.9), do: "emotion", who: "leo", value: "excited" },
        { ...at(2, 1.0), do: "vehicle", kind: "bus", lane: "near", dir: "left" },
        { ...at(2, 2.7), do: "take", who: "leo", target: "left" },
        { ...at(2, 3.0), do: "gesture", who: "leo", clip: "wave" },
        { ...at(2, 3.3), do: "emotion", who: "leo", value: "angry" },
        { ...at(2, 4.3), do: "look", who: "leo", target: "ida" },
        { ...at(2, 4.4), do: "gesture", who: "leo", clip: "shrug" },
        { ...at(2, 4.7), do: "look", who: "ida", target: "leo" },
        { ...at(2, 5.2), do: "look", who: "ida", target: "wc" },
        { ...at(2, 5.0), do: "camera", type: "wide", cut: true, lock: true },
        { ...at(2, 5.3), do: "emotion", who: "leo", value: "annoyed" },
        { ...at(2, 5.4), do: "sit", who: "leo", on: "benchR" },
        { ...at(2, 6.9), do: "gesture", who: "leo", clip: "drink" },
        sfx(2, 7.1, "slurp", 0.9),
      ],
    },
    // 4 ── Occupied: the flush, the door, Gus comes out, Ida goes in; Leo's double take ───────
    {
      id: "occupied",
      set: "stop",
      from: 3,
      to: 4,
      cast: [
        { id: "leo", at: "benchR", facing: "right", emotion: "annoyed" },
        { id: "ida", at: "queue1", facing: "right", emotion: "calm" },
        // (In the toilet until its door opens.)
        { id: "gus", at: "aside", facing: "right", emotion: "happy", inside: "wc" },
      ],
      props: [
        { id: "coffee", kind: "coffee", heldBy: "leo" },
        { id: "handbag", kind: "handbag", heldBy: "ida" },
      ],
      camera: { type: "medium", who: "ida" },
      beats: [
        // (Off the picture: he sits back down where the last shot left him.)
        { ...at(3, -0.25), do: "sit", who: "leo", on: "benchR" },
        sfx(3, 0, "traffic", 0.4),
        sfx(3, 0.35, "flush", 1),
        { ...at(3, 1.1), do: "fixture", id: "wc", value: "vacant" },
        sfx(3, 1.15, "latch", 0.9),
        // The door opens and Gus steps out, to his mark; it stays open for Ida, who goes in — she
        // was queuing for the toilet (the shot ends as she steps through).
        { ...at(3, 1.25), do: "enter", who: "gus", from: "wc" },
        sfx(3, 1.3, "creak", 0.7),
        { ...at(3, 2.4), do: "fx", type: "sparkle", who: "gus" },
        { ...at(3, 2.3), do: "exit", who: "ida", through: "wc" },
      ],
    },
    // 4b ── Oh no: the reaction (Ida is inside now: `inside`; the door shuts off the picture) ───
    {
      id: "ohno",
      set: "stop",
      from: 4,
      to: 5,
      cast: [
        { id: "leo", at: "benchR", facing: "right", emotion: "annoyed" },
        { id: "gus", at: "aside", facing: "right", emotion: "happy" },
        { id: "ida", inside: "wc" },
      ],
      props: [
        { id: "coffee", kind: "coffee", heldBy: "leo" },
        { id: "handbag", kind: "handbag", heldBy: "ida" },
      ],
      // A medium on him seated, pushed in to a close-up on the "oh no" (the take, then `gape`: eyes
      // wide, brows up, the mouth a shocked O).
      camera: { type: "medium", who: "leo" },
      beats: [
        { ...at(4, -0.25), do: "sit", who: "leo", on: "benchR" },
        sfx(4, 0, "traffic", 0.4),
        { ...at(4, 0.05), do: "take", who: "leo", target: "wc", double: true },
        sfx(4, 0.1, "boing", 0.7),
        { ...at(4, 0.62), do: "emotion", who: "leo", value: "gape" },
        { ...at(4, 0.6), do: "camera", type: "push-in", who: "leo", to: "close", duration: 0.9 },
        sfx(4, 0.7, "latch", 0.9),
        { ...at(4, 1.6), do: "camera", type: "wide", cut: true, lock: true },
        { ...at(4, 1.7), do: "look", who: "leo", target: "coffee" },
        { ...at(4, 2.0), do: "emotion", who: "leo", value: "nervous" },
        { ...at(4, 2.1), do: "fx", type: "sweat", who: "leo" },
        { ...at(4, 2.5), do: "getUp", who: "leo" },
      ],
    },
    // 5 ── Torn: the toilet is taken; the next 88 pulls in for Gus ────────────────────────────
    {
      id: "torn",
      set: "stop",
      from: 5,
      to: 6,
      cast: [
        { id: "leo", at: "benchR", facing: "right", emotion: "nervous" },
        { id: "gus", at: "aside", facing: "right", emotion: "happy" },
      ],
      props: [
        { id: "coffee", kind: "coffee", heldBy: "leo" },
      ],
      camera: { type: "wide" },
      beats: [
        sfx(5, 0, "traffic", 0.4),
        { ...at(5, 0.0), do: "run", who: "leo", to: "queue1" },
        { ...at(5, 0.3), do: "gesture", who: "gus", clip: "wave" },
        sfx(5, 0.5, "busIn", 1),
        // The next 88 pulls in (2.6 s over it), brakes at the stop and opens its doors.
        { ...at(5, 0.6), do: "vehicle", kind: "bus", lane: "near", dir: "left", id: "bus", stop: "busStop", duration: 2.6 },
        { ...at(5, 3.25), do: "fixture", id: "bus", value: "open" },
        { ...at(5, 1.6), do: "fx", type: "sweat", who: "leo" },
        { ...at(5, 2.0), do: "look", who: "leo", target: "gus" },
        sfx(5, 3.25, "doors", 0.9),
        { ...at(5, 2.9), do: "camera", type: "close", who: "leo", cut: true, lock: true },
        { ...at(5, 3.4), do: "look", who: "leo", target: "wc" },
        { ...at(5, 3.9), do: "look", who: "leo", target: "gus" },
      ],
    },
    // 6 ── Left behind: the doors close, the bus pulls away; Leo stays at the toilet door ─────
    {
      id: "left",
      set: "stop",
      from: 6,
      to: 7,
      cast: [{ id: "leo", at: "queue1", facing: "right", emotion: "nervous" }],
      props: [{ id: "coffee", kind: "coffee", heldBy: "leo" }],
      camera: { type: "wide" },
      beats: [
        // The 88 stands at the stop, its doors open (the cut found it so); they close at 0.2 and
        // it pulls away at 1.1.
        { ...at(6, -0.25), do: "fixture", id: "bus", value: "open", done: true },
        { ...at(6, 0.2), do: "fixture", id: "bus", value: "close" },
        { ...at(6, 1.1), do: "vehicle", kind: "bus", lane: "near", dir: "left", id: "bus", from: "busStop", duration: 2.6 },
        sfx(6, 0, "traffic", 0.4),
        sfx(6, 0.2, "doors", 0.9),
        sfx(6, 1.05, "busOut", 1),
        { ...at(6, 0.5), do: "look", who: "leo", target: "left" },
        // Pacing at the toilet door, then the look to the audience.
        { ...at(6, 1.5), do: "emotion", who: "leo", value: "wince" },
        { ...at(6, 1.6), do: "walk", who: "leo", to: { mark: "queue1", dx: -130 } },
        { ...at(6, 2.4), do: "walk", who: "leo", to: "queue1" },
        { ...at(6, 2.6), do: "fx", type: "sweat", who: "leo" },
        { ...at(6, 3.15), do: "view", who: "leo", value: "front" },
        { ...at(6, 3.2), do: "emotion", who: "leo", value: "teary" },
        { ...at(6, 3.0), do: "camera", type: "push-in", who: "leo", duration: 2.0 },
      ],
    },
  ],
};
