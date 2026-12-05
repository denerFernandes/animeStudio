import { type LipsyncDoc, type SceneDoc, type ToonDoc, validateToon } from "@anime-studio/core";
import { matchAssetFiles, waveformPeaks } from "./scene-model";

/** Waveform resolution: peaks per second of audio. */
export const PEAKS_PER_SECOND = 200;

export interface LoadedAudio {
  buffer: AudioBuffer;
  /** `PEAKS_PER_SECOND` peaks per second, 0–1. */
  peaks: number[];
}

/** What the scene workspace has loaded for a scene's references (by the scene's ids). */
export interface SceneFiles {
  characters: Record<string, ToonDoc>;
  lipsync: Record<string, LipsyncDoc>;
  audio: Record<string, LoadedAudio>;
  /** Problems loading files (not found, invalid). */
  problems: string[];
}

export const emptyFiles = (): SceneFiles => ({ characters: {}, lipsync: {}, audio: {}, problems: [] });

let audioContext: AudioContext | null = null;
export function sharedAudioContext(): AudioContext {
  audioContext ??= new AudioContext();
  return audioContext;
}

async function decodeAudio(bytes: ArrayBuffer): Promise<LoadedAudio> {
  const buffer = await sharedAudioContext().decodeAudioData(bytes);
  const data = buffer.getChannelData(0);
  return { buffer, peaks: waveformPeaks(data, Math.max(1, Math.ceil(buffer.duration * PEAKS_PER_SECOND))) };
}

/** A source of file contents by name (files the user picked, or URLs of bundled examples). */
export interface FileSource {
  names: string[];
  text(name: string): Promise<string>;
  bytes(name: string): Promise<ArrayBuffer>;
}

export function sourceFromFiles(files: File[]): FileSource {
  const byName = new Map(files.map((f) => [f.name, f]));
  return { names: [...byName.keys()], text: (n) => byName.get(n)!.text(), bytes: (n) => byName.get(n)!.arrayBuffer() };
}

export function sourceFromUrls(urls: Record<string, string>): FileSource {
  return {
    names: Object.keys(urls),
    text: async (n) => (await fetch(urls[n])).text(),
    bytes: async (n) => (await fetch(urls[n])).arrayBuffer(),
  };
}

/**
 * Loads the characters, lip sync files and audio a scene references from a file source, matched
 * by file name; adds to what `previous` already has (so files can be picked in several goes).
 */
export async function loadSceneFiles(doc: SceneDoc, source: FileSource, previous: SceneFiles = emptyFiles()): Promise<SceneFiles> {
  const out: SceneFiles = { characters: { ...previous.characters }, lipsync: { ...previous.lipsync }, audio: { ...previous.audio }, problems: [] };
  const chars = matchAssetFiles(doc.characters, source.names);
  for (const [id, name] of Object.entries(chars)) {
    try {
      const r = validateToon(JSON.parse(await source.text(name)));
      if (r.ok) out.characters[id] = r.value;
      else out.problems.push(`${name}: ${r.issues.find((i) => i.severity === "error")?.message ?? "invalid character"}`);
    } catch (e) {
      out.problems.push(`${name}: ${(e as Error).message}`);
    }
  }
  for (const [id, name] of Object.entries(matchAssetFiles(doc.lipsync, source.names))) {
    try {
      out.lipsync[id] = JSON.parse(await source.text(name)) as LipsyncDoc;
    } catch (e) {
      out.problems.push(`${name}: ${(e as Error).message}`);
    }
  }
  for (const [id, name] of Object.entries(matchAssetFiles(doc.audio, source.names))) {
    try {
      out.audio[id] = await decodeAudio(await source.bytes(name));
    } catch (e) {
      out.problems.push(`${name}: cannot decode audio (${(e as Error).message})`);
    }
  }
  return out;
}

/** The ids a scene references that are not loaded yet. */
export function missingFiles(doc: SceneDoc, files: SceneFiles): string[] {
  const miss: string[] = [];
  for (const [id, p] of Object.entries(doc.characters ?? {})) if (!files.characters[id]) miss.push(`character ${id} (${p})`);
  for (const [id, p] of Object.entries(doc.lipsync ?? {})) if (!files.lipsync[id]) miss.push(`lip sync ${id} (${p})`);
  for (const [id, p] of Object.entries(doc.audio ?? {})) if (!files.audio[id]) miss.push(`audio ${id} (${p})`);
  return miss;
}
