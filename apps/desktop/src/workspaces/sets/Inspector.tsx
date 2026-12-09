import { validateScene } from "@anime-studio/core";
import { AlertCircle, CheckCircle2, FileUp, Link2, Link2Off, MapPin, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useProject } from "../../project/store";
import { type SetDoc, validateSet } from "../../project/schema";
import { projectStore } from "../../project/store";
import { Button, IconButton } from "../../ui/Button";
import { Checkbox, ColorField, Field, NumberField, Segmented, Select, TextField } from "../../ui/fields";
import { Panel } from "../../ui/Panel";
import { Tabs } from "../../ui/Tabs";
import { toastError } from "../../ui/Toast";
import { replaceFromFile } from "./adding";
import { checkArt, elideData, embeddedBytes } from "./art";
import { deleteSelection, editSet, selectedRefs, toggleFlag } from "./commands";
import { type Item, type ItemRef, type Layer, type Prop, getItem, idProblem, isHidden, isLocked, metaOf, renameItem, setToScene, updateItem } from "./model";
import { select, useSetsUi } from "./state";
import { artBounds } from "./transform";

const BLENDS = ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"] as const;

type Gesture = { gesture: string | null };

/** The inspector: the selected item, or the set's settings. */
export function Inspector({ file, doc }: { file: string; doc: SetDoc }) {
  const tab = useSetsUi((s) => s.tab);
  const selection = useSetsUi((s) => s.selection);
  const refs = useMemo(() => selectedRefs(doc), [doc, selection]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="sets-inspector">
      <Tabs
        value={tab}
        onChange={(t) => useSetsUi.setState({ tab: t })}
        aria-label="Inspector"
        tabs={[
          { id: "item", label: refs.length > 1 ? `${refs.length} Items` : "Item" },
          { id: "set", label: "Set" },
        ]}
      />
      <div className="sets-inspector-body">
        {tab === "set" ? <SetSettings file={file} doc={doc} /> : refs.length === 1 ? <ItemInspector key={`${refs[0].kind}:${refs[0].id}`} file={file} doc={doc} r={refs[0]} /> : refs.length > 1 ? <MultiInspector doc={doc} refs={refs} /> : <NoSelection />}
      </div>
    </div>
  );
}

function NoSelection() {
  return (
    <div className="sets-inspector-empty">
      <p>Select a layer or a prop on the stage or in the list to place it, change its art or its look.</p>
      <p className="faint">Drag to move · handles scale and rotate · Alt-drag duplicates · arrows nudge (Shift ×10) · Shift-click or drag a box to select several.</p>
    </div>
  );
}

/** Edits through the store with the field's gesture (a scrub is one undo step). */
function useEdit(file: string) {
  return (f: (d: SetDoc) => SetDoc, o: Gesture = { gesture: null }) => {
    const d = projectStore().getState().docs[file]?.doc as SetDoc | undefined;
    if (!d) return;
    const next = f(d);
    if (next !== d) projectStore().getState().edit(file, next, o.gesture);
  };
}

