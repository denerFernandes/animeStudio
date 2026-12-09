import type { SceneDoc, ToonDoc } from "@anime-studio/core";
import { useEffect, useState } from "react";
import { dirname } from "../../host/path";
import { absolute } from "../../project/paths";
import type { CastMember, SceneEntry } from "../../project/schema";
import { isDirty, projectStore, useProject } from "../../project/store";
import { Superseded, docKeyOf, thumbnail } from "./engine";
import { fileKey, usageIndex } from "./logic";

/**
 * The state keys of the cast's rigs, for the thumbnail cache: a file's size and modification time
 * (one folder listing per folder, re-read after every write to the project), or an edited open
 * document's identity.
 */
export function useThumbKeys(cast: CastMember[]): Record<string, string> {
  const dir = useProject((s) => s.dir);
  const revision = useProject((s) => s.revision);
  const docs = useProject((s) => s.docs);
  const [stats, setStats] = useState<Record<string, string>>({});
  const files = cast.map((c) => c.file).join("\n");
  useEffect(() => {
    if (!dir) return;
    let live = true;
    void (async () => {
      const h = projectStore().getState().host;
      const out: Record<string, string> = {};
      const byFolder = new Map<string, string[]>();
      for (const f of files.split("\n").filter(Boolean)) byFolder.set(dirname(f), [...(byFolder.get(dirname(f)) ?? []), f]);
      for (const [folder, list] of byFolder) {
        const entries = await h.list(absolute(dir, folder === "." ? "" : folder)).catch(() => []);
        for (const f of list) {
          const e = entries.find((x) => x.name === f.split("/").pop());
          out[f] = e ? fileKey(e.size, e.modified) : "missing";
        }
      }
      if (live) setStats(out);
    })();
    return () => {
      live = false;
    };
  }, [dir, revision, files]);
  const keys: Record<string, string> = {};
  for (const c of cast) {
    const d = docs[c.file];
    keys[c.file] = d && isDirty(d) ? docKeyOf(d.doc as object) : (stats[c.file] ?? "");
  }
  return keys;
}

/** A cast member's thumbnail (SVG) at a state key; keeps showing the last one while the next renders. */
export function useThumbnail(file: string, key: string): { svg: string | null; error: string | null; loading: boolean } {
  const dir = useProject((s) => s.dir);
  const [st, setSt] = useState<{ svg: string | null; error: string | null; loading: boolean }>({ svg: null, error: null, loading: true });
  useEffect(() => {
    if (!dir || !key) return;
    if (key === "missing") return void setSt({ svg: null, error: "The file is missing", loading: false });
    let live = true;
    setSt((s) => ({ ...s, loading: true }));
    const s = projectStore().getState();
    thumbnail(s.host, dir, file, key, async () => {
      const open = projectStore().getState().docs[file];
      return open ? { doc: open.doc as ToonDoc } : { text: await s.host.readText(absolute(dir, file)) };
    }).then(
      (svg) => live && setSt({ svg, error: null, loading: false }),
      (e) => {
        if (!live || e instanceof Superseded) return;
        setSt({ svg: null, error: e instanceof Error ? e.message : String(e), loading: false });
      },
    );
    return () => {
      live = false;
    };
  }, [dir, file, key]);
  return st;
}

/** For every cast member's file, the scenes using it (re-read after every write to the project). */
export function useUsage(): Map<string, SceneEntry[]> | null {
  const manifest = useProject((s) => s.manifest);
  const revision = useProject((s) => s.revision);
  const [index, setIndex] = useState<Map<string, SceneEntry[]> | null>(null);
  useEffect(() => {
    if (!manifest) return;
    let live = true;
    void (async () => {
      const s = projectStore().getState();
      const scenes: Record<string, SceneDoc | undefined> = {};
      for (const x of manifest.scenes) scenes[x.file] = (await s.readDocument(x.file).catch(() => undefined)) as SceneDoc | undefined;
      if (live) setIndex(usageIndex(manifest, scenes));
    })();
    return () => {
      live = false;
    };
  }, [manifest, revision]);
  return index;
}

/** A cast member's rig as currently edited (the open document) or as saved; `null` while loading. */
export function useRig(file: string | null): { doc: ToonDoc | null; error: string | null } {
  const dir = useProject((s) => s.dir);
  const revision = useProject((s) => s.revision);
  const open = useProject((s) => (file ? s.docs[file]?.doc : undefined)) as ToonDoc | undefined;
  const [disk, setDisk] = useState<{ file: string; doc: ToonDoc | null; error: string | null } | null>(null);
  useEffect(() => {
    if (!dir || !file || open) return;
    let live = true;
    projectStore()
      .getState()
      .readDocument(file)
      .then(
        (doc) => {
          if (!live) return;
          // Re-read after every write to the project: keep the same object when nothing changed,
          // so previews built from it are not rebuilt.
          setDisk((prev) => (prev?.file === file && prev.doc && JSON.stringify(prev.doc) === JSON.stringify(doc) ? prev : { file, doc: doc as ToonDoc, error: null }));
        },
        (e) => live && setDisk({ file, doc: null, error: e instanceof Error ? e.message : String(e) }),
      );
    return () => {
      live = false;
    };
  }, [dir, file, open, revision]);
  if (open) return { doc: open, error: null };
  if (disk && disk.file === file) return { doc: disk.doc, error: disk.error };
  return { doc: null, error: null };
}
