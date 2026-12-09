import { type RenderFrame, type ToonDoc, evaluateScene, previewScene } from "@anime-studio/core";
import { ToonFrame } from "@anime-studio/react";
import type { ReactNode } from "react";

/**
 * A small preview in a box of a fixed aspect: an engine frame (`frame`), or any content
 * (`children`), or a placeholder (`fallback`) while there is neither.
 */
export function Thumbnail({ frame, children, aspect = 4 / 3, label, fallback, className, checker }: { frame?: RenderFrame | null; children?: ReactNode; aspect?: number; label?: string; fallback?: ReactNode; className?: string; checker?: boolean }) {
  return (
    <div className={`ui-thumbnail ${checker ? "is-checker" : ""} ${className ?? ""}`} style={{ aspectRatio: String(aspect) }} role={label ? "img" : undefined} aria-label={label}>
      {frame ? <ToonFrame frame={frame} width="100%" height="100%" style={{ position: "absolute", inset: 0, aspectRatio: "auto" }} /> : (children ?? <div className="ui-thumbnail-fallback">{fallback}</div>)}
    </div>
  );
}

/** A character's preview frame: the rest pose (or a clip at `time`), framed by the engine's `previewScene`. */
export function characterFrame(doc: ToonDoc, o: { width?: number; height?: number; clip?: string | null; time?: number } = {}): RenderFrame | null {
  try {
    return evaluateScene(previewScene(doc, { width: o.width ?? 320, height: o.height ?? 240, clip: o.clip ?? null }), o.time ?? 0);
  } catch {
    return null;
  }
}