function ItemInspector({ file, doc, r }: { file: string; doc: SetDoc; r: ItemRef }) {
  const it = getItem(doc, r)!;
  const edit = useEdit(file);
  const end = () => projectStore().getState().endGesture(file);
  const set = (patch: Partial<Item>, o?: Gesture) => edit((d) => updateItem(d, r, patch), o);
  const scale = it.scale ?? 1;
  const [sx, sy] = Array.isArray(scale) ? scale : [scale, scale];
  const [linked, setLinked] = useState(!Array.isArray(scale));
  const [idError, setIdError] = useState<string | null>(null);
  const source = metaOf(doc).sources?.[`${r.kind}:${r.id}`];
  const layer = r.kind === "layer" ? (it as Layer) : null;
  const prop = r.kind === "prop" ? (it as Prop) : null;
  const surfaces = doc.world?.surfaces ?? [];

  return (
    <>
      <Panel title={r.kind === "layer" ? "Layer" : "Prop"}>
        <Field label="Id" inline error={idError}>
          <TextField
            value={r.id}
            spellCheck={false}
            onCommit={(v) => {
              const id = v.trim();
              const p = idProblem(doc, r.kind, id, r.id);
              if (p) return setIdError(p);
              setIdError(null);
              edit((d) => renameItem(d, r, id));
              select([`${r.kind}:${id}`]);
            }}
          />
        </Field>
        <div className="sets-flags">
          <Checkbox checked={isHidden(doc, r)} onChange={() => toggleFlag("hidden", [r])} label="Hidden in the editor" />
          <Checkbox checked={isLocked(doc, r)} onChange={() => toggleFlag("locked", [r])} label="Locked" />
        </div>
      </Panel>
      <Panel title="Placement" collapsible storageKey="sets.placement">
        <div className="sets-grid2">
          <NumberField prefix="X" value={it.x ?? 0} step={1} onChange={(x, o) => set({ x }, o)} onGestureEnd={end} aria-label="X" />
          <NumberField prefix="Y" value={it.y ?? 0} step={1} onChange={(y, o) => set({ y }, o)} onGestureEnd={end} aria-label="Y" />
        </div>
        <div className="sets-scale-row">
          {linked ? (
            <NumberField prefix="Scale" value={sx} step={0.01} precision={3} onChange={(v, o) => set({ scale: v === 1 ? undefined : v }, o)} onGestureEnd={end} aria-label="Scale" />
          ) : (
            <>
              <NumberField prefix="SX" value={sx} step={0.01} precision={3} onChange={(v, o) => set({ scale: [v, sy] }, o)} onGestureEnd={end} aria-label="Scale X" />
              <NumberField prefix="SY" value={sy} step={0.01} precision={3} onChange={(v, o) => set({ scale: [sx, v] }, o)} onGestureEnd={end} aria-label="Scale Y" />
            </>
          )}
          <IconButton
            icon={linked ? Link2 : Link2Off}
            size="sm"
            label={linked ? "Scale each axis apart" : "Scale both axes together"}
            active={linked}
            onClick={() => {
              if (!linked) set({ scale: sx === 1 ? undefined : sx });
              setLinked(!linked);
            }}
          />
        </div>
        <div className="sets-grid2">
          <NumberField prefix="°" value={it.rotation ?? 0} step={1} onChange={(v, o) => set({ rotation: v || undefined }, o)} onGestureEnd={end} aria-label="Rotation" />
          <NumberField prefix="Z" value={it.z ?? 0} step={1} onChange={(v, o) => set({ z: v }, o)} onGestureEnd={end} aria-label="Z (draw order)" />
        </div>
        <Field label="Parallax" inline hint="1 moves with the camera, below 1 is far away, 0 is fixed to the screen, above 1 is in front.">
          <NumberField value={it.parallax ?? 1} step={0.05} min={0} max={4} precision={2} onChange={(v, o) => set({ parallax: v === 1 ? undefined : v }, o)} onGestureEnd={end} aria-label="Parallax" />
        </Field>
        <Field label="Opacity" inline>
          <NumberField value={Math.round((it.opacity ?? 1) * 100)} step={1} min={0} max={100} unit="%" onChange={(v, o) => set({ opacity: v === 100 ? undefined : v / 100 }, o)} onGestureEnd={end} aria-label="Opacity" />
        </Field>
      </Panel>
      <ArtPanel file={file} r={r} art={it.art} source={source} />
      {layer ? (
        <Panel title="Tile and scroll" collapsible storageKey="sets.tile" defaultOpen={!!(layer.tile || layer.scroll)}>
          <TileFields layer={layer} set={set} end={end} />
        </Panel>
      ) : null}
      <Panel title="Look" collapsible storageKey="sets.look" defaultOpen={!!(it.blend || it.filter)}>
        <Field label="Blend" inline>
          <Select value={it.blend ?? "normal"} onChange={(v) => set({ blend: v === "normal" ? undefined : v })} options={BLENDS.map((b) => ({ value: b, label: b }))} aria-label="Blend mode" />
        </Field>
        <FilterFields item={it} set={set} end={end} />
      </Panel>
      {prop ? (
        <Panel title="Body and ground" collapsible storageKey="sets.body" defaultOpen={!!(prop.body || prop.ground)}>
          <BodyFields prop={prop} set={set} end={end} />
          <Field label="Stands on" inline hint={surfaces.length ? "Its y follows the surface at its x." : "Add ground surfaces (world.surfaces) to stand props on slopes."}>
            <Select
              value={prop.ground?.surface ?? ""}
              disabled={!surfaces.length && !prop.ground}
              onChange={(v) => set({ ground: v ? { ...(prop.ground ?? {}), surface: v } : undefined })}
              options={[{ value: "", label: "Nothing (its own y)" }, ...surfaces.map((s) => ({ value: s.id, label: s.id })), ...(prop.ground && !surfaces.some((s) => s.id === prop.ground!.surface) ? [{ value: prop.ground.surface, label: `${prop.ground.surface} (missing)` }] : [])]}
              aria-label="Ground surface"
            />
          </Field>
          {prop.ground ? (
            <Field label="Sink" inline>
              <NumberField value={prop.ground.offset ?? 0} step={1} unit="px" onChange={(v, o) => set({ ground: { ...prop.ground!, offset: v || undefined } }, o)} onGestureEnd={end} aria-label="Ground offset" />
            </Field>
          ) : null}
        </Panel>
      ) : null}
    </>
  );
}

