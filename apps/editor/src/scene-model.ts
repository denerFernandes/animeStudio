import { type ActionDef, FX_DURATIONS, type FxType, type LipsyncDoc, type SceneDoc, type ToonDoc } from "@anime-studio/core";

/**
 * The scene dopesheet's model: pure functions over a `SceneDoc` (rows, action spans, edits).
 * The document stays the single source of truth; script actions are addressed by their index in
 * `doc.script` (the engine sorts by `at` when it compiles, so moving an action in time never needs
 * the array reordered).
 */

export type RowKind = "camera" | "actor" | "prop" | "scene" | "audio";

export interface Row {
  id: string;
  kind: RowKind;
  label: string;
  /** Indices into `doc.script`. */
  actions: number[];
}

/** What a scene's assets tell the timeline: characters (clip lengths), audio lengths, lip sync cues. */
export interface TimelineAssets {
  characters?: Record<string, ToonDoc>;
  /** Audio id → length in seconds (decoded files). */
  audioDurations?: Record<string, number>;
  lipsync?: Record<string, LipsyncDoc>;
}

const CAMERA_ACTIONS = new Set(["camera", "shake", "transition"]);

/** Which row an action belongs on. */
export function rowOf(a: ActionDef): string {
  const x = a as ActionDef & { actor?: string; prop?: string };
  if (CAMERA_ACTIONS.has(a.action)) return "camera";
  if (a.action === "sound") return "audio";
  if (x.actor) return `actor:${x.actor}`;
  if (x.prop && a.action !== "fx") return `prop:${x.prop}`;
  return "scene";
}

/**
 * The dopesheet rows: the camera, one row per actor (in the scene's order), one per prop that has
 * actions of its own, the scene row (effects at a point, lighting) and the audio row (`sound`).
 * Actions naming an actor or prop the scene does not declare still get a row, so nothing is hidden.
 */
export function timelineRows(doc: SceneDoc): Row[] {
  const rows = new Map<string, Row>();
  const add = (id: string, kind: RowKind, label: string) => {
    if (!rows.has(id)) rows.set(id, { id, kind, label, actions: [] });
  };
  add("camera", "camera", "Camera");
  for (const a of doc.actors ?? []) add(`actor:${a.id}`, "actor", a.id);
  for (const p of doc.props ?? []) add(`prop:${p.id}`, "prop", p.id);
  add("scene", "scene", "Scene");
  add("audio", "audio", "Audio");
  (doc.script ?? []).forEach((a, i) => {
    const id = rowOf(a);
    if (!rows.has(id)) add(id, id.startsWith("actor:") ? "actor" : "prop", id.slice(id.indexOf(":") + 1));
    rows.get(id)!.actions.push(i);
  });
  // Props without actions of their own stay out of the way.
  return [...rows.values()].filter((r) => r.kind !== "prop" || r.actions.length > 0);
}

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/**
 * How long an action lasts on the timeline (seconds; 0 for an instant one). Explicit `duration`
 * wins; otherwise the engine's defaults: a clip's length over its speed, a walk's distance over
 * its speed (from where the actor was), a line's audio or cues, an effect's default length.
 */
export function actionDuration(doc: SceneDoc, index: number, assets: TimelineAssets = {}): number {
  const a = (doc.script ?? [])[index] as Record<string, unknown> & ActionDef;
  if (!a) return 0;
  const explicit = num(a.duration);
  switch (a.action) {
    case "play": {
      if (explicit !== undefined) return explicit;
      const actor = (doc.actors ?? []).find((x) => x.id === a.actor);
      const charId = actor?.character;
      const clip = charId ? assets.characters?.[charId]?.clips?.[a.clip as string] : undefined;
      if (!clip) return 1;
      if (a.loop ?? clip.loop) return Math.max(0.1, endOfScene(doc) - a.at);
      return clip.duration / (num(a.speed) ?? 1);
    }
    case "walkTo": {
      if (explicit !== undefined) return explicit;
      const from = actorXBefore(doc, a.actor as string, index);
      const to = num(a.x) ?? from;
      return Math.abs(to - from) / (num(a.speed) ?? 220);
    }
    case "say": {
      if (explicit !== undefined) return explicit;
      const audio = a.audio as string | undefined;
      if (audio && assets.audioDurations?.[audio] !== undefined) return assets.audioDurations[audio];
      const cues = (a.cues as { end: number }[] | undefined) ?? (a.lipsync ? (assets.lipsync?.[a.lipsync as string] as { mouthCues?: { end: number }[] } | undefined)?.mouthCues : undefined);
      if (cues?.length) return cues[cues.length - 1].end;
      if (typeof a.text === "string") return Math.max(0.5, a.text.length * 0.07);
      return 1;
    }
    case "sound": {
      if (explicit !== undefined) return explicit;
      const len = assets.audioDurations?.[a.audio as string];
      if (a.loop) return Math.max(0.1, endOfScene(doc) - a.at);
      return len !== undefined ? Math.max(0, len - (num(a.from) ?? 0)) : 1;
    }
    case "fx":
      return explicit ?? FX_DURATIONS[a.type as FxType] ?? 0.8;
    case "pose":
      return explicit ?? 0.3;
    case "camera":
      return explicit ?? 1;
    case "shake":
      return explicit ?? 0.5;
    case "transition":
      return explicit ?? 0.5;
    case "fall":
      return explicit ?? (a.from || a.distance || a.height ? 0.85 : 0.45);
    case "getUp":
      return explicit ?? 1.2;
    case "mount":
    case "reach":
      return explicit ?? 0.3;
    case "lookAt":
      return 0.35;
    default:
      return explicit ?? 0;
  }
}

