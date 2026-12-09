import { type CompiledScene, type CompiledSequence, type Issue, type SequenceDoc, evaluateScene, frameToSVG, sequenceAudio, validateSequence } from "@anime-studio/core";
import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { type LoadedAudio, loadClipAudio } from "../../engine/audio";
import { type ProjectSource, type SequenceScenes, buildSequence, loadScene, loadSequenceScenes, sceneDurations, sequenceWarnings } from "../../engine/load";
import type { MixClip } from "../../engine/mix";
import { projectStore, useProject } from "../../project/store";
import { type ShotLayout, layout } from "./model";

/** The project's documents as the engine loader reads them (open ones with their unsaved edits). */
export function projectSource(): ProjectSource | null {
  const s = projectStore().getState();
  if (!s.dir) return null;
  const docs = s.docs;
  return { host: s.host, dir: s.dir, open: (f) => docs[f]?.doc, revision: s.revision };
}

/** What the editor knows about an open sequence. */
export interface SequenceData {
  /** The scenes the shots use, loaded (or why not), `null` while the first load runs. */
  scenes: SequenceScenes | null;
  durations: Record<string, number>;
  /** The shots on the timeline (a fallback length for scenes not loaded). */
  shots: ShotLayout[];
  compiled: CompiledSequence | null;
  /** Why the sequence cannot be played (a missing scene, an invalid document). */
  error: string | null;
  /** Engine validation of the document. */
  issues: Issue[];
  warnings: string[];
  clips: MixClip[];
  audio: Map<string, LoadedAudio>;
  audioProblems: string[];
}

/** Loads a sequence's scenes (again when they or their characters change) and compiles it on every edit. */
export function useSequenceData(file: string, doc: SequenceDoc): SequenceData {
  const revision = useProject((s) => s.revision);
  // Open scenes and characters: their unsaved edits show in the preview.
  const openDeps = useProject(useShallow((s) => Object.values(s.docs).filter((d) => d.kind === "scene" || d.kind === "character").map((d) => d.doc)));
  const needs = doc.shots.map((s) => `${s.scene}${s.muteSpeech ? "\u0000m" : ""}`).sort().join("|");
  const [scenes, setScenes] = useState<SequenceScenes | null>(null);
  useEffect(() => {
    const src = projectSource();
    if (!src) return;
    let alive = true;
    void loadSequenceScenes(src, file, doc).then((s) => alive && setScenes(s));
    return () => {
      alive = false;
    };
    // `doc` is read for its scenes map and shot needs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, doc.scenes, needs, revision, openDeps]);

  const durations = useMemo(() => (scenes ? sceneDurations(scenes) : {}), [scenes]);
  const shots = useMemo(() => layout(doc, (id) => durations[id]), [doc, durations]);
  const issues = useMemo(() => {
    const v = validateSequence(doc);
    return v.issues;
  }, [doc]);
  const { compiled, error } = useMemo(() => {
    if (!scenes) return { compiled: null, error: null };
    try {
      return { compiled: buildSequence(doc, scenes), error: null };
    } catch (e) {
      return { compiled: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [doc, scenes]);
  const clips = useMemo(() => (compiled ? sequenceAudio(compiled) : []), [compiled]);
  const srcKey = [...new Set(clips.map((c) => c.src))].sort().join("\u0000");
  const [audio, setAudio] = useState<{ files: Map<string, LoadedAudio>; problems: string[] }>({ files: new Map(), problems: [] });
  useEffect(() => {
    const src = projectSource();
    if (!src || !srcKey) return setAudio({ files: new Map(), problems: [] });
    let alive = true;
    void loadClipAudio(src.host, srcKey.split("\u0000"), revision).then((r) => alive && setAudio(r));
    return () => {
      alive = false;
    };
  }, [srcKey, revision]);
  const warnings = useMemo(() => (scenes ? sequenceWarnings(scenes) : []), [scenes]);
  return { scenes, durations, shots, compiled, error, issues, warnings, clips, audio: audio.files, audioProblems: audio.problems };
}

// Posters ------------------------------------------------------------------------------------------

const posters = new WeakMap<CompiledScene, Map<number, string>>();

/** A scene's frame at `t` as an image URL (an SVG data URL, cached per compiled scene and time). */
export function posterOf(scene: CompiledScene, t: number): string | null {
  let byTime = posters.get(scene);
  if (!byTime) posters.set(scene, (byTime = new Map()));
  const key = Math.round(t * 100) / 100;
  let url = byTime.get(key);
  if (url === undefined) {
    try {
      url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(frameToSVG(evaluateScene(scene, Math.max(0, Math.min(scene.duration, key)))))}`;
    } catch {
      url = "";
    }
    byTime.set(key, url);
  }
  return url || null;
}

/** The project's scenes, compiled for the bin's posters (loaded lazily, one by one). */
export function useScenePoster(file: string): { url: string | null; duration: number | null; error: string | null } {
  const revision = useProject((s) => s.revision);
  const open = useProject((s) => s.docs[file]?.doc);
  const [state, setState] = useState<{ url: string | null; duration: number | null; error: string | null }>({ url: null, duration: null, error: null });
  useEffect(() => {
    const src = projectSource();
    if (!src) return;
    let alive = true;
    loadScene(src, file).then(
      (s) => alive && setState({ url: posterOf(s.compiled, Math.min(1, s.compiled.duration / 2)), duration: s.compiled.duration, error: null }),
      (e: unknown) => alive && setState({ url: null, duration: null, error: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      alive = false;
    };
  }, [file, revision, open]);
  return state;
}