function ArtPanel({ file, r, art, source }: { file: string; r: ItemRef; art: string; source?: string }) {
  const edit = useEdit(file);
  const heavy = embeddedBytes(art) > 16 * 1024;
  const [draft, setDraft] = useState(art);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setDraft(art);
  }, [art, editing]);
  const check = useMemo(() => checkArt(draft, typeof DOMParser === "undefined" ? undefined : new DOMParser()), [draft]);
  const empty = useMemo(() => !artBounds(draft), [draft]);
  const dirty = draft !== art;
  const apply = () => {
    if (check.error) return;
    edit((d) => updateItem(d, r, { art: draft }));
    setEditing(false);
  };
  return (
    <Panel
      title="Art"
      collapsible
      storageKey="sets.art"
      actions={
        <Button size="sm" variant="ghost" icon={FileUp} onClick={() => void replaceFromFile(r).catch((e) => toastError("Could not replace the art", e))} tip="Replace the art with an SVG drawing or an image from disk (copied into assets/)">
          Replace…
        </Button>
      }
    >
      {source ? (
        <p className="sets-note">
          Imported from <span className="mono">{source}</span>
        </p>
      ) : null}
      {heavy && !editing ? (
        <div className="sets-art-heavy">
          <pre className="sets-code is-readonly">{elideData(art).slice(0, 600)}</pre>
          <Button size="sm" onClick={() => setEditing(true)}>
            Edit the Markup
          </Button>
        </div>
      ) : (
        <>
          <textarea
            className={`sets-code ${check.error ? "has-error" : ""}`}
            rows={8}
            spellCheck={false}
            value={draft}
            aria-label="SVG markup"
            onFocus={() => setEditing(true)}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              if (!dirty) setEditing(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) (e.preventDefault(), apply());
              if (e.key === "Escape") (e.preventDefault(), setDraft(art), setEditing(false));
            }}
          />
          <div className="sets-art-status">
            {check.error ? (
              <span className="sets-bad">
                <AlertCircle size={13} strokeWidth={1.75} aria-hidden /> {check.error}
              </span>
            ) : check.removed ? (
              <span className="sets-warn">
                <AlertCircle size={13} strokeWidth={1.75} aria-hidden /> Scripts, event handlers or outside links are not drawn
              </span>
            ) : empty ? (
              <span className="faint">Draws nothing the editor can measure</span>
            ) : (
              <span className="sets-good">
                <CheckCircle2 size={13} strokeWidth={1.75} aria-hidden /> Valid SVG
              </span>
            )}
            {dirty ? (
              <span className="row">
                <Button size="sm" variant="ghost" onClick={() => (setDraft(art), setEditing(false))}>
                  Revert
                </Button>
                <Button size="sm" variant="primary" onClick={apply} disabled={!!check.error} shortcut="Mod+Enter">
                  Apply
                </Button>
              </span>
            ) : null}
          </div>
        </>
      )}
    </Panel>
  );
}

