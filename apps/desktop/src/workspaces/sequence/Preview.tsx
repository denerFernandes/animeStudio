import { type CompiledSequence, type RenderFrame, evaluateSequence } from "@anime-studio/core";
import { ToonFrame } from "@anime-studio/react";
import { AlertCircle, Loader2 } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTransport } from "./playback";

/** The sequence's picture at the playhead, fitted in the panel (frames on the sequence's frame grid). */
export function Preview({ compiled, width, height, fps, error, loading }: { compiled: CompiledSequence | null; width: number; height: number; fps: number; error: string | null; loading: boolean }) {
  const time = useTransport((s) => s.time);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 640, h: 360 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const k = Math.min((size.w - 24) / width, (size.h - 24) / height);
  const w = Math.max(16, Math.floor(width * k));
  const h = Math.max(9, Math.floor(height * k));
  const frameT = Math.floor(time * fps + 1e-6) / fps;
  const { frame, frameError } = useMemo((): { frame: RenderFrame | null; frameError: string | null } => {
    if (!compiled) return { frame: null, frameError: null };
    try {
      return { frame: evaluateSequence(compiled, Math.min(frameT, Math.max(0, compiled.duration - 1e-6))), frameError: null };
    } catch (e) {
      return { frame: null, frameError: e instanceof Error ? e.message : String(e) };
    }
  }, [compiled, frameT]);
  const problem = error ?? frameError;
  return (
    <div ref={box} className="seq-preview" aria-label="Sequence preview">
      <div className="seq-preview-frame" style={{ width: w, height: h }}>
        {frame ? <ToonFrame frame={frame} width={w} height={h} /> : null}
        {!frame && (loading || !problem) ? (
          <div className="seq-preview-msg">
            <Loader2 size={18} strokeWidth={1.75} className="spin" aria-hidden /> Loading the scenes…
          </div>
        ) : null}
        {problem && !frame ? (
          <div className="seq-preview-msg is-error" role="alert">
            <AlertCircle size={16} strokeWidth={1.75} aria-hidden />
            <span>{problem}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
