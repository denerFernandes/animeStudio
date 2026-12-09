import { type RenderFrame, type SceneDoc, compileScene, evaluateScene, validateScene } from "@anime-studio/core";
import { loadSceneAssets } from "@anime-studio/editor/scene-assets";
import { ArrowLeft, ArrowRight, Clapperboard, Copy, ExternalLink, Hash, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { changeIdDialog, deleteItemDialog, duplicateItemAction, openItem, renameItemDialog } from "../../app/actions";
import type { SceneEntry } from "../../project/schema";
import { isDirty, projectStore, useProject } from "../../project/store";
import { Button, IconButton } from "../../ui/Button";
import { EmptyState } from "../../ui/EmptyState";
import { Menu, type MenuItem, useContextMenu } from "../../ui/Menu";
import { Thumbnail } from "../../ui/Thumbnail";
import { toastError } from "../../ui/Toast";
import { newSceneDialog, useScenesUi } from "./actions";
import { projectReader } from "./files";
import { sceneSummary } from "./model";

const run = (title: string, f: () => Promise<unknown>) => () => void f().catch((e) => toastError(title, e));

/** What a card shows, read from the scene (its open state when open) and drawn by the engine. */
interface CardData {
  doc: SceneDoc | null;
  frame: RenderFrame | null;
  error: string | null;
}

/** The poster frame: the scene a third of the way in, with its characters (no audio, no rigid bodies). */
async function cardData(file: string): Promise<CardData> {
  const s = projectStore().getState();
  const raw = await s.readDocument(file);
  const v = validateScene(raw);
  if (!v.ok) return { doc: null, frame: null, error: v.issues.find((i) => i.severity === "error")?.message ?? "Invalid scene" };
  const doc = v.value;
  const open = Object.fromEntries(Object.values(s.docs).map((d) => [d.file, d.doc]));
  const reader = projectReader({ host: s.host, dir: s.dir!, open }, file);
  const files = await loadSceneAssets({ ...doc, audio: {} }, { ...reader, audio: async () => undefined });
  if (Object.keys(doc.characters ?? {}).some((id) => !files.characters[id])) return { doc, frame: null, error: "Missing characters" };
  try {
    const scene = compileScene(doc, { characters: files.characters, lipsync: files.lipsync });
    return { doc, frame: evaluateScene(scene, Math.min(scene.duration, Math.max(0, scene.duration * 0.3))), error: null };
  } catch (e) {
    return { doc, frame: null, error: (e as Error).message.split("\n")[0] };
  }
}

function useCardData(file: string): CardData | null {
  const revision = useProject((s) => s.revision);
  const openDoc = useProject((s) => s.docs[file]?.doc);
  const [data, setData] = useState<CardData | null>(null);
  useEffect(() => {
    let alive = true;
    const id = setTimeout(() => {
      cardData(file)
        .then((d) => alive && setData(d))
        .catch((e: unknown) => alive && setData({ doc: null, frame: null, error: e instanceof Error ? e.message : String(e) }));
    }, 60);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [file, revision, openDoc]);
  return data;
}

function sceneActions(entry: SceneEntry, index: number, count: number): MenuItem[] {
  const reorder = (to: number) => run("Could not move it", () => projectStore().getState().reorderItems("scenes", index, to));
  return [
    { label: "Open", icon: ExternalLink, onSelect: run("Could not open it", () => openScene(entry.id)) },
    { label: "Rename…", icon: Pencil, shortcut: "F2", onSelect: run("Could not rename it", () => renameItemDialog("scenes", entry.id)) },
    { label: "Change Id…", icon: Hash, onSelect: run("Could not change the id", () => changeIdDialog("scenes", entry.id)) },
    { label: "Duplicate", icon: Copy, onSelect: run("Could not duplicate it", () => duplicateItemAction("scenes", entry.id)) },
    "separator",
    { label: "Move Earlier", icon: ArrowLeft, disabled: index === 0, onSelect: reorder(index - 1) },
    { label: "Move Later", icon: ArrowRight, disabled: index >= count - 1, onSelect: reorder(index + 1) },
    "separator",
    { label: "Delete…", icon: Trash2, danger: true, onSelect: run("Could not delete it", () => deleteItemDialog("scenes", entry.id)) },
  ];
}

async function openScene(id: string): Promise<void> {
  await openItem("scenes", id);
  useScenesUi.setState({ view: "editor" });
}

function SceneCard({ entry, index, count, onDragStart, onDragEnter, onDrop, dropping }: { entry: SceneEntry; index: number; count: number; onDragStart(): void; onDragEnter(): void; onDrop(): void; dropping: boolean }) {
  const data = useCardData(entry.file);
  const setName = useProject((s) => (entry.set ? (s.manifest?.sets.find((x) => x.id === entry.set)?.name ?? entry.set) : null));
  const cast = useProject((s) => s.manifest?.cast ?? []);
  const dirty = useProject((s) => (s.docs[entry.file] ? isDirty(s.docs[entry.file]) : false));
  const ctx = useContextMenu(() => sceneActions(entry, index, count));
  const summary = data?.doc ? sceneSummary(data.doc, entry.file, cast) : null;
  const aspect = data?.doc ? data.doc.width / data.doc.height : 16 / 9;
  return (
    <li
      className={`scenes-card${dropping ? " is-drop" : ""}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", entry.id);
        onDragStart();
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragEnter={onDragEnter}
      onDrop={(e) => (e.preventDefault(), onDrop())}
      onContextMenu={ctx.onContextMenu}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget.querySelector(".scenes-card-open")) return;
        if (e.key === "F2") (e.preventDefault(), run("Could not rename it", () => renameItemDialog("scenes", entry.id))());
        if (e.key === "Delete" || e.key === "Backspace") (e.preventDefault(), run("Could not delete it", () => deleteItemDialog("scenes", entry.id))());
      }}
    >
      <button type="button" className="scenes-card-open" onClick={run("Could not open it", () => openScene(entry.id))} title={`Open ${entry.name}`}>
        <Thumbnail
          frame={data?.frame}
          aspect={Math.max(0.5, Math.min(2.4, aspect))}
          label={`${entry.name} poster`}
          className="scenes-card-poster"
          fallback={data ? <span className="scenes-card-poster-note">{data.error ?? "No preview"}</span> : <span className="scenes-card-poster-note">Drawing…</span>}
        />
        <span className="scenes-card-index tabular">{String(index + 1).padStart(2, "0")}</span>
        {summary ? <span className="scenes-card-duration tabular">{summary.duration.toFixed(1)} s</span> : null}
      </button>
      <div className="scenes-card-meta">
        <div className="scenes-card-title">
          <span className="scenes-card-name">{entry.name}</span>
          {dirty ? <span className="item-row-dirty" aria-label="unsaved changes" /> : null}
          <Menu items={() => sceneActions(entry, index, count)} label={`${entry.name} actions`}>
            <IconButton icon={MoreHorizontal} label={`Actions for ${entry.name}`} size="sm" />
          </Menu>
        </div>
        <div className="scenes-card-detail">
          <span className="mono">{entry.id}</span>
          {setName ? <span>on {setName}</span> : <span className="muted">no set</span>}
        </div>
        <div className="scenes-card-cast" title={summary?.cast.join(", ")}>
          {summary ? (summary.cast.length ? summary.cast.join(", ") : "No actors") : " "}
        </div>
      </div>
      {ctx.menu}
    </li>
  );
}

/** The project's scenes as cards with engine-drawn posters: open, rename, duplicate, reorder (drag or menu), delete. */
export function SceneList() {
  const scenes = useProject((s) => s.manifest?.scenes ?? []);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const add = () => newSceneDialog();
  const total = scenes.length;
  return (
    <div className="page scenes-page">
      <header className="page-header">
        <div>
          <h1>Scenes</h1>
          <p className="muted tabular">
            {total} {total === 1 ? "scene" : "scenes"} · drag a card to reorder
          </p>
        </div>
        <Button variant="primary" icon={Plus} onClick={add} shortcut="N" tip="New Scene…">
          New Scene
        </Button>
      </header>
      {scenes.length ? (
        <ul className="scenes-grid" aria-label="Scenes" onDragEnd={() => (setDragFrom(null), setOver(null))}>
          {scenes.map((entry, i) => (
              <SceneCard
                key={entry.id}
                entry={entry}
                index={i}
                count={scenes.length}
                dropping={over === i && dragFrom !== null && dragFrom !== i}
                onDragStart={() => setDragFrom(i)}
                onDragEnter={() => dragFrom !== null && setOver(i)}
                onDrop={() => {
                  if (dragFrom !== null && dragFrom !== i) run("Could not move it", () => projectStore().getState().reorderItems("scenes", dragFrom, i))();
                  setDragFrom(null);
                  setOver(null);
                }}
              />
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={Clapperboard}
          title="No scenes yet"
          actions={
            <Button variant="primary" icon={Plus} onClick={add}>
              New Scene
            </Button>
          }
        >
          A scene is one continuous piece of action: actors from the cast on a set, and a script of what they do. Start one from a set with the cast already on the ground.
        </EmptyState>
      )}
    </div>
  );
}
