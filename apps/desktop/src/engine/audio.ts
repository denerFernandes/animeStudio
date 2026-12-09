import type { Host } from "../host";
import { type DecodedAudio, SAMPLE_RATE, waveformPeaks } from "./mix";

/**
 * Audio files of a project decoded in the webview (Web Audio, resampled to 48 kHz), cached by path
 * and the file's modification stamp so previews and renders decode each file once.
 */

export interface LoadedAudio extends DecodedAudio {
  /** The decoded file (for playback with Web Audio). */
  buffer: AudioBuffer;
  duration: number;
  /** {@link PEAKS_PER_SECOND} peak levels per second of the first channel. */
  peaks: Float32Array;
}

export const PEAKS_PER_SECOND = 100;

const cache = new Map<string, Promise<LoadedAudio>>();

let decoder: BaseAudioContext | null = null;
function decodingContext(): BaseAudioContext {
  if (decoder) return decoder;
  if (typeof OfflineAudioContext === "undefined") throw new Error("Web Audio is not available here");
  // An offline context at 48 kHz decodes (and resamples) without starting the audio device.
  decoder = new OfflineAudioContext(2, 1, SAMPLE_RATE);
  return decoder;
}

/** Decodes bytes of a WAV / MP3 / OGG / AAC file (whatever the webview's Web Audio reads). */
export async function decodeBytes(bytes: Uint8Array): Promise<LoadedAudio> {
  const copy = bytes.slice().buffer as ArrayBuffer;
  const buffer = await decodingContext().decodeAudioData(copy);
  const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) => buffer.getChannelData(i));
  return { buffer, channels, duration: buffer.duration, peaks: waveformPeaks(channels[0], Math.max(1, Math.ceil(buffer.duration * PEAKS_PER_SECOND))) };
}

/**
 * A project audio file, decoded (cached by `path` and `stamp`: pass the project's revision or the
 * file's modification time so an edited file is decoded again).
 */
export function loadAudio(host: Host, path: string, stamp: string | number = ""): Promise<LoadedAudio> {
  const key = `${path}\u0000${stamp}`;
  let p = cache.get(key);
  if (!p) {
    p = host.readBytes(path).then(decodeBytes, (e: unknown) => {
      throw new Error(`${path}: ${e instanceof Error ? e.message : String(e)}`);
    });
    p.catch(() => cache.delete(key));
    cache.set(key, p);
    // Older stamps of the same file are dropped.
    for (const k of cache.keys()) if (k !== key && k.startsWith(`${path}\u0000`)) cache.delete(k);
  }
  return p;
}

/**
 * Decodes every distinct `src` of `clips`. Returns the decoded files by path and the files that
 * could not be read or decoded (with the reason).
 */
export async function loadClipAudio(host: Host, srcs: Iterable<string>, stamp: string | number = ""): Promise<{ files: Map<string, LoadedAudio>; problems: string[] }> {
  const files = new Map<string, LoadedAudio>();
  const problems: string[] = [];
  await Promise.all(
    [...new Set(srcs)].map(async (src) => {
      try {
        files.set(src, await loadAudio(host, src, stamp));
      } catch (e) {
        problems.push(`Cannot decode ${src}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }),
  );
  return { files, problems };
}