type SetFn = (patch: Partial<Item>, o?: Gesture) => void;

function TileFields({ layer, set, end }: { layer: Layer; set: SetFn; end(): void }) {
  const tile = layer.tile ?? {};
  const scroll = layer.scroll;
  const [vx, vy] = Array.isArray(scroll) ? scroll : [scroll ?? 0, 0];
  const bounds = artBounds(layer.art);
  const period = (axis: "x" | "y") => Math.max(1, Math.round(bounds ? (axis === "x" ? bounds[2] : bounds[3]) : 1920));
  const tileSet = (axis: "x" | "y", v: number | undefined, o?: Gesture) => {
    const next = { ...tile, [axis]: v };
    if (next[axis] === undefined) delete next[axis];
    set({ tile: next.x || next.y ? next : undefined }, o);
  };
  return (
    <>
      <Checkbox checked={tile.x !== undefined} onChange={(on) => tileSet("x", on ? period("x") : undefined)} label="Repeat across" hint="The art repeats every period along x (draw one period from x = 0)" />
      {tile.x !== undefined ? (
        <Field label="Period X" inline>
          <NumberField value={tile.x} min={1} step={1} unit="px" onChange={(v, o) => tileSet("x", v, o)} onGestureEnd={end} aria-label="Tile period x" />
        </Field>
      ) : null}
      <Checkbox checked={tile.y !== undefined} onChange={(on) => tileSet("y", on ? period("y") : undefined)} label="Repeat down" />
      {tile.y !== undefined ? (
        <Field label="Period Y" inline>
          <NumberField value={tile.y} min={1} step={1} unit="px" onChange={(v, o) => tileSet("y", v, o)} onGestureEnd={end} aria-label="Tile period y" />
        </Field>
      ) : null}
      <Field label="Scroll" inline hint="Art px per second; play to watch it slide.">
        <div className="sets-grid2">
          <NumberField prefix="X" value={vx} step={1} onChange={(v, o) => set({ scroll: vy ? [v, vy] : v || undefined }, o)} onGestureEnd={end} aria-label="Scroll x" />
          <NumberField prefix="Y" value={vy} step={1} onChange={(v, o) => set({ scroll: v ? [vx, v] : vx || undefined }, o)} onGestureEnd={end} aria-label="Scroll y" />
        </div>
      </Field>
    </>
  );
}

function FilterFields({ item, set, end }: { item: Item; set: SetFn; end(): void }) {
  const f = item.filter ?? {};
  const put = (k: "blur" | "brightness" | "saturate" | "glow", v: number | undefined, o?: Gesture) => {
    const next: Record<string, unknown> = { ...f, [k]: v };
    if (v === undefined) delete next[k];
    set({ filter: Object.keys(next).length ? (next as Item["filter"]) : undefined }, o);
  };
  const glow = typeof f.glow === "number" ? f.glow : f.glow ? (f.glow.radius ?? 12) : 0;
  return (
    <div className="sets-grid2">
      <NumberField prefix="Blur" value={f.blur ?? 0} min={0} step={0.5} precision={1} onChange={(v, o) => put("blur", v || undefined, o)} onGestureEnd={end} aria-label="Blur" />
      <NumberField prefix="Glow" value={glow} min={0} step={1} onChange={(v, o) => put("glow", v || undefined, o)} onGestureEnd={end} aria-label="Glow radius" />
      <NumberField prefix="Bright" value={f.brightness ?? 1} min={0} step={0.05} precision={2} onChange={(v, o) => put("brightness", v === 1 ? undefined : v, o)} onGestureEnd={end} aria-label="Brightness" />
      <NumberField prefix="Sat" value={f.saturate ?? 1} min={0} step={0.05} precision={2} onChange={(v, o) => put("saturate", v === 1 ? undefined : v, o)} onGestureEnd={end} aria-label="Saturation" />
    </div>
  );
}