const endOfScene = (doc: SceneDoc) => doc.duration;

/** Where an actor stands (x) when action `index` starts: its last `walkTo` before it, else its placement. */
export function actorXBefore(doc: SceneDoc, actor: string, index: number): number {
  const script = doc.script ?? [];
  const at = script[index]?.at ?? Infinity;
  let x = (doc.actors ?? []).find((a) => a.id === actor)?.x ?? 0;
  let best = -Infinity;
  script.forEach((a, i) => {
    const w = a as ActionDef & { actor?: string; x?: number };
    if (i === index || w.action !== "walkTo" || w.actor !== actor || w.x === undefined) return;
    if (w.at <= at && w.at >= best) {
      best = w.at;
      x = w.x;
    }
  });
  return x;
}

/** A short label for a block: the action and its main argument. */
export function actionLabel(a: ActionDef): string {
  const x = a as Record<string, unknown>;
  const main =
    x.clip ?? (a.action === "pose" ? `${x.control}=${x.value}` : undefined) ?? x.audio ?? x.text ?? x.type ?? (a.action === "walkTo" ? `x ${x.x}` : undefined) ??
    (a.action === "lookAt" ? (Array.isArray(x.target) ? "point" : (x.target ?? "none")) : undefined) ?? x.channel ?? x.prop ?? x.direction ?? x.side;
  return main === undefined ? a.action : `${a.action} ${String(main)}`;
}

/**
 * Stacks overlapping blocks of a row into sub-lanes: for each `[start, end]` span, the lowest lane
 * where it does not overlap an earlier span (greedy by start time). A looping clip that runs to the
 * end of the scene then sits on its own lane instead of hiding the blocks after it.
 */
