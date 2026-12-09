import { Clipboard, FileImage } from "lucide-react";
import { useState } from "react";
import { create } from "zustand";
import type { SetDoc } from "../../project/schema";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { Field, Segmented, TextField } from "../../ui/fields";
import type { MenuItem } from "../../ui/Menu";
import { toast, toastError } from "../../ui/Toast";
import { checkArt, offsetArt, svgFileToArt } from "./art";
import { currentSet, editSet } from "./commands";
import { type ImportResult, LARGE_EMBED, pickArt } from "./importing";
import { SHAPES } from "./library";
import { type Item, type ItemKind, type ItemRef, addItem, freeId, getItem, itemKey, setSource, updateItem } from "./model";
import { select } from "./state";

/**
 * Adding content to a set: the built-in shapes, a drawing or an image from disk, pasted SVG; and
 * replacing an item's art from a file.
 */

const groundOf = (d: SetDoc) => d.world?.ground ?? Math.round(d.height * 0.83);

/** Where a new prop goes: the frame's centre on the ground (windows on the wall, clouds in the sky). */
function spot(d: SetDoc, shape?: string): [number, number] {
  const x = Math.round(d.width / 2);
  if (shape === "window") return [x, Math.round(d.height * 0.36)];
  if (shape === "cloud") return [x, Math.round(d.height * 0.18)];
  if (shape === "rect" || shape === "ellipse") return [x, Math.round(d.height / 2)];
  return [x, groundOf(d)];
}

function addAndSelect(kind: ItemKind, item: Item, source?: string): ItemRef | null {
  let ref: ItemRef | null = null;
  editSet((d) => {
    const r = addItem(d, kind, item);
    ref = r.ref;
    return source ? setSource(r.doc, r.ref, source) : r.doc;
  });
  if (ref) select([itemKey(ref)]);
  return ref;
}

export function addShape(shapeId: string, kind: ItemKind): void {
  const c = currentSet();
  const shape = SHAPES.find((s) => s.id === shapeId);
  if (!c || !shape) return;
  const id = freeId(c.doc, kind, shape.id);
  const item = shape.make(c.doc, id, spot(c.doc, shape.id));
  // A shape made as a prop but added as a layer (or the reverse) keeps its art and placement.
  addAndSelect(kind, item);
}

/** Imported art placed for its kind: a prop stands on its bottom centre on the ground; a layer is centred in the frame. Big drawings are scaled to fit. */
function placeImported(d: SetDoc, kind: ItemKind, r: ImportResult, id: string): Item {
  const fit = Math.min(1, (d.height * (kind === "prop" ? 0.6 : 1)) / r.height, (d.width * (kind === "prop" ? 0.8 : 1)) / r.width);
  const scale = Math.round(fit * 1000) / 1000;
  if (kind === "prop") {
    const [x, y] = spot(d);
    return { id, x, y, ...(scale !== 1 ? { scale } : {}), art: offsetArt(r.art, -r.width / 2, -r.height) };
  }
  return { id, x: Math.round((d.width - r.width * scale) / 2), y: Math.round((d.height - r.height * scale) / 2), ...(scale !== 1 ? { scale } : {}), art: r.art };
}

function warnLarge(r: ImportResult) {
  if (r.embedded > LARGE_EMBED) toast({ kind: "warning", title: "Large image embedded", message: `${Math.round(r.embedded / 1024 / 1024)} MB of image data now lives in the set file. Smaller or SVG art keeps sets quick to load.` });
}

export async function addFromFile(kind: ItemKind): Promise<void> {
  const c = currentSet();
  if (!c) return;
  try {
    const r = await pickArt((stem) => freeId(c.doc, kind, stem));
    if (!r) return;
    const d = currentSet()!.doc;
    const id = freeId(d, kind, r.stem);
    addAndSelect(kind, placeImported(d, kind, r, id), r.asset);
    toast({ kind: "success", title: `Added ${kind} "${id}"`, message: `The file was copied to ${r.asset}.` });
    warnLarge(r);
  } catch (e) {
    toastError("Could not import the file", e);
  }
}

