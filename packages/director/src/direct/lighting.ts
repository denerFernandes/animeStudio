/**
 * Light moods, time of day and the scene's lighting.
 */
import type { BlockScene } from "./scene";
import { r3 } from "./shared";
import { MOODS } from "./vocabulary";

/**
 * Changes the light mood: colour grade and ambient darkness, layers and fixtures that belong to
 * some moods cross-fade, lights with `moods` switch on or off, time-of-day fixtures follow.
 */
export function applyMood(this: BlockScene, name: string, at: number, dur: number) {
  const mood = MOODS[name];
  if (!mood) return;
  const from = this.mood;
  this.mood = name;
  const t = this.t(at);
  const shows = (moods: string[] | undefined, m: string) => !moods || moods.includes(m);
  const fade = (key: string, a: boolean, b: boolean) => {
    if (a === b && this.tracks[key]) return;
    const keys = (this.tracks[key] ??= []) as [number, unknown][];
    if (dur > 0) keys.push([t, a ? 1 : 0], [r3(t + dur), b ? 1 : 0]);
    else keys.push([t, b ? 1 : 0]);
  };
  const layers = typeof this.setDef.layers === "function" ? this.setDef.layers() : this.setDef.layers;
  for (const l of layers) if (l.moods) fade(`layers.${l.id}.opacity`, shows(l.moods, from), shows(l.moods, name));
  for (const f of this.setDef.fixtures ?? []) if (f.moods) fade(`actors.${f.id}.opacity`, shows(f.moods, from), shows(f.moods, name));
  const lighting = this.setDef.lighting as { lights?: { id: string; intensity?: number; moods?: string[] }[] } | undefined;
  for (const l of lighting?.lights ?? []) {
    if (!l.moods) continue;
    const [a, b] = [shows(l.moods, from), shows(l.moods, name)];
    if (a === b && this.tracks[`lights.${l.id}.intensity`]) continue;
    const on = l.intensity ?? 1;
    const keys = (this.tracks[`lights.${l.id}.intensity`] ??= []) as [number, unknown][];
    if (dur > 0) keys.push([t, a ? on : 0], [r3(t + dur), b ? on : 0]);
    else keys.push([t, b ? on : 0]);
  }
  this.timeOfDay(name, at, dur, from === "");
  if (!this.setDef.lighting || (from === "" && name === "day")) return;
  this.push({ at: t, action: "light", channel: "lighting.grade.color", value: mood.grade, duration: dur });
  this.push({ at: t, action: "light", channel: "lighting.grade.opacity", value: mood.opacity, duration: dur });
  this.push({ at: t, action: "light", channel: "lighting.ambient.color", value: mood.ambient?.color ?? "#1c1f4a", duration: dur });
  this.push({ at: t, action: "light", channel: "lighting.ambient.opacity", value: mood.ambient?.opacity ?? 0, duration: dur });
}

/**
 * Set fixtures that show the time of day (a clock, a sun/moon dial…: rig `meta.timeOfDay`) follow
 * a light mood: their channel (the fixture's `channel`, default `parts.light.variant`) takes the
 * value `meta.timeOfDay.values[mood]`, else the mood's name when the switch has that variant
 * ("day" also finds "noon"), halfway through the light change.
 */
export function timeOfDay(this: BlockScene, mood: string, at: number, dur: number, start = false) {
  for (const f of this.setDef.fixtures ?? []) {
    // At the start, a fixture given a `value` keeps it.
    if (start && f.value) continue;
    const doc = this.kit.characters[f.character] as unknown as { meta?: { timeOfDay?: boolean | { values?: Record<string, string> } }; parts?: { id: string; variants?: Record<string, unknown> }[] } | undefined;
    const tod = doc?.meta?.timeOfDay;
    if (!tod) continue;
    const channel = f.channel ?? "parts.light.variant";
    const variants = Object.keys(doc?.parts?.find((p) => p.id === channel.split(".")[1])?.variants ?? {});
    const value = (typeof tod === "object" ? tod.values?.[mood] : undefined) ?? (variants.includes(mood) ? mood : mood === "day" && variants.includes("noon") ? "noon" : undefined);
    if (value) this.set(f.id, channel, value, at + dur / 2);
    else this.issue("warning", `fixture "${f.id}" shows the time of day but has nothing for "${mood}" (meta.timeOfDay.values or a "${mood}" variant)`);
  }
}

/** The set's lighting for the scene: `moods` stripped from lights, an ambient layer for the moods to darken. */
export function sceneLighting(this: BlockScene) {
  const l = this.setDef.lighting as { lights?: Record<string, unknown>[]; ambient?: unknown };
  return {
    ...l,
    ...(l.lights ? { lights: l.lights.map(({ moods: _, ...rest }) => rest) } : {}),
    ambient: l.ambient ?? { color: "#1c1f4a", opacity: 0 },
  };
}