function BodyFields({ prop, set, end }: { prop: Prop; set: SetFn; end(): void }) {
  const body = prop.body;
  const b = artBounds(prop.art);
  const fitBox = (): [number, number] => (b ? [Math.round(b[2] - b[0]), Math.round(b[3] - b[1])] : [100, 100]);
  const shapeKind = body && "circle" in body.shape ? "circle" : "box";
  return (
    <>
      <Field label="Body" inline hint={body?.type === "dynamic" ? "Falls and bounces in scenes (simulated); drawn at rest here." : body ? undefined : "A rigid body makes it collide in scenes."}>
        <Select
          value={body?.type ?? "none"}
          onChange={(v) => set({ body: v === "none" ? undefined : { ...(body ?? { shape: { box: fitBox() } }), type: v as "static" | "dynamic" | "kinematic" } })}
          options={[
            { value: "none", label: "None" },
            { value: "static", label: "Static (a wall, a floor)" },
            { value: "dynamic", label: "Dynamic (falls, bounces)" },
            { value: "kinematic", label: "Kinematic (moved by tracks)" },
          ]}
          aria-label="Rigid body"
        />
      </Field>
      {body ? (
        <>
          <Field label="Shape" inline>
            <Segmented
              value={shapeKind}
              size="sm"
              onChange={(k) => set({ body: { ...body, shape: k === "circle" ? { circle: Math.round(Math.max(...fitBox()) / 2) } : { box: fitBox() } } })}
              options={[
                { value: "box", label: "Box" },
                { value: "circle", label: "Circle" },
              ]}
              aria-label="Body shape"
            />
          </Field>
          {"circle" in body.shape ? (
            <Field label="Radius" inline>
              <NumberField value={body.shape.circle} min={1} step={1} unit="px" onChange={(v, o) => set({ body: { ...body, shape: { circle: v } } }, o)} onGestureEnd={end} aria-label="Radius" />
            </Field>
          ) : (
            <div className="sets-grid2">
              <NumberField prefix="W" value={body.shape.box[0]} min={1} step={1} onChange={(v, o) => set({ body: { ...body, shape: { box: [v, (body.shape as { box: [number, number] }).box[1]] } } }, o)} onGestureEnd={end} aria-label="Box width" />
              <NumberField prefix="H" value={body.shape.box[1]} min={1} step={1} onChange={(v, o) => set({ body: { ...body, shape: { box: [(body.shape as { box: [number, number] }).box[0], v] } } }, o)} onGestureEnd={end} aria-label="Box height" />
            </div>
          )}
          <div className="sets-grid2">
            <NumberField prefix="Bounce" value={body.restitution ?? 0.3} min={0} max={1} step={0.05} precision={2} onChange={(v, o) => set({ body: { ...body, restitution: v } }, o)} onGestureEnd={end} aria-label="Restitution" />
            <NumberField prefix="Friction" value={body.friction ?? 0.5} min={0} step={0.05} precision={2} onChange={(v, o) => set({ body: { ...body, friction: v } }, o)} onGestureEnd={end} aria-label="Friction" />
          </div>
        </>
      ) : null}
    </>
  );
}

