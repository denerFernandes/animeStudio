import { Clapperboard, Plus } from "lucide-react";
import { newItemDialog } from "../../app/actions";
import { useProject } from "../../project/store";
import { Button } from "../../ui/Button";
import { toastError } from "../../ui/Toast";
import { shortDuration } from "./model";
import { SCENE_DRAG } from "./Timeline";
import { useScenePoster } from "./useSequenceData";

function BinItem({ id, name, file, onAdd }: { id: string; name: string; file: string; onAdd(id: string): void }) {
  const { url, duration, error } = useScenePoster(file);
  return (
    <li>
      <button
        type="button"
        className={`seq-bin-item ${error ? "is-error" : ""}`}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(SCENE_DRAG, id);
          e.dataTransfer.effectAllowed = "copy";
        }}
        onDoubleClick={() => onAdd(id)}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.preventDefault(), onAdd(id));
        }}
        title={error ?? `${name} — double-click or Enter to add it after the selection, or drag it onto the timeline`}
      >
        <span className="seq-bin-poster">{url ? <img src={url} alt="" draggable={false} /> : <Clapperboard size={16} strokeWidth={1.5} aria-hidden />}</span>
        <span className="seq-bin-text">
          <span className="seq-bin-name">{name}</span>
          <span className="faint tabular">{error ? "Cannot load" : duration !== null ? shortDuration(duration) : "…"}</span>
        </span>
      </button>
    </li>
  );
}

/** The project's scenes, to add as shots (drag onto the timeline, double-click or Enter). */
export function SceneBin({ onAdd }: { onAdd(sceneId: string): void }) {
  const scenes = useProject((s) => s.manifest?.scenes ?? []);
  return (
    <div className="seq-bin">
      <header className="seq-pane-head">
        <h3>Scenes</h3>
        <Button size="sm" variant="ghost" icon={Plus} tip="New scene" aria-label="New scene" onClick={() => void newItemDialog("scenes").catch((e) => toastError("Could not create the scene", e))} />
      </header>
      {scenes.length ? (
        <ul className="seq-bin-list" aria-label="Project scenes">
          {scenes.map((s) => (
            <BinItem key={s.id} id={s.id} name={s.name} file={s.file} onAdd={onAdd} />
          ))}
        </ul>
      ) : (
        <p className="seq-hint seq-pad">No scenes in the project yet.</p>
      )}
      <p className="seq-bin-tip faint">Drag a scene onto the timeline, or double-click it to add it after the selected shot.</p>
    </div>
  );
}
