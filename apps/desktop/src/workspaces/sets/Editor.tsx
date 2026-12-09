import { ArrowLeft, ChevronDown, ChevronUp, Clapperboard, Copy, Frame, Layers, Magnet, MapPin, Pause, Play, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { openItem, saveDocument } from "../../app/actions";
import { useCommands } from "../../app/commands";
import type { SetDoc } from "../../project/schema";
import { isDirty, projectStore, useProject } from "../../project/store";
import { Button, IconButton } from "../../ui/Button";
import { Checkbox } from "../../ui/fields";
import { Menu } from "../../ui/Menu";
import { isTyping } from "../../ui/keys";
import { SplitPane } from "../../ui/SplitPane";
import { toastError } from "../../ui/Toast";
import { Tooltip } from "../../ui/Tooltip";
import { addFromFile, addMenu, openPaste } from "./adding";
import { currentSetFile, deleteSelection, duplicateSelection, hasSelection, nudgeSelection, orderSelection, toggleFlag } from "./commands";
import { Inspector } from "./Inspector";
import { LayersPanel } from "./LayersPanel";
import { drawOrder, isHidden, isLocked, itemKey } from "./model";
import { SetStage } from "./SetStage";
import { select, useSetsUi } from "./state";

/** Whether keyboard focus is where stage keys (arrows, Delete) mean the selection: the stage, or nowhere in particular. */
const stageKeys = (): boolean => {
  const el = document.activeElement;
  if (isTyping(el)) return false;
  return !el || el === document.body || !!el.closest(".sets-stage") || !!el.closest(".sets-toolbar");
};

/** The set picker in the toolbar: switching opens that set. */
function SetPicker({ file }: { file: string }) {
  const sets = useProject((s) => s.manifest?.sets ?? []);
  const current = sets.find((c) => c.file === file);
  return (
    <div className="ui-select ui-input-sm sets-picker">
      <select aria-label="Set" value={current?.id ?? ""} onChange={(e) => void openItem("sets", e.target.value).catch((err) => toastError("Could not open the set", err))}>
        {current ? null : <option value="">{file}</option>}
        {sets.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <svg className="ui-select-chevron" width="10" height="10" viewBox="0 0 10 10" aria-hidden>
        <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

function Toolbar({ file, doc }: { file: string; doc: SetDoc }) {
  const ui = useSetsUi();
  const dirty = useProject((s) => (s.docs[file] ? isDirty(s.docs[file]) : false));
  const sel = ui.selection.length > 0;
  const scrolling = doc.layers.some((l) => l.scroll);
  return (
    <div className="sets-toolbar" role="toolbar" aria-label="Set editor">
      <IconButton icon={ArrowLeft} label="All Sets" onClick={() => useSetsUi.setState({ gridFor: file })} />
      <SetPicker file={file} />
      <span className="sets-sep" />
      <Menu items={() => addMenu("layer")} label="Add a layer">
        <Button size="sm" variant="ghost" icon={Layers} tip="Add a layer: a drawing, an image or a built-in shape">
          Layer
        </Button>
      </Menu>
      <Menu items={() => addMenu("prop")} label="Add a prop">
        <Button size="sm" variant="ghost" icon={Plus} tip="Add a prop: a drawing, an image or a built-in shape">
          Prop
        </Button>
      </Menu>
      <span className="sets-sep" />
      <IconButton icon={ChevronUp} size="sm" label="Bring Forward" shortcut="Mod+]" disabled={!sel} onClick={() => orderSelection(1)} />
      <IconButton icon={ChevronDown} size="sm" label="Send Backward" shortcut="Mod+[" disabled={!sel} onClick={() => orderSelection(-1)} />
      <IconButton icon={Copy} size="sm" label="Duplicate" shortcut="Mod+D" disabled={!sel} onClick={() => duplicateSelection()} />
      <IconButton icon={Trash2} size="sm" label="Delete" shortcut="Delete" disabled={!sel} onClick={() => deleteSelection()} />
      <span className="sets-sep" />
      <IconButton icon={Magnet} size="sm" label={ui.snapping ? "Snapping on (Alt while dragging: off)" : "Snapping off"} shortcut="Mod+Shift+;" active={ui.snapping} onClick={() => useSetsUi.setState({ snapping: !ui.snapping })} />
      <IconButton icon={Frame} size="sm" label="Safe Areas" shortcut="Mod+Shift+'" active={ui.safeAreas} onClick={() => useSetsUi.setState({ safeAreas: !ui.safeAreas })} />
      <IconButton icon={MapPin} size="sm" label="Show Marks" active={ui.showMarks} onClick={() => useSetsUi.setState({ showMarks: !ui.showMarks })} />
      <span className="sets-grow" />
      <IconButton icon={ui.playing ? Pause : Play} size="sm" label={ui.playing ? "Pause" : scrolling ? "Play scrolling layers" : "Play"} shortcut="Mod+Shift+Space" active={ui.playing} disabled={!scrolling && !ui.preview} onClick={() => useSetsUi.setState({ playing: !ui.playing })} />
      <Button size="sm" variant={ui.preview ? "secondary" : "ghost"} icon={Clapperboard} shortcut="Mod+Shift+P" tip="Parallax preview: pan a test camera to see the depth of the layers" onClick={() => useSetsUi.setState({ preview: ui.preview ? null : { dx: 0, dy: 0, zoom: 1 }, playing: false })} className={ui.preview ? "is-active" : ""}>
        Preview
      </Button>
      <Button size="sm" icon={Save} disabled={!dirty} shortcut="Mod+S" tip="Save the set" onClick={() => void saveDocument(file).catch((e) => toastError("Could not save", e))}>
        Save
      </Button>
    </div>
  );
}

/** The parallax preview's test camera: pan and zoom, sweep while playing. */
function PreviewBar({ doc }: { doc: SetDoc }) {
  const preview = useSetsUi((s) => s.preview);
  const playing = useSetsUi((s) => s.playing);
  const sweep = useSetsUi((s) => s.sweep);
  if (!preview) return null;
  const set = (p: Partial<typeof preview>) => useSetsUi.setState({ preview: { ...preview, ...p } });
  const range = (label: string, value: number, min: number, max: number, step: number, on: (v: number) => void, fmt: (v: number) => string) => (
    <label className="sets-slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => on(Number(e.target.value))} aria-label={label} />
      <span className="tabular">{fmt(value)}</span>
    </label>
  );
  return (
    <div className="sets-previewbar" role="group" aria-label="Parallax preview camera">
      <strong>Test camera</strong>
      {range("Pan", preview.dx, -doc.width * 0.6, doc.width * 0.6, 1, (dx) => set({ dx }), (v) => `${Math.round(v)}`)}
      {range("Tilt", preview.dy, -doc.height * 0.5, doc.height * 0.5, 1, (dy) => set({ dy }), (v) => `${Math.round(v)}`)}
      {range("Zoom", preview.zoom, 0.5, 2.5, 0.01, (zoom) => set({ zoom }), (v) => `${v.toFixed(2)}×`)}
      <Checkbox checked={sweep} onChange={(s) => useSetsUi.setState({ sweep: s })} label="Sweep while playing" />
      <Tooltip label="Play" shortcut="Mod+Shift+Space">
        <IconButton icon={playing ? Pause : Play} size="sm" label={playing ? "Pause" : "Play"} active={playing} onClick={() => useSetsUi.setState({ playing: !playing })} />
      </Tooltip>
      <IconButton icon={RotateCcw} size="sm" label="Reset the camera" onClick={() => useSetsUi.setState({ preview: { dx: 0, dy: 0, zoom: 1 }, playing: false })} />
      <span className="faint sets-previewbar-hint">Far layers (parallax below 1) move less than the ground; screen-fixed ones (0) not at all.</span>
    </div>
  );
}

/** The commands of the set editor while it is shown (palette and shortcuts). */
function useSetCommands() {
  useCommands(() => {
    const g = "Sets";
    const sel = () => hasSelection() && !isTyping(document.activeElement);
    const nudge = (dx: number, dy: number) => () => nudgeSelection(dx, dy);
    const onStage = () => sel() && stageKeys();
    return [
      { id: "sets.delete", title: "Delete Selection", group: g, shortcut: "Delete", icon: Trash2, enabled: () => sel() && stageKeys(), run: () => deleteSelection() },
      { id: "sets.deleteBack", title: "Delete Selection", group: g, shortcut: "Backspace", hidden: true, enabled: () => sel() && stageKeys(), run: () => deleteSelection() },
      { id: "sets.duplicate", title: "Duplicate Selection", group: g, shortcut: "Mod+D", icon: Copy, enabled: sel, run: () => duplicateSelection() },
      { id: "sets.forward", title: "Bring Forward", group: g, shortcut: "Mod+]", icon: ChevronUp, enabled: sel, run: () => orderSelection(1) },
      { id: "sets.backward", title: "Send Backward", group: g, shortcut: "Mod+[", icon: ChevronDown, enabled: sel, run: () => orderSelection(-1) },
      { id: "sets.front", title: "Bring to Front", group: g, shortcut: "Mod+Shift+]", enabled: sel, run: () => orderSelection("top") },
      { id: "sets.back", title: "Send to Back", group: g, shortcut: "Mod+Shift+[", enabled: sel, run: () => orderSelection("bottom") },
      { id: "sets.hide", title: "Hide / Show Selection in the Editor", group: g, shortcut: "Mod+Shift+H", enabled: sel, run: () => toggleFlag("hidden") },
      { id: "sets.lock", title: "Lock / Unlock Selection", group: g, shortcut: "Mod+Shift+L", enabled: sel, run: () => toggleFlag("locked") },
      {
        id: "sets.selectAll",
        title: "Select All Layers and Props",
        group: g,
        shortcut: "Mod+A",
        enabled: () => stageKeys(),
        run: () => {
          const f = currentSetFile();
          const d = f ? (projectStore().getState().docs[f]?.doc as SetDoc | undefined) : undefined;
          if (d) select(drawOrder(d).filter((r) => !isLocked(d, r) && !isHidden(d, r)).map(itemKey));
        },
      },
      { id: "sets.deselect", title: "Deselect", group: g, shortcut: "Escape", hidden: true, enabled: () => (sel() || !!useSetsUi.getState().mark) && stageKeys(), run: () => select([]) },
      { id: "sets.left", title: "Nudge Left", group: g, shortcut: "ArrowLeft", hidden: true, enabled: onStage, run: nudge(-1, 0) },
      { id: "sets.right", title: "Nudge Right", group: g, shortcut: "ArrowRight", hidden: true, enabled: onStage, run: nudge(1, 0) },
      { id: "sets.up", title: "Nudge Up", group: g, shortcut: "ArrowUp", hidden: true, enabled: onStage, run: nudge(0, -1) },
      { id: "sets.down", title: "Nudge Down", group: g, shortcut: "ArrowDown", hidden: true, enabled: onStage, run: nudge(0, 1) },
      { id: "sets.left10", title: "Nudge Left ×10", group: g, shortcut: "Shift+ArrowLeft", hidden: true, enabled: onStage, run: nudge(-10, 0) },
      { id: "sets.right10", title: "Nudge Right ×10", group: g, shortcut: "Shift+ArrowRight", hidden: true, enabled: onStage, run: nudge(10, 0) },
      { id: "sets.up10", title: "Nudge Up ×10", group: g, shortcut: "Shift+ArrowUp", hidden: true, enabled: onStage, run: nudge(0, -10) },
      { id: "sets.down10", title: "Nudge Down ×10", group: g, shortcut: "Shift+ArrowDown", hidden: true, enabled: onStage, run: nudge(0, 10) },
      { id: "sets.addLayerFile", title: "Add Layer from File…", group: g, icon: Layers, run: () => addFromFile("layer") },
      { id: "sets.addPropFile", title: "Add Prop from File…", group: g, icon: Plus, run: () => addFromFile("prop") },
      { id: "sets.pasteSvg", title: "Paste SVG as a Prop…", group: g, keywords: ["svg", "markup", "code"], run: () => openPaste("prop") },
      { id: "sets.snapping", title: "Toggle Snapping", group: g, shortcut: "Mod+Shift+;", icon: Magnet, run: () => useSetsUi.setState((s) => ({ snapping: !s.snapping })) },
      { id: "sets.safeAreas", title: "Toggle Safe Areas", group: g, shortcut: "Mod+Shift+'", icon: Frame, run: () => useSetsUi.setState((s) => ({ safeAreas: !s.safeAreas })) },
      { id: "sets.preview", title: "Toggle Parallax Preview", group: g, shortcut: "Mod+Shift+P", icon: Clapperboard, run: () => useSetsUi.setState((s) => ({ preview: s.preview ? null : { dx: 0, dy: 0, zoom: 1 }, playing: false })) },
      { id: "sets.play", title: "Play / Pause", group: g, shortcut: "Mod+Shift+Space", icon: Play, run: () => useSetsUi.setState((s) => ({ playing: !s.playing })) },
      { id: "sets.allSets", title: "All Sets", group: g, icon: ArrowLeft, run: () => useSetsUi.setState({ gridFor: currentSetFile() }) },
    ];
  }, []);
}

/** The set editor on an open set document. */
export function SetEditor({ file, doc }: { file: string; doc: SetDoc }) {
  useSetCommands();
  return (
    <div className="sets-editor">
      <Toolbar file={file} doc={doc} />
      <SplitPane initial={240} min={180} max={420} storageKey="sets.layers" className="sets-split">
        <LayersPanel file={file} doc={doc} />
        <SplitPane initial={300} min={240} max={480} sizeOf="second" storageKey="sets.inspector" className="sets-split">
          <div className="sets-center">
            <SetStage file={file} doc={doc} />
            <PreviewBar doc={doc} />
          </div>
          <Inspector file={file} doc={doc} />
        </SplitPane>
      </SplitPane>
    </div>
  );
}

