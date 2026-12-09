import { RotateCcw } from "lucide-react";
import { IconButton } from "../../ui/Button";
import { Checkbox, ColorField, Field, NumberField, Segmented, Select } from "../../ui/fields";
import { Panel } from "../../ui/Panel";
import type { Builder } from "../../project/schema";
import { type BuildOptions, GROUPS, type Look, type LookField, holderOf, isColor, setField, visibleFields } from "./looks";

/**
 * The look of a kit builder as a form generated from its field descriptions (`looks.ts`): enums as
 * selects or segmented controls (only valid values can be picked), colours as colour fields,
 * numbers as number fields with the kit's range, booleans as checkboxes, grouped in panels.
 */

const NONE = "";

/** One field's control, editing `value` (`undefined`: unset). */
function Control({ f, value, onChange, idPrefix }: { f: LookField; value: unknown; onChange(v: unknown): void; idPrefix: string }) {
  const label = f.label;
  switch (f.kind) {
    case "enum": {
      // An optional enum whose kit default is one of its options shows that option for "unset".
      const opts = [...(f.optional && !f.defaultValue ? [{ value: NONE, label: f.defaultLabel ?? "Default" }] : []), ...f.options];
      const current = typeof value === "string" ? value : (f.defaultValue ?? NONE);
      const pick = (v: string) => onChange(v === NONE || v === f.defaultValue ? undefined : v);
      if (f.segmented && opts.length <= 4) return <Segmented size="sm" aria-label={label} value={current} options={opts} onChange={pick} />;
      return <Select size="sm" id={`${idPrefix}${f.key}`} aria-label={label} value={current} options={opts} onChange={pick} />;
    }
    case "color": {
      if (!f.optional) return <ColorField aria-label={label} value={isColor(value) ? value : f.fallback} onChange={(v) => onChange(v)} />;
      const on = isColor(value);
      return (
        <div className="cast-optcolor">
          <Checkbox checked={on} onChange={(c) => onChange(c ? f.fallback : undefined)} label={<span className="visually-hidden">{`Set ${label}`}</span>} />
          {on ? <ColorField aria-label={label} value={value as string} onChange={(v) => onChange(v)} /> : <span className="cast-unset">{f.defaultLabel ?? "None"}</span>}
        </div>
      );
    }
    case "number": {
      const set = typeof value === "number";
      return (
        <div className="cast-optnum">
          <NumberField id={`${idPrefix}${f.key}`} aria-label={label} value={set ? (value as number) : f.default} min={f.min} max={f.max} step={f.step} unit={f.unit} onChange={(v) => onChange(v)} />
          <IconButton icon={RotateCcw} size="sm" label={`Reset ${label} to ${f.default}`} disabled={!set} onClick={() => onChange(undefined)} />
        </div>
      );
    }
    case "boolean":
      return <Checkbox checked={typeof value === "boolean" ? value : (f.default ?? false)} onChange={(c) => onChange(c === (f.default ?? false) ? undefined : c)} label={<span className="visually-hidden">{label}</span>} />;
    case "flagOrColor": {
      const state = value === undefined || value === false ? "off" : value === true ? "flag" : "color";
      return (
        <div className="cast-optcolor">
          <Segmented
            size="sm"
            aria-label={label}
            value={state}
            options={[
              { value: "off", label: "None" },
              { value: "flag", label: f.flagLabel },
              { value: "color", label: "Colour" },
            ]}
            onChange={(v) => onChange(v === "off" ? undefined : v === "flag" ? true : isColor(value) ? value : f.fallback)}
          />
          {state === "color" ? <ColorField aria-label={label} value={value as string} onChange={(v) => onChange(v)} /> : null}
        </div>
      );
    }
    case "choice": {
      const current = f.choices.find((c) => JSON.stringify(c.value) === JSON.stringify(value))?.id ?? f.choices[0].id;
      const opts = f.choices.map((c) => ({ value: c.id, label: c.label }));
      const pick = (id: string) => onChange(f.choices.find((c) => c.id === id)?.value);
      return opts.length <= 4 ? <Segmented size="sm" aria-label={label} value={current} options={opts} onChange={pick} /> : <Select size="sm" aria-label={label} value={current} options={opts} onChange={pick} />;
    }
    case "multi": {
      const list = Array.isArray(value) ? (value as string[]) : null;
      return (
        <div className="cast-multi">
          <Checkbox checked={list === null} onChange={(c) => onChange(c ? undefined : [])} label={f.defaultLabel} />
          {list !== null ? (
            <div className="cast-chips" role="group" aria-label={label}>
              {f.options.map((o) => {
                const on = list.includes(o.value);
                return (
                  <button key={o.value} type="button" className={`cast-chip ${on ? "is-on" : ""}`} aria-pressed={on} onClick={() => onChange(on ? list.filter((x) => x !== o.value) : [...list, o.value])}>
                    {o.label}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      );
    }
    case "object": {
      const obj = value === true ? {} : value && typeof value === "object" ? (value as Look) : null;
      return (
        <div className="cast-object">
          <Checkbox checked={obj !== null} onChange={(c) => onChange(c ? { ...f.initial } : undefined)} label={<span className="visually-hidden">{label}</span>} />
          {obj ? (
            <div className="cast-object-fields">
              {f.fields.map((sub) => (
                <Field key={sub.key} label={sub.label} inline hint={sub.hint} htmlFor={`${idPrefix}${f.key}-${sub.key}`}>
                  <Control
                    f={sub}
                    idPrefix={`${idPrefix}${f.key}-`}
                    value={obj[sub.key]}
                    onChange={(v) => {
                      const next = { ...obj };
                      if (v === undefined) delete next[sub.key];
                      else next[sub.key] = v;
                      onChange(next);
                    }}
                  />
                </Field>
              ))}
            </div>
          ) : null}
        </div>
      );
    }
  }
}

/** The whole look form: one collapsible panel per group with visible fields. */
export function LookForm({ builder, look, options, onChange }: { builder: Builder; look: Look; options: BuildOptions; onChange(next: { look: Look; options: BuildOptions }): void }) {
  const fields = visibleFields(builder, look, options);
  const idPrefix = `look-${builder}-`;
  return (
    <div className="cast-lookform">
      {GROUPS.map((g) => {
        const list = fields.filter((f) => f.group === g.id);
        if (!list.length) return null;
        return (
          <Panel key={g.id} title={g.label} collapsible storageKey={`cast.look.${g.id}`} defaultOpen={g.id !== "accessories"}>
            <div className="cast-fields">
              {list.map((f) => (
                <Field key={f.key} label={f.label} inline hint={f.hint} htmlFor={`${idPrefix}${f.key}`}>
                  <Control f={f} idPrefix={idPrefix} value={holderOf(f, look, options)[f.key]} onChange={(v) => onChange(setField(f, look, options, v))} />
                </Field>
              ))}
            </div>
          </Panel>
        );
      })}
    </div>
  );
}
