import type { CompiledScene } from "@anime-studio/core";
import { useEffect, useState } from "react";

/**
 * Rigid bodies in the preview: a compiled scene with dynamic props is baked by
 * `@anime-studio/rigid` (deterministic Rapier, loaded on demand as WebAssembly the first time a
 * scene has bodies), exactly as the renderer does, so balls bounce and boxes topple while you
 * scrub. Until the bake is done (and while a drag keeps changing the scene) the unbaked scene is
 * shown: dynamic props stay where they are placed.
 */

export const hasRigidBodies = (scene: CompiledScene | null): boolean => !!scene && scene.props.some((p) => p.def.body);

/** Waits this long after the last change before baking (a drag recompiles on every move). */
const BAKE_DELAY = 180;

export interface RigidPreview {
  /** The scene to draw: baked when the bake for the current scene is done, else the scene given. */
  scene: CompiledScene | null;
  /** A bake is pending or running. */
  baking: boolean;
  /** Why the bake failed (the scene is shown unbaked). */
  error: string | null;
}

export function useRigidBake(scene: CompiledScene | null): RigidPreview {
  const [baked, setBaked] = useState<{ source: CompiledScene; scene: CompiledScene } | null>(null);
  const [error, setError] = useState<{ source: CompiledScene; message: string } | null>(null);
  const needs = hasRigidBodies(scene);

  useEffect(() => {
    if (!scene || !needs) return;
    let alive = true;
    const id = setTimeout(() => {
      // The bake attaches its samples to the scene it is given: bake a shallow copy so the
      // compiled scene stays as compiled (other views keep using it).
      const copy: CompiledScene = { ...scene };
      import("@anime-studio/rigid")
        .then((rigid) => rigid.bakeRigidBodies(copy))
        .then((out) => alive && setBaked({ source: scene, scene: { ...out } }))
        .catch((e: unknown) => alive && setError({ source: scene, message: e instanceof Error ? e.message : String(e) }));
    }, BAKE_DELAY);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [scene, needs]);

  if (!scene || !needs) return { scene, baking: false, error: null };
  if (baked?.source === scene) return { scene: baked.scene, baking: false, error: null };
  if (error?.source === scene) return { scene, baking: false, error: error.message };
  return { scene, baking: true, error: null };
}
