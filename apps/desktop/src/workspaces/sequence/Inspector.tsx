import type { SequenceDoc, ShotTransitionDef } from "@anime-studio/core";
import { AlertCircle, AlertTriangle, Copy, Scissors, Trash2 } from "lucide-react";
import { isExternalRef, resolveRef } from "../../project/paths";
import { projectStore, useProject } from "../../project/store";
import { Button } from "../../ui/Button";
import { Checkbox, ColorField, Field, NumberField, Segmented, Select } from "../../ui/fields";
import { Panel } from "../../ui/Panel";
import { TRANSITION_DEFAULTS, TRANSITION_TYPES, type TransitionType, effectiveTransition, ensureScene, maxShotDuration, setTransition, shortDuration, tidy, updateShot } from "./model";
import { sceneName } from "./Timeline";
import type { SequenceData } from "./useSequenceData";

const edit = (file: string, doc: SequenceDoc, gesture: string | null = null) => projectStore().getState().edit(file, doc, gesture);
const endGesture = (file: string) => projectStore().getState().endGesture(file);

const TYPE_LABEL: Record<TransitionType, string> = { cut: "Cut", crossfade: "Crossfade", fade: "Fade through a colour", iris: "Iris", wipe: "Wipe", flash: "Flash" };

/** The fields of the transition into a shot (in the inspector and the transition dialog). */
export function TransitionFields({ file, doc, index, data }: { file: string; doc: SequenceDoc; index: number; data: SequenceData }) {
  const shot = doc.shots[index];
  if (!shot) return null;
  const tr = effectiveTransition(shot);
  const raw: ShotTransitionDef = shot.transition ?? { type: "cut" };
  const set = (patch: Partial<ShotTransitionDef>, gesture: string | null = null) => {
    const next: Record<string, unknown> = { ...raw, ...patch };
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    edit(file, setTransition(doc, index, next as ShotTransitionDef), gesture);
  };
  const changeType = (type: TransitionType) => {
    // Keep only what the new type uses.
    const keep: Partial<ShotTransitionDef> = { type };
    if (type !== "cut" && raw.duration !== undefined) keep.duration = raw.duration;
    if ((type === "fade" || type === "iris" || type === "wipe" || type === "flash") && raw.color) keep.color = raw.color;
    if (type === "wipe" && raw.direction) keep.direction = raw.direction;
    if (type === "iris" && raw.target !== undefined) keep.target = raw.target;
    edit(file, setTransition(doc, index, keep as ShotTransitionDef));
  };
  // Iris targets: the ids of this shot's scene (then the previous shot's).
  const ids = new Set<string>();
  for (const k of [index, index - 1]) {
    const s = doc.shots[k];
    const e = s && data.scenes?.[s.scene];
    if (e && "scene" in e) {
      for (const a of e.scene.compiled.actors) ids.add(a.id);
      for (const p of e.scene.compiled.props) ids.add(p.id);
    }
  }
  const target = raw.target;
  const targetValue = target === undefined ? "" : Array.isArray(target) ? "\u0000point" : target;
  return (
    <div className="seq-fields">
      {index === 0 ? <p className="seq-hint">The first shot opens the sequence: only crossfades and through-colour transitions between shots apply.</p> : null}
      <Field label="Type" inline>
        <Select<TransitionType> value={tr.type} onChange={changeType} options={TRANSITION_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))} aria-label="Transition type" />
      </Field>
      {tr.type !== "cut" ? (
        <Field label="Duration" inline hint={raw.duration === undefined ? `Default ${TRANSITION_DEFAULTS[tr.type]} s` : tr.type === "crossfade" ? "The shots overlap by this long." : "Half before the cut, half after."}>
          <NumberField value={tr.duration} min={0} max={10} step={0.05} unit="s" onChange={(duration, o) => set({ duration: tidy(duration) }, o.gesture)} onGestureEnd={() => endGesture(file)} aria-label="Transition duration" />
        </Field>
      ) : null}
      {tr.type === "fade" || tr.type === "iris" || tr.type === "wipe" || tr.type === "flash" ? (
        <Field label="Colour" inline>
          <ColorField value={raw.color ?? (tr.type === "flash" ? "#FFFFFF" : "#000000")} onChange={(color, o) => set({ color }, o.gesture)} aria-label="Transition colour" />
        </Field>
      ) : null}
      {tr.type === "wipe" ? (
        <Field label="Direction" inline>
          <Segmented
            size="sm"
            value={raw.direction ?? "right"}
            onChange={(direction) => set({ direction })}
            aria-label="Wipe direction"
            options={[
              { value: "left", label: "Left" },
              { value: "right", label: "Right" },
              { value: "up", label: "Up" },
              { value: "down", label: "Down" },
            ]}
          />
        </Field>
      ) : null}
      {tr.type === "iris" ? (
        <>
          <Field label="Centre" inline hint="An actor or prop the iris closes and opens on, or a point of the screen.">
            <Select
              value={targetValue}
              onChange={(v) => set({ target: v === "" ? undefined : v === "\u0000point" ? [doc.width / 2, doc.height / 2] : v })}
              options={[{ value: "", label: "Middle of the screen" }, ...[...ids].map((id) => ({ value: id, label: id })), ...(typeof target === "string" && !ids.has(target) ? [{ value: target, label: `${target} (not found)` }] : []), { value: "\u0000point", label: "A point…" }]}
              aria-label="Iris centre"
            />
          </Field>
          {Array.isArray(target) ? (
            <Field label="" inline>
              <div className="row">
                <NumberField prefix="X" value={target[0]} step={1} onChange={(x, o) => set({ target: [x, target[1]] }, o.gesture)} onGestureEnd={() => endGesture(file)} aria-label="Iris centre X" />
                <NumberField prefix="Y" value={target[1]} step={1} onChange={(y, o) => set({ target: [target[0], y] }, o.gesture)} onGestureEnd={() => endGesture(file)} aria-label="Iris centre Y" />
              </div>
            </Field>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function ShotFields({ file, doc, index, data }: { file: string; doc: SequenceDoc; index: number; data: SequenceData }) {
  const manifestScenes = useProject((s) => s.manifest?.scenes ?? []);
  const shot = doc.shots[index];
  const l = data.shots[index];
  if (!shot || !l) return null;
  const sceneDur = data.durations[shot.scene];
  const set = (patch: Parameters<typeof updateShot>[2], gesture: string | null = null) => edit(file, updateShot(doc, index, patch), gesture);
  const entry = data.scenes?.[shot.muteSpeech ? `${shot.scene}\u0000mute` : shot.scene];
  const declared = Object.keys(doc.scenes);
  const declaredFiles = new Set(Object.values(doc.scenes).filter((r) => !isExternalRef(r)).map((r) => resolveRef(file, r)));
  const sceneOptions = [
    ...declared.map((id) => ({ value: id, label: sceneName(file, doc, id) })),
    ...manifestScenes.filter((s) => !declaredFiles.has(s.file)).map((s) => ({ value: `\u0000${s.id}`, label: `${s.name} (add to the sequence)` })),
  ];
  const max = sceneDur !== undefined ? maxShotDuration({ from: l.from, speed: l.speed }, sceneDur) : undefined;
  return (
    <div className="seq-fields">
      {entry && "error" in entry ? (
        <p className="seq-error">
          <AlertCircle size={13} strokeWidth={1.75} aria-hidden /> {entry.error}
        </p>
      ) : null}
      <Field label="Scene" inline>
        <Select
          value={shot.scene}
          onChange={(v) => {
            if (v.startsWith("\u0000")) {
              const s = manifestScenes.find((x) => x.id === v.slice(1));
              if (!s) return;
              const r = ensureScene(doc, file, s.id, s.file);
              edit(file, updateShot(r.doc, index, { scene: r.id, from: undefined, duration: undefined }));
            } else edit(file, updateShot(doc, index, { scene: v, from: undefined, duration: undefined }));
          }}
          options={sceneOptions}
          aria-label="Scene"
        />
      </Field>
      <Field label="From" inline hint={sceneDur !== undefined ? `The scene is ${shortDuration(sceneDur)} long.` : undefined}>
        <NumberField value={l.from} min={0} max={sceneDur ?? 1e6} step={1 / doc.fps} precision={3} unit="s" onChange={(from, o) => set({ from: from > 0 ? tidy(from) : undefined }, o.gesture)} onGestureEnd={() => endGesture(file)} aria-label="Start in the scene" />
      </Field>
      <Field label="Duration" inline>
        <div className="row">
          <NumberField value={l.duration} min={1 / doc.fps} max={max ?? 1e6} step={1 / doc.fps} precision={3} unit="s" onChange={(duration, o) => set({ duration: tidy(duration) }, o.gesture)} onGestureEnd={() => endGesture(file)} aria-label="Shot duration" />
          <Checkbox checked={shot.duration === undefined} onChange={(rest) => set({ duration: rest ? undefined : tidy(l.duration) })} label="To the end" />
        </div>
      </Field>
      <Field label="Speed" inline hint={l.speed !== 1 ? "A shot not at speed 1 is silent. Negative plays backwards from From." : undefined}>
        <NumberField value={l.speed} min={-16} max={16} step={0.25} precision={2} unit="×" onChange={(speed, o) => speed !== 0 && set({ speed: speed === 1 ? undefined : speed }, o.gesture)} onGestureEnd={() => endGesture(file)} aria-label="Speed" />
      </Field>
      <Field label="Overlay" inline>
        <Select
          value={shot.overlay ?? ""}
          onChange={(v) => set({ overlay: v === "vhs" ? "vhs" : undefined })}
          options={[
            { value: "", label: "None" },
            { value: "vhs", label: "VHS rewind" },
          ]}
          aria-label="Overlay"
        />
      </Field>
      <Checkbox checked={!!shot.muteSpeech} onChange={(m) => set({ muteSpeech: m || undefined })} label="Mute speech" hint="Shows the scene without its lines (no lip sync, no voices): replays under other audio." />
    </div>
  );
}

function SequenceFields({ file, doc, data }: { file: string; doc: SequenceDoc; data: SequenceData }) {
  const set = (patch: Partial<SequenceDoc>, gesture: string | null = null) => edit(file, { ...doc, ...patch }, gesture);
  const duration = data.shots.length ? Math.max(...data.shots.map((s) => s.end)) : 0;
  return (
    <div className="seq-fields">
      <Field label="Size" inline>
        <div className="row">
          <NumberField prefix="W" value={doc.width} min={16} max={7680} step={2} onChange={(width, o) => set({ width: Math.round(width) }, o.gesture)} onGestureEnd={() => endGesture(file)} aria-label="Width" />
          <NumberField prefix="H" value={doc.height} min={16} max={7680} step={2} onChange={(height, o) => set({ height: Math.round(height) }, o.gesture)} onGestureEnd={() => endGesture(file)} aria-label="Height" />
        </div>
      </Field>
      <Field label="Frame rate" inline>
        <Select value={String(doc.fps)} onChange={(v) => set({ fps: Number(v) })} options={[...new Set([12, 15, 24, 25, 30, 48, 50, 60, doc.fps])].sort((a, b) => a - b).map((f) => ({ value: String(f), label: `${f} fps` }))} aria-label="Frame rate" />
      </Field>
      <p className="seq-hint tabular">
        {doc.shots.length} shot{doc.shots.length === 1 ? "" : "s"} · {shortDuration(duration)} · {Object.keys(doc.scenes).length} scene{Object.keys(doc.scenes).length === 1 ? "" : "s"} declared
      </p>
    </div>
  );
}

/** Problems found by the engine and the loader, shown in the inspector. */
export function Problems({ data }: { data: SequenceData }) {
  const errors = [...data.issues.filter((i) => i.severity === "error").map((i) => `${i.path}: ${i.message}`), ...(data.error ? [data.error] : [])];
  const warnings = [...data.issues.filter((i) => i.severity === "warning").map((i) => `${i.path}: ${i.message}`), ...data.warnings, ...data.audioProblems];
  if (!errors.length && !warnings.length) return null;
  return (
    <ul className="seq-problems" aria-label="Problems">
      {[...new Set(errors)].map((m) => (
        <li key={m} className="seq-error">
          <AlertCircle size={13} strokeWidth={1.75} aria-hidden /> {m}
        </li>
      ))}
      {[...new Set(warnings)].map((m) => (
        <li key={m} className="seq-warning">
          <AlertTriangle size={13} strokeWidth={1.75} aria-hidden /> {m}
        </li>
      ))}
    </ul>
  );
}

/** The inspector: the selected shot (and the transition into it), or the sequence's own settings. */
export function Inspector({ file, doc, data, selection, onSplit, onDuplicate, onDelete }: { file: string; doc: SequenceDoc; data: SequenceData; selection: number[]; onSplit(): void; onDuplicate(): void; onDelete(): void }) {
  const one = selection.length === 1 ? selection[0] : null;
  return (
    <div className="seq-inspector">
      <Problems data={data} />
      {one !== null && doc.shots[one] ? (
        <>
          <Panel
            title={`Shot ${one + 1}`}
            actions={
              <>
                <Button size="sm" variant="ghost" icon={Scissors} onClick={onSplit} shortcut="S" tip="Split at the playhead" aria-label="Split at the playhead" />
                <Button size="sm" variant="ghost" icon={Copy} onClick={onDuplicate} shortcut="Mod+D" tip="Duplicate" aria-label="Duplicate shot" />
                <Button size="sm" variant="ghost" icon={Trash2} onClick={onDelete} shortcut="Delete" tip="Delete" aria-label="Delete shot" disabled={doc.shots.length < 2} />
              </>
            }
          >
            <ShotFields file={file} doc={doc} index={one} data={data} />
          </Panel>
          <Panel title="Transition in" collapsible storageKey="seq.transition">
            <TransitionFields file={file} doc={doc} index={one} data={data} />
          </Panel>
        </>
      ) : selection.length > 1 ? (
        <Panel title={`${selection.length} shots`}>
          <p className="seq-hint">Drag them together on the timeline, or:</p>
          <div className="row">
            <Button size="sm" icon={Copy} onClick={onDuplicate} shortcut="Mod+D">
              Duplicate
            </Button>
            <Button size="sm" variant="danger" icon={Trash2} onClick={onDelete} shortcut="Delete" disabled={selection.length >= doc.shots.length}>
              Delete
            </Button>
          </div>
        </Panel>
      ) : (
        <p className="seq-hint seq-pad">Select a shot on the timeline to edit it.</p>
      )}
      <Panel title="Sequence" collapsible storageKey="seq.settings">
        <SequenceFields file={file} doc={doc} data={data} />
      </Panel>
    </div>
  );
}