function MultiInspector({ doc, refs }: { doc: SetDoc; refs: ItemRef[] }) {
  const allHidden = refs.every((r) => isHidden(doc, r));
  const allLocked = refs.every((r) => isLocked(doc, r));
  const op = refs.map((r) => getItem(doc, r)?.opacity ?? 1);
  const same = op.every((v) => v === op[0]);
  return (
    <Panel title={`${refs.length} items selected`}>
      <ul className="sets-multi">
        {refs.map((r) => (
          <li key={`${r.kind}:${r.id}`}>
            <span className="faint">{r.kind}</span> {r.id}
          </li>
        ))}
      </ul>
      <Field label="Opacity" inline hint={same ? undefined : "Mixed: a new value sets them all."}>
        <NumberField value={Math.round(op[0] * 100)} min={0} max={100} step={1} unit="%" onChange={(v, o) => editSet((d) => refs.reduce((x, r) => updateItem(x, r, { opacity: v === 100 ? undefined : v / 100 }), d), o.gesture)} aria-label="Opacity of the selection" />
      </Field>
      <div className="row">
        <Checkbox checked={allHidden} onChange={() => toggleFlag("hidden", refs)} label="Hidden" />
        <Checkbox checked={allLocked} onChange={() => toggleFlag("locked", refs)} label="Locked" />
      </div>
      <Button variant="danger" icon={Trash2} size="sm" onClick={() => deleteSelection(refs)} shortcut="Delete">
        Delete {refs.length} Items
      </Button>
    </Panel>
  );
}

// ------------------------------------------------------------------------------------- set settings

