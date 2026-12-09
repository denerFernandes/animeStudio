import { type ActionDef, type CompiledScene, type ToonDoc, evaluateScene, previewScene } from "@anime-studio/core";
import { Pause, Play, Repeat } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { IconButton } from "../../ui/Button";
import { Thumbnail } from "../../ui/Thumbnail";

/**
 * A rig playing one of its clips (or standing in its rest pose), with a view and an emotion set:
 * the engine's preview scene evaluated every animation frame. Space plays / pauses while focused.
 */
export function ClipPlayer({ doc, clip, view, emotion, playing, loop, onPlaying, onLoop }: { doc: ToonDoc; clip: string | null; view: string; emotion: string; playing: boolean; loop: boolean; onPlaying(on: boolean): void; onLoop(on: boolean): void }) {
  const [t, setT] = useState(0);
  const compiled = useMemo<{ scene: CompiledScene | null; duration: number; error: string | null }>(() => {
    const script: ActionDef[] = [];
    if (view) script.push({ at: 0, actor: "actor", action: "pose", control: "view", value: view, duration: 0 } as ActionDef);
    if (emotion) script.push({ at: 0, actor: "actor", action: "pose", control: "emotion", value: emotion, duration: 0 } as ActionDef);
    const length = clip ? (doc.clips?.[clip]?.duration ?? 1) : 1;
    try {
      // Long enough for a few loops; time wraps inside it.
      const scene = previewScene(doc, { clip, width: 640, height: 520, fps: 30, background: "#00000000", script, duration: Math.max(2, length * 4), margin: 0.07 });
      return { scene, duration: length, error: null };
    } catch (e) {
      return { scene: null, duration: length, error: e instanceof Error ? e.message : String(e) };
    }
  }, [doc, clip, view, emotion]);

  // Restart when the clip changes.
  useEffect(() => setT(0), [clip]);

  const last = useRef<number | null>(null);
  useEffect(() => {
    if (!playing || !compiled.scene) return;
    let raf = 0;
    last.current = null;
    const tick = (now: number) => {
      const dt = last.current === null ? 0 : (now - last.current) / 1000;
      last.current = now;
      setT((x) => {
        const next = x + dt;
        if (next >= compiled.duration) {
          if (!loop && clip) {
            onPlaying(false);
            return compiled.duration;
          }
          return next % compiled.duration;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, loop, compiled, clip]); // eslint-disable-line react-hooks/exhaustive-deps

  const frame = useMemo(() => {
    if (!compiled.scene) return null;
    try {
      // Within the clip's first loop after a lead-in of one loop (springs settle; the clip is already in).
      return evaluateScene(compiled.scene, Math.min(compiled.scene.duration, compiled.duration + Math.min(t, compiled.duration)));
    } catch {
      return null;
    }
  }, [compiled, t]);

  return (
    <div
      className="cast-player"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === " " && e.target === e.currentTarget) (e.preventDefault(), onPlaying(!playing));
      }}
    >
      <Thumbnail className="cast-player-stage" frame={frame} aspect={640 / 520} label={clip ? `${doc.name} playing ${clip}` : `${doc.name} at rest`} fallback={compiled.error ?? "Drawing…"} />
      <div className="cast-player-bar">
        <IconButton icon={playing ? Pause : Play} label={playing ? "Pause" : "Play"} shortcut="Space" size="sm" disabled={!clip} onClick={() => onPlaying(!playing)} />
        <IconButton icon={Repeat} label="Loop" size="sm" active={loop} disabled={!clip} onClick={() => onLoop(!loop)} />
        <input
          type="range"
          className="cast-player-scrub"
          aria-label="Time"
          min={0}
          max={compiled.duration}
          step={1 / 60}
          value={Math.min(t, compiled.duration)}
          disabled={!clip}
          onChange={(e) => {
            onPlaying(false);
            setT(Number(e.target.value));
          }}
        />
        <span className="cast-player-time tabular faint">
          {clip ? `${Math.min(t, compiled.duration).toFixed(2)} / ${compiled.duration.toFixed(2)} s` : "Rest pose"}
        </span>
      </div>
    </div>
  );
}