/** Replaces an item's art from a file, keeping its placement and look (a prop keeps standing on the same point). */
export async function replaceFromFile(ref: ItemRef): Promise<void> {
  const c = currentSet();
  if (!c) return;
  try {
    const r = await pickArt((stem) => freeId(c.doc, ref.kind, stem));
    if (!r) return;
    editSet((d) => {
      if (!getItem(d, ref)) return d;
      const art = ref.kind === "prop" ? offsetArt(r.art, -r.width / 2, -r.height) : r.art;
      return setSource(updateItem(d, ref, { art }), ref, r.asset);
    });
    toast({ kind: "success", title: `Replaced the art of "${ref.id}"`, message: `The file was copied to ${r.asset}.` });
    warnLarge(r);
  } catch (e) {
    toastError("Could not import the file", e);
  }
}

/** The "Add Layer" / "Add Prop" menu. */
export function addMenu(kind: ItemKind): MenuItem[] {
  return [
    { label: "From File…", icon: FileImage, onSelect: () => void addFromFile(kind) },
    { label: "Paste SVG…", icon: Clipboard, onSelect: () => usePaste.setState({ open: kind }) },
    "separator",
    ...SHAPES.map((s) => ({ label: s.name, onSelect: () => addShape(s.id, kind) })),
  ];
}

const usePaste = create<{ open: ItemKind | null }>(() => ({ open: null }));
export const openPaste = (kind: ItemKind): void => usePaste.setState({ open: kind });

/** Turns pasted text into art: a whole SVG document (its drawing) or markup to go inside one. */
export function pastedArt(text: string, prefix: string): { art: string; width?: number; height?: number } {
  const t = text.trim();
  if (/<svg\b/i.test(t)) return svgFileToArt(t, prefix);
  return { art: t };
}

/** The "Paste SVG" dialog (mounted once by the workspace). */
export function PasteDialog() {
  const open = usePaste((s) => s.open);
  const [text, setText] = useState("");
  const [kind, setKind] = useState<ItemKind>("prop");
  const [id, setId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const shownKind = open ? kind : "prop";
  const close = () => {
    usePaste.setState({ open: null });
    setError(null);
  };
  const add = () => {
    const c = currentSet();
    if (!c) return close();
    try {
      const base = freeId(c.doc, kind, id.trim() || (kind === "layer" ? "drawing" : "drawing"));
      const r = pastedArt(text, base);
      const check = checkArt(r.art, new DOMParser());
      if (check.error) return setError(`Not valid SVG: ${check.error}`);
      if (!r.art.trim()) return setError("Paste SVG markup: a whole <svg> or shapes like <circle r='40'/>.");
      if (r.width !== undefined && r.height !== undefined) {
        placeImportedPasted(kind, base, r.art, r.width, r.height);
      } else {
        const [x, y] = spot(c.doc);
        addAndSelect(kind, kind === "prop" ? { id: base, x, y, art: r.art } : { id: base, art: r.art });
      }
      if (check.removed) toast({ kind: "warning", title: "Unsafe parts removed", message: "Scripts, event handlers and links to outside files are not drawn by the engine." });
      setText("");
      setId("");
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Dialog
      open={!!open}
      title="Paste SVG"
      width={560}
      onClose={close}
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" onClick={add} disabled={!text.trim()} shortcut="Mod+Enter">
            Add {shownKind === "layer" ? "Layer" : "Prop"}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Add as" inline>
          <Segmented<ItemKind>
            value={kind}
            onChange={setKind}
            options={[
              { value: "layer", label: "Layer" },
              { value: "prop", label: "Prop" },
            ]}
            aria-label="Add as"
          />
        </Field>
        <Field label="Id" inline hint="Made from the drawing when left empty.">
          <TextField value={id} onChange={setId} placeholder={kind === "layer" ? "drawing" : "drawing"} spellCheck={false} />
        </Field>
        <Field label="SVG" error={error}>
          <textarea
            className="sets-code"
            rows={12}
            spellCheck={false}
            value={text}
            placeholder={'<svg viewBox="0 0 200 100">…</svg>   or   <circle r="40" fill="#E4473B"/>'}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) (e.preventDefault(), add());
            }}
          />
        </Field>
      </div>
    </Dialog>
  );
}

function placeImportedPasted(kind: ItemKind, id: string, art: string, width: number, height: number) {
  const c = currentSet();
  if (!c) return;
  addAndSelect(kind, placeImported(c.doc, kind, { art, width, height, asset: "", stem: id, embedded: 0 }, id));
}