function SetSettings({ file, doc }: { file: string; doc: SetDoc }) {
  const edit = useEdit(file);
  const end = () => projectStore().getState().endGesture(file);
  const entry = useProject((s) => s.manifest?.sets.find((x) => x.file === file));
  const mark = useSetsUi((s) => s.mark);
  const problems = useMemo(() => {
    const v = validateSet(doc, file);
    if (!v.ok) return v.problems.map((p) => `${p.path ? `${p.path}: ` : ""}${p.message}`);
    return validateScene(setToScene(doc)).issues.filter((i) => i.severity === "error").map((i) => `${i.path ? `${i.path}: ` : ""}${i.message}`);
  }, [doc, file]);
  const ambient = doc.lighting?.ambient;
  const vignette = doc.lighting?.vignette;
  const grade = doc.lighting?.grade;
  const setLighting = (patch: Partial<NonNullable<SetDoc["lighting"]>>, o?: Gesture) =>
    edit((d) => {
      const l: Record<string, unknown> = { ...(d.lighting ?? {}), ...patch };
      for (const k of Object.keys(l)) if (l[k] === undefined) delete l[k];
      const out = { ...d, lighting: l as SetDoc["lighting"] };
      if (!Object.keys(l).length) delete out.lighting;
      return out;
    }, o);
  const camera = doc.camera;
  const setCamera = (patch: Partial<NonNullable<SetDoc["camera"]>> | null, o?: Gesture) =>
    edit((d) => {
      if (!patch) {
        const { camera: _c, ...rest } = d;
        return rest as SetDoc;
      }
      return { ...d, camera: { ...(d.camera ?? {}), ...patch } };
    }, o);

  return (
    <>
      <Panel title="Set">
        <Field label="Name" inline>
          <TextField value={entry?.name ?? ""} onCommit={(name) => entry && name.trim() && void projectStore().getState().updateItem("sets", entry.id, { name: name.trim() }).catch((e) => toastError("Could not rename the set", e))} />
        </Field>
        <Field label="Size" inline hint="Usually the project's size.">
          <div className="sets-grid2">
            <NumberField prefix="W" value={doc.width} min={16} max={7680} step={2} onChange={(width) => edit((d) => ({ ...d, width }))} aria-label="Width" />
            <NumberField prefix="H" value={doc.height} min={16} max={7680} step={2} onChange={(height) => edit((d) => ({ ...d, height }))} aria-label="Height" />
          </div>
        </Field>
        <Field label="Background" inline hint="Under everything (the scene's background).">
          <ColorField value={doc.background ?? "#000000"} onChange={(background, o) => edit((d) => ({ ...d, background }), o)} aria-label="Background colour" />
        </Field>
        <Field label="Ground line" inline hint="world.ground: where rigid bodies land; drag it on the stage. Actors stand on their own y or on surfaces.">
          <div className="row">
            <Checkbox checked={doc.world?.ground !== undefined} onChange={(on) => edit((d) => ({ ...d, world: on ? { ...(d.world ?? {}), ground: Math.round(d.height * 0.83) } : withoutKey(d.world, "ground") }))} label="" />
            <NumberField value={doc.world?.ground ?? 0} disabled={doc.world?.ground === undefined} step={1} unit="px" onChange={(ground, o) => edit((d) => ({ ...d, world: { ...(d.world ?? {}), ground } }), o)} onGestureEnd={end} aria-label="Ground y" />
          </div>
        </Field>
      </Panel>
      <Panel title="Default camera" collapsible storageKey="sets.camera" defaultOpen={!!camera}>
        <Checkbox checked={!!camera} onChange={(on) => setCamera(on ? { x: doc.width / 2, y: doc.height / 2, zoom: 1 } : null)} label="Scenes start framed here" hint="Copied into scenes with the set; shown as a dashed frame." />
        {camera ? (
          <>
            <div className="sets-grid2">
              <NumberField prefix="X" value={camera.x ?? doc.width / 2} step={1} onChange={(x, o) => setCamera({ x }, o)} onGestureEnd={end} aria-label="Camera x" />
              <NumberField prefix="Y" value={camera.y ?? doc.height / 2} step={1} onChange={(y, o) => setCamera({ y }, o)} onGestureEnd={end} aria-label="Camera y" />
            </div>
            <Field label="Zoom" inline>
              <NumberField value={camera.zoom ?? 1} min={0.05} max={20} step={0.05} precision={2} onChange={(zoom, o) => setCamera({ zoom }, o)} onGestureEnd={end} aria-label="Camera zoom" />
            </Field>
          </>
        ) : null}
      </Panel>
      <Panel title="Lighting" collapsible storageKey="sets.lighting" defaultOpen={!!doc.lighting}>
        <Checkbox checked={!!ambient} onChange={(on) => setLighting({ ambient: on ? { color: "#2A1C5E", opacity: 0.35 } : undefined })} label="Ambient darkness" hint="A multiply layer over the frame (night, a dim room)." />
        {ambient ? (
          <div className="sets-grid2">
            <ColorField value={ambient.color ?? "#000000"} onChange={(color, o) => setLighting({ ambient: { ...ambient, color } }, o)} aria-label="Ambient colour" />
            <NumberField value={Math.round((ambient.opacity ?? 0.5) * 100)} min={0} max={100} unit="%" onChange={(v, o) => setLighting({ ambient: { ...ambient, opacity: v / 100 } }, o)} onGestureEnd={end} aria-label="Ambient opacity" />
          </div>
        ) : null}
        <Checkbox checked={!!grade} onChange={(on) => setLighting({ grade: on ? { color: "#FFB86B", opacity: 0.14, blend: "soft-light" } : undefined })} label="Colour grade" />
        {grade ? (
          <div className="sets-grid2">
            <ColorField value={grade.color ?? "#FFB86B"} onChange={(color, o) => setLighting({ grade: { ...grade, color } }, o)} aria-label="Grade colour" />
            <NumberField value={Math.round((grade.opacity ?? 0.15) * 100)} min={0} max={100} unit="%" onChange={(v, o) => setLighting({ grade: { ...grade, opacity: v / 100 } }, o)} onGestureEnd={end} aria-label="Grade opacity" />
          </div>
        ) : null}
        <Checkbox checked={!!vignette} onChange={(on) => setLighting({ vignette: on ? { color: "#000000", opacity: 0.25 } : undefined })} label="Vignette" />
        {vignette ? (
          <Field label="Strength" inline>
            <NumberField value={Math.round((vignette.opacity ?? 0.25) * 100)} min={0} max={100} unit="%" onChange={(v, o) => setLighting({ vignette: { ...vignette, opacity: v / 100 } }, o)} onGestureEnd={end} aria-label="Vignette opacity" />
          </Field>
        ) : null}
        {doc.lighting?.lights?.length ? <p className="sets-note">{doc.lighting.lights.length} light(s) kept as written in the file.</p> : null}
      </Panel>
      <Panel
        title="Marks"
        collapsible
        storageKey="sets.marks"
        actions={
          <IconButton
            icon={Plus}
            size="sm"
            label="Add Mark"
            onClick={() =>
              edit((d) => {
                const taken = new Set((d.marks ?? []).map((m) => m.id));
                let id = "mark";
                for (let i = 2; taken.has(id); i++) id = `mark-${i}`;
                useSetsUi.setState({ mark: id });
                return { ...d, marks: [...(d.marks ?? []), { id, x: Math.round(d.width / 2), y: d.world?.ground ?? Math.round(d.height * 0.83) }] };
              })
            }
          />
        }
      >
        {(doc.marks ?? []).length ? (
          <div className="sets-marks">
            {(doc.marks ?? []).map((m, i) => (
              <div key={i} className={`sets-mark-row ${mark === m.id ? "is-selected" : ""}`} onFocus={() => useSetsUi.setState({ mark: m.id })}>
                <MapPin size={13} strokeWidth={1.75} aria-hidden />
                <TextField
                  size="sm"
                  value={m.id}
                  spellCheck={false}
                  aria-label="Mark id"
                  onCommit={(v) => {
                    const id = v.trim();
                    if (!id || (doc.marks ?? []).some((x, j) => j !== i && x.id === id)) return;
                    edit((d) => ({ ...d, marks: (d.marks ?? []).map((x, j) => (j === i ? { ...x, id } : x)) }));
                  }}
                />
                <NumberField prefix="X" value={m.x} step={1} onChange={(x, o) => edit((d) => ({ ...d, marks: (d.marks ?? []).map((q, j) => (j === i ? { ...q, x } : q)) }), o)} onGestureEnd={end} aria-label="Mark x" />
                <NumberField prefix="Y" value={m.y} step={1} onChange={(y, o) => edit((d) => ({ ...d, marks: (d.marks ?? []).map((q, j) => (j === i ? { ...q, y } : q)) }), o)} onGestureEnd={end} aria-label="Mark y" />
                <IconButton icon={Trash2} size="sm" label={`Delete mark ${m.id}`} onClick={() => edit((d) => ({ ...d, marks: (d.marks ?? []).filter((_, j) => j !== i) }))} />
              </div>
            ))}
          </div>
        ) : (
          <p className="sets-note">Marks are named places (a door, a seat) scenes can put actors at. Add one, then drag its pin on the stage.</p>
        )}
      </Panel>
      <Panel title="Validation" collapsible storageKey="sets.validation">
        {problems.length ? (
          <ul className="sets-problems">
            {problems.slice(0, 8).map((p, i) => (
              <li key={i}>
                <AlertCircle size={13} strokeWidth={1.75} aria-hidden /> {p}
              </li>
            ))}
          </ul>
        ) : (
          <p className="sets-good">
            <CheckCircle2 size={13} strokeWidth={1.75} aria-hidden /> The engine accepts this set.
          </p>
        )}
      </Panel>
    </>
  );
}

function withoutKey<T extends object | undefined, K extends string>(o: T, k: K): T | undefined {
  if (!o) return o;
  const { [k]: _gone, ...rest } = o as Record<string, unknown>;
  return (Object.keys(rest).length ? rest : undefined) as T | undefined;
}