export function packLanes(spans: [number, number][]): number[] {
  const order = spans.map((_, i) => i).sort((a, b) => spans[a][0] - spans[b][0] || a - b);
  const ends: number[] = [];
  const lanes = new Array<number>(spans.length).fill(0);
  for (const i of order) {
    const [start, end] = spans[i];
    let lane = ends.findIndex((e) => e <= start + 1e-9);
    if (lane < 0) lane = ends.length;
    ends[lane] = Math.max(end, start);
    lanes[i] = lane;
  }
  return lanes;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Snaps a time to the scene's frames and clamps it into the scene. */
export function snapTime(doc: SceneDoc, t: number): number {
  const fps = doc.fps || 30;
  return r3(Math.max(0, Math.min(doc.duration, Math.round(t * fps) / fps)));
}

const withScript = (doc: SceneDoc, fn: (script: ActionDef[]) => void): SceneDoc => {
  const script = structuredClone(doc.script ?? []);
  fn(script);
  return { ...doc, script };
};

/** Moves action `index` to time `at` (snapped to frames, inside the scene). */
export function moveAction(doc: SceneDoc, index: number, at: number): SceneDoc {
  const a = doc.script?.[index];
  if (!a) return doc;
  const t = snapTime(doc, at);
  if (t === a.at) return doc;
  return withScript(doc, (s) => {
    s[index] = { ...s[index], at: t };
  });
}

/** Moves several actions by the same time offset (keeping their spacing; clamped as a group). */
export function shiftActions(doc: SceneDoc, indices: number[], dt: number): SceneDoc {
  const script = doc.script ?? [];
  const ats = indices.map((i) => script[i]?.at).filter((v): v is number => v !== undefined);
  if (!ats.length) return doc;
  const lo = Math.min(...ats);
  const hi = Math.max(...ats);
  const d = Math.max(-lo, Math.min(doc.duration - hi, dt));
  const fps = doc.fps || 30;
  const step = Math.round(d * fps) / fps;
  if (step === 0) return doc;
  return withScript(doc, (s) => {
    for (const i of indices) if (s[i]) s[i] = { ...s[i], at: r3(s[i].at + step) };
  });
}

/** Adds an action (its `at` snapped); returns the new document and the action's index. */
export function addAction(doc: SceneDoc, action: ActionDef): { doc: SceneDoc; index: number } {
  let index = 0;
  const next = withScript(doc, (s) => {
    s.push({ ...action, at: snapTime(doc, action.at) } as ActionDef);
    index = s.length - 1;
  });
  return { doc: next, index };
}

/** Removes actions by index. */
export function deleteActions(doc: SceneDoc, indices: number[]): SceneDoc {
  const drop = new Set(indices);
  if (!(doc.script ?? []).some((_, i) => drop.has(i))) return doc;
  return { ...doc, script: (doc.script ?? []).filter((_, i) => !drop.has(i)) };
}

/** Replaces action `index` (the whole object: field edits from the inspector). */
export function replaceAction(doc: SceneDoc, index: number, action: ActionDef): SceneDoc {
  if (!doc.script?.[index]) return doc;
  return withScript(doc, (s) => {
    s[index] = action;
  });
}

/** Sets (or, with `undefined`, removes) one field of action `index`. */
export function setActionField(doc: SceneDoc, index: number, key: string, value: unknown): SceneDoc {
  const a = doc.script?.[index];
  if (!a || key === "action") return doc;
  const next = { ...a } as Record<string, unknown>;
  if (value === undefined) delete next[key];
  else next[key] = key === "at" && typeof value === "number" ? snapTime(doc, value) : value;
  return replaceAction(doc, index, next as ActionDef);
}

/** Duplicates action `index` at time `at` (default: right after it). */
export function duplicateAction(doc: SceneDoc, index: number, at?: number): { doc: SceneDoc; index: number } {
  const a = doc.script?.[index];
  if (!a) return { doc, index };
  return addAction(doc, { ...structuredClone(a), at: at ?? a.at + 1 / (doc.fps || 30) });
}

/**
 * A new action of some kind for a row, at time `at`, filled with sensible defaults (the first
 * clip of the actor's character, its first pose control's first value, the first audio…), so it is
 * valid as added and the inspector only needs to adjust it.
 */
export function actionTemplate(doc: SceneDoc, row: string, action: string, at: number, assets: TimelineAssets = {}): ActionDef {
  const base: Record<string, unknown> = { at: snapTime(doc, at), action };
  const actorId = row.startsWith("actor:") ? row.slice(6) : undefined;
  const actor = actorId ? (doc.actors ?? []).find((a) => a.id === actorId) : undefined;
  const ch = actor ? assets.characters?.[actor.character] : undefined;
  if (actorId) base.actor = actorId;
  if (row.startsWith("prop:")) base.prop = row.slice(5);
  const firstAudio = Object.keys(doc.audio ?? {})[0];
  switch (action) {
    case "play": {
      const clips = Object.keys(ch?.clips ?? {});
      base.clip = clips.find((c) => c === "wave") ?? clips[0] ?? "idle";
      break;
    }
    case "walkTo":
      base.x = Math.round((actor?.x ?? doc.width / 2) + doc.width * 0.15);
      base.duration = 1.5;
      break;
    case "pose": {
      // The face first: the `emotion` control when the rig has one (else its first pose control),
      // on `happy` when it has that (else the first pose that is not the neutral one).
      const controls = Object.entries(ch?.controls ?? {}).filter(([, c]) => c.type === "pose");
      const control = controls.find(([id]) => id === "emotion") ?? controls[0];
      base.control = control?.[0] ?? "emotion";
      const poses = control && control[1].type === "pose" ? Object.keys(control[1].poses) : [];
      base.value = poses.find((p) => p === "happy") ?? poses[1] ?? poses[0] ?? "happy";
      break;
    }
    case "say":
      if (firstAudio) {
        base.audio = firstAudio;
        // A line needs its mouth shapes: the lip sync of the same id when the scene has one.
        if (doc.lipsync?.[firstAudio]) base.lipsync = firstAudio;
        else base.text = "Hello!";
      } else {
        base.text = "Hello!";
        base.duration = 1;
      }
      break;
    case "lookAt":
      base.target = (doc.actors ?? []).find((a) => a.id !== actorId)?.id ?? null;
      break;
    case "face":
      base.direction = "left";
      break;
    case "fx":
      base.type = actorId ? "surprise" : "burst";
      if (!actorId) {
        base.x = doc.width / 2;
        base.y = doc.height / 2;
      }
      break;
    case "camera":
      base.x = doc.width / 2;
      base.y = doc.height / 2;
      base.zoom = 1.2;
      base.duration = 1;
      break;
    case "shake":
      base.duration = 0.4;
      base.amount = 8;
      break;
    case "transition":
      base.type = "fade";
      base.duration = 0.5;
      break;
    case "sound":
      if (firstAudio) base.audio = firstAudio;
      break;
    case "impulse":
      base.vector = [400, -600];
      break;
  }
  return base as ActionDef;
}

/** The actions offered when adding to a row. */
export function actionsForRow(kind: RowKind): string[] {
  switch (kind) {
    case "camera":
      return ["camera", "shake", "transition"];
    case "actor":
      return ["play", "walkTo", "say", "pose", "lookAt", "face", "fx", "fall", "getUp"];
    case "prop":
      return ["impulse", "put", "release"];
    case "audio":
      return ["sound"];
    default:
      return ["fx", "light"];
  }
}

/** Indices of the script actions an issue path points at (`script[12] (pose)`, `script[3].x`). */
export function issueActions(path: string): number[] {
  return [...path.matchAll(/script\[(\d+)\]/g)].map((m) => Number(m[1]));
}

/**
 * Peak levels of mono samples for drawing a waveform: `buckets` values in 0–1, each the largest
 * absolute sample in its slice.
 */
export function waveformPeaks(samples: ArrayLike<number>, buckets: number): number[] {
  const out = new Array(Math.max(0, buckets)).fill(0);
  if (!samples.length || buckets <= 0) return out;
  const per = samples.length / buckets;
  for (let b = 0; b < buckets; b++) {
    let peak = 0;
    const end = Math.min(samples.length, Math.floor((b + 1) * per));
    for (let i = Math.floor(b * per); i < end; i++) {
      const v = Math.abs(samples[i]);
      if (v > peak) peak = v;
    }
    out[b] = Math.min(1, peak);
  }
  return out;
}

/** The audio drawn in a block: the id a `say` or `sound` plays and where in the file it starts. */
export function blockAudio(a: ActionDef): { id: string; offset: number } | undefined {
  const x = a as Record<string, unknown>;
  if ((a.action === "say" || a.action === "sound") && typeof x.audio === "string") return { id: x.audio, offset: num(x.from) ?? 0 };
  return undefined;
}

/** Matches a scene's asset paths with files the user picked, by file name (`../characters/pip.toon.json` ← `pip.toon.json`). */
export function matchAssetFiles(paths: Record<string, string> | undefined, fileNames: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  const base = (p: string) => p.split(/[\\/]/).pop()!.toLowerCase();
  for (const [id, path] of Object.entries(paths ?? {})) {
    const name = fileNames.find((f) => base(f) === base(path));
    if (name) out[id] = name;
  }
  return out;
}

/** Actions whose length is their `duration` field (resizable on the dopesheet). */
export const DURATION_ACTIONS = new Set([
  "play", "set", "pose", "walkTo", "fall", "getUp", "mount", "reach", "say", "camera", "transition", "fx", "shake", "sound", "afterimage", "freeze", "stretch", "smear", "scroll", "light",
]);

/** Whether an action's block can be resized to set its `duration`. */
export const canResize = (a: ActionDef | undefined): boolean => !!a && DURATION_ACTIONS.has(a.action);

/**
 * Sets action `index`'s `duration` (resizing its block): snapped to the scene's frames, at least
 * one frame. A `camera` move and the actions taking `min(0)` keep their own minimum of a frame too,
 * so a drag never turns a move into a cut by accident.
 */
export function resizeAction(doc: SceneDoc, index: number, duration: number): SceneDoc {
  const a = doc.script?.[index];
  if (!a || !canResize(a)) return doc;
  const fps = doc.fps || 30;
  const d = r3(Math.max(1, Math.round(duration * fps)) / fps);
  if ((a as { duration?: number }).duration === d) return doc;
  return withScript(doc, (s) => {
    s[index] = { ...s[index], duration: d } as ActionDef;
  });
}
