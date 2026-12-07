/**
 * The episode: a staging, timed lines and a kit to a sequence of scenes.
 */
import { type SceneDoc, compileScene, prefixFrame, evaluateScene, nodeToString, type SequenceDoc } from "@anime-studio/core";
import type { Staging, Line, Kit, Directed, Issue, Block, When, Overlay } from "../types";
import { BlockScene } from "./scene";
import { CROSSFADE, r3, norm } from "./shared";
import { Timeline } from "./timeline";
import { closest } from "./vocabulary";

/**
 * Turns a staging (blocks of continuous action, beats timed to lines and words, cuts and texts)
 * into a toon-sequence with one scene per block. Pure: runs in the browser and in node.
 */
export function direct(staging: Staging, lines: Line[], kit: Kit): Directed {
  const time = new Timeline(lines);
  const issues: Issue[] = [];
  const scenes: Record<string, SceneDoc> = {};
  const starts: Record<string, number> = {};
  const blocks = [...staging.blocks].sort((a, b) => a.from - b.from);
  // The live action (not the inserts): the first live block starts the episode.
  const live = blocks.filter((b) => !b.insert);
  const ids = new Set<string>();
  for (const b of blocks) {
    if (ids.has(b.id)) issues.push({ severity: "error", where: `block ${b.id}`, message: "duplicate block id" });
    ids.add(b.id);
  }
  // Blocks are built in order; one photographed for an album is built first, when asked for.
  const building = new Set<string>();
  const build = (block: Block) => {
    if (scenes[block.id] || building.has(block.id)) return;
    building.add(block.id);
    const bs = new BlockScene(block, kit, time, issues, live[0] === block, photo, block.animation ?? staging.animation, staging.camera?.style === "conversation" ? "conversation" : "dynamic", staging.camera?.cut === "hard");
    // Embedded music beds (`Music.embed`): the block plays its part of each.
    for (const m of staging.music ?? []) {
      if (!m.embed) continue;
      const quiet = () => undefined;
      const start = m.from ? time.at(m.from, quiet) : 0, stop = m.until ? time.at(m.until, quiet) : time.end;
      if (stop > start) bs.beds.push({ src: m.src, start, end: stop, volume: m.volume ?? 0.5, duck: m.duck ?? 0.15, fade: m.fade ?? 1 });
    }
    scenes[block.id] = bs.build();
    starts[block.id] = bs.t0;
  };
  /** A moment of a block as a frozen frame's markup (its camera's picture). */
  const frames = new Map<string, ReturnType<typeof compileScene>>();
  const photo = (id: string, when: When, key: string): string | undefined => {
    const block = blocks.find((b) => b.id === id);
    if (!block) return undefined;
    build(block);
    if (!scenes[id]) return undefined;
    if (!frames.has(id)) frames.set(id, compileScene(scenes[id], { characters: kit.characters } as never));
    const sc = frames.get(id)!;
    const f = prefixFrame(evaluateScene(sc, Math.max(0, Math.min(sc.duration - 0.01, time.at(when) - starts[id]))), key);
    return (f.background ? `<rect width="${f.width}" height="${f.height}" fill="${f.background}"/>` : "") + (f.defs ? `<defs>${f.defs}</defs>` : "") + f.nodes.map(nodeToString).join("");
  };
  for (const block of blocks) build(block);
  // Coverage: the live blocks must follow each other.
  for (let i = 1; i < live.length; i++) if (live[i].from !== live[i - 1].to) issues.push({ severity: "warning", where: `block ${live[i].id}`, message: `starts at line ${live[i].from}, the previous block ends at ${live[i - 1].to}` });

  // Timeline: live blocks, with replay cuts spliced in.
  type Seg = { t0: number; t1: number; scene: string; from: number; mute?: boolean; transition?: string; speed?: number; overlay?: "vhs" };
  // Between live blocks: a straight cut, unless the block asks for a transition.
  // A block's shot starts at its first line (the cut on the beat); its lead before that line is in the
  // scene (the shot starts inside it), not on screen early.
  const cutAt = (b: Block) => (b.from <= 0 ? 0 : time.at({ line: b.from }));
  const segs: Seg[] = live.map((b, i) => ({ t0: i === 0 ? 0 : cutAt(b), t1: i + 1 < live.length ? cutAt(live[i + 1]) : time.end, scene: b.id, from: i === 0 ? 0 : cutAt(b) - starts[b.id], transition: i > 0 ? b.transition : undefined }));
  // A cut near a block's first line is on it, and one ending just before a block or the end runs to
  // it: no sliver of a shot either side.
  const snap = (t: number) => {
    for (const b of live) if (Math.abs(cutAt(b) - t) < 0.3) return cutAt(b);
    if (Math.abs(time.end - t) < 0.7) return time.end;
    return t;
  };
  // (A word a line does not have is reported; the moment falls on the line.)
  const at = (w: When, where: string) => time.at(w, (message) => issues.push({ severity: "warning", where, message }));
  for (const c of [...(staging.cuts ?? [])].sort((a, b) => a.line - b.line)) {
    const t0 = snap(at(c, `cut at line ${c.line}`));
    const t1 = snap(c.until ? at(c.until, `cut at line ${c.line}`) : time.at({ line: c.line, end: true }));
    // Back to the live action: a straight cut unless the cut says how (`transitionOut`).
    const back = c.transitionOut;
    if (c.rewind) {
      // The tape rewinds: what was shown from the target up to the cut plays backwards, fast.
      const gT = at(c.rewind as When, `cut at line ${c.line}`);
      if (gT >= t0) {
        issues.push({ severity: "error", where: `cut at line ${c.line}`, message: `rewind must go back to a moment before the cut (line ${c.rewind.line} is not before line ${c.line})` });
        continue;
      }
      const spd = (t0 - gT) / Math.max(0.1, t1 - t0);
      const rewound: Seg[] = [];
      let cursor = t0;
      for (const s of [...segs].sort((a, b) => b.t0 - a.t0)) {
        const a = Math.max(s.t0, gT), b = Math.min(s.t1, t0);
        if (b <= a) continue;
        const dur = (b - a) / spd;
        rewound.push({ t0: cursor, t1: cursor + dur, scene: s.scene, from: s.from + (b - s.t0), mute: true, speed: -spd, overlay: "vhs" });
        cursor += dur;
      }
      const out: Seg[] = [];
      for (const s of segs) {
        if (s.t1 <= t0 || s.t0 >= t1) out.push(s);
        else {
          if (s.t0 < t0) out.push({ ...s, t1: t0 });
          if (s.t1 > t1) out.push({ ...s, t0: t1, from: s.from + (t1 - s.t0), transition: back, mute: s.mute });
        }
      }
      if (rewound[0] && c.transition) rewound[0].transition = c.transition;
      segs.splice(0, segs.length, ...[...out, ...rewound].sort((a, b) => a.t0 - b.t0));
      continue;
    }
    if (c.insert) {
      // An insert block, in step with the lines it is timed on.
      const ins = blocks.find((b) => b.id === c.insert);
      if (!ins || !ins.insert) {
        issues.push({ severity: "error", where: `cut at line ${c.line}`, message: `"${c.insert}" is not an insert block (a block with insert: true)${closest(c.insert, blocks.filter((b) => b.insert).map((b) => b.id))}` });
        continue;
      }
      // In step with the lines (cut in at the insert's first line: its lead is skipped, on the beat).
      const cut: Seg = { t0, t1, scene: ins.id, from: Math.max(0, t0 - starts[ins.id]), transition: c.transition ?? "cut" };
      const out: Seg[] = [];
      for (const s of segs) {
        if (s.t1 <= t0 || s.t0 >= t1) out.push(s);
        else {
          if (s.t0 < t0) out.push({ ...s, t1: t0 });
          if (s.t1 > t1) out.push({ ...s, t0: t1, from: s.from + (t1 - s.t0), transition: back, mute: s.mute });
        }
      }
      segs.splice(0, segs.length, ...[...out, cut].sort((a, b) => a.t0 - b.t0));
      continue;
    }
    const replay = c.replay;
    if (!replay) {
      issues.push({ severity: "error", where: `cut at line ${c.line}`, message: "a cut needs `replay` or `rewind`" });
      continue;
    }
    const src = blocks.find((b) => b.id === replay.block);
    if (!src) {
      issues.push({ severity: "error", where: `cut at line ${c.line}`, message: `unknown block "${replay.block}"` });
      continue;
    }
    const from = at(replay, `cut at line ${c.line}`) - starts[src.id];
    const cut: Seg = { t0, t1, scene: src.id, from: Math.max(0, from), mute: true, transition: c.transition ?? "flash" };
    const out: Seg[] = [];
    for (const s of segs) {
      if (s.t1 <= t0 || s.t0 >= t1) out.push(s);
      else {
        if (s.t0 < t0) out.push({ ...s, t1: t0 });
        if (s.t1 > t1) out.push({ ...s, t0: t1, from: s.from + (t1 - s.t0), transition: back ?? "flash", mute: s.mute });
      }
    }
    out.push(cut);
    segs.splice(0, segs.length, ...out.sort((a, b) => a.t0 - b.t0));
  }
  // Shots must tile the timeline: close the gaps (between lines, before the first block).
  segs.sort((a, b) => a.t0 - b.t0);
  if (segs.length) segs[0].t0 = 0;
  for (let i = 1; i < segs.length; i++) if (segs[i].t0 > segs[i - 1].t1) segs[i - 1].t1 = segs[i].t0;
  if (segs.length) segs[segs.length - 1].t1 = Math.max(segs[segs.length - 1].t1, time.end);
  // No slivers: a shot under 0.4 s (not a rewind's) goes into the one before it (or after it).
  for (let i = 0; i < segs.length; i++) {
    const g = segs[i];
    if (g.t1 - g.t0 >= 0.4 || g.speed !== undefined || segs.length < 2) continue;
    if (i > 0 && segs[i - 1].speed === undefined) segs[i - 1].t1 = g.t1;
    else if (i + 1 < segs.length && segs[i + 1].speed === undefined) {
      const n = segs[i + 1];
      n.from = Math.max(0, n.from - (n.t0 - g.t0));
      n.t0 = g.t0;
      n.transition = g.transition;
    } else continue;
    segs.splice(i--, 1);
  }
  const shots = segs
    .filter((s) => s.t1 - s.t0 > 0.02)
    .map((s, i) => {
      // A crossfade overlaps the shots: the sequence starts this one `duration` early, over the end
      // of the one before. So that the timeline stays on the dialogue (everything after would come
      // `duration` early — the mouths before the voices), the shot begins that much earlier in its
      // scene and lasts that much longer: at the cut its scene time is what the cut asked for. A
      // scene with no room before the cut gets a shorter crossfade. (The first shot cannot fade in
      // from a shot before it.)
      const cross = s.transition === "crossfade" && i > 0 ? Math.min(CROSSFADE, s.from) : 0;
      const type = cross > 0 || s.transition !== "crossfade" ? s.transition : "cut";
      return {
        scene: s.scene,
        from: r3(s.from - cross),
        duration: r3(s.t1 - s.t0 + cross),
        ...(s.mute ? { muteSpeech: true } : {}),
        ...(s.speed !== undefined ? { speed: r3(s.speed) } : {}),
        ...(s.overlay ? { overlay: s.overlay } : {}),
        ...(type && type !== "cut" ? { transition: { type, duration: type === "flash" ? 0.3 : type === "crossfade" ? r3(cross) : 0.6, ...(type === "flash" ? { color: "#ffffff" } : {}) } } : {}),
      };
    });
  const sequence = {
    format: "toon-sequence",
    version: 1,
    width: kit.width ?? 1920,
    height: kit.height ?? 1080,
    fps: kit.fps ?? 30,
    scenes: Object.fromEntries(Object.keys(scenes).map((id) => [id, id])),
    shots,
  } as unknown as SequenceDoc;

  // On-screen texts: fixed at the top, while their line plays.
  const overlays: Overlay[] = [];
  for (const t of staging.texts ?? []) {
    const from = time.at({ line: t.line });
    const to = t.until ? at(t.until, `text "${t.text}"`) : Math.max(time.at({ line: t.line, end: true }), from + 1.6);
    overlays.push({ text: t.text, from: r3(from), to: r3(to), row: 0 });
  }
  overlays.sort((a, b) => a.from - b.from);
  const inCut = (t: number) => (staging.cuts ?? []).some((c) => time.at(c) <= t + 0.01 && (c.until ? time.at(c.until) : time.at({ line: c.line, end: true })) >= t);
  for (let i = 1; i < overlays.length; i++) {
    const prev = overlays[i - 1], cur = overlays[i];
    if (cur.from < prev.to) {
      cur.row = prev.row + 1;
      const max = inCut(cur.from) ? 2 : 1;
      if (cur.row + 1 > max)
        issues.push({ severity: "error", where: `text "${cur.text}" (line ${staging.texts!.find((t) => t.text === cur.text)?.line})`, message: `overlaps "${prev.text}": at most ${max === 1 ? "one text at a time (two only during a recap replay)" : "two texts at once"}` });
    }
  }
  // Music beds: full when nobody speaks, ducked under the dialogue (songs keep it up).
  const end = time.end;
  const music = (staging.music ?? []).flatMap((m) => {
    const start = m.from ? time.at(m.from, (msg) => issues.push({ severity: "warning", where: `music ${m.src}`, message: msg })) : 0, stop = m.until ? time.at(m.until, (msg) => issues.push({ severity: "warning", where: `music ${m.src}`, message: msg })) : end;
    if (stop <= start) {
      issues.push({ severity: "error", where: `music ${m.src}`, message: `ends (until, ${stop.toFixed(2)} s) before it starts (from, ${start.toFixed(2)} s): not played` });
      return [];
    }
    const vol = m.volume ?? 0.5, duck = m.duck ?? 0.15, fade = m.fade ?? 1;
    const speech = lines.filter((l) => l.text && !l.song && norm(l.speaker) !== "song" && norm(l.speaker) !== "sfx" && l.e > start && l.s < stop);
    // Spans of speech (lines closer than a second are one span: the music does not pump between them).
    const spans: [number, number][] = [];
    for (const l of speech) {
      const last = spans[spans.length - 1];
      if (last && l.s - last[1] < 1) last[1] = Math.max(last[1], l.e);
      else spans.push([l.s, l.e]);
    }
    // Level: ducked over each span (0.25 s down before, 0.45 s back up after), times the fades.
    const level = (t: number) => {
      let k = 0;
      for (const [a, b] of spans) k = Math.max(k, t < a - 0.25 || t > b + 0.7 ? 0 : t < a ? (t - (a - 0.25)) / 0.25 : t <= b + 0.25 ? 1 : 1 - (t - (b + 0.25)) / 0.45);
      const f = Math.min(1, Math.max(0, (t - start) / fade), Math.max(0, (stop - t) / fade));
      return f * (vol + (duck - vol) * k);
    };
    const sorted: [number, number][] = [];
    for (let t = start; t <= stop + 1e-6; t += 0.05) {
      const v = r3(level(t));
      // Keep only the keys where the curve bends.
      if (sorted.length >= 2) {
        const [[t0, v0], [t1, v1]] = sorted.slice(-2);
        if (Math.abs(v0 + ((v1 - v0) * (t - t0)) / (t1 - t0) - v) < 1e-3 && Math.abs(v1 - v0 - (v - v1) * ((t1 - t0) / (t - t1))) < 1e-3) {
          sorted[sorted.length - 1] = [r3(t), v];
          continue;
        }
      }
      sorted.push([r3(t), v]);
    }
    return [{ src: m.src, start: r3(start), end: r3(stop), volume: sorted }];
  });
  return { sequence, scenes, overlays, issues, music };
}

/** Episode time where a block's scene starts (the first block starts at 0). */
export function blocks0(staging: Staging, time: Timeline, block: Block) {
  const first = staging.blocks.filter((b) => !b.insert).sort((a, b) => a.from - b.from)[0];
  return block === first ? 0 : time.blockStart(block);
}
