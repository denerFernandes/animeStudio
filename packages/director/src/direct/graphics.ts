/**
 * Photo albums and on-screen motion graphics of a block.
 */
import { type Album, type AlbumSide, luminance, photoMarkup, pictureMarkup, sideMarkup } from "../album";
import type { Graphic } from "../types";
import type { BlockScene } from "./scene";
import { r3, type Key } from "./shared";
import { closest } from "./vocabulary";

/**
 * A photo album lying open (its spine at `at`): page sides with photos (moments of other blocks),
 * pages turning at `flips` (the right page lifts and comes down on the left), closed at `close` (the
 * left side folds over onto the right, showing the cover). Props of the set: the camera moves over
 * it (`camera` `on` an album or a photo).
 */
export function album(this: BlockScene, a: Album) {
  const [w, h] = a.page;
  const [x, y] = a.at;
  const turn = a.turn ?? 0.7;
  const n = a.spreads.length;
  let pid = 0;
  const M = 16;
  const draw = (side: AlbumSide | undefined, left: boolean, key: string) => {
    const paper = side?.paper ?? a.paper ?? "#2f2a26";
    // Captions written on the page in an ink that shows on it (white pencil on a dark page).
    const ink = luminance(paper) < 0.45 ? "#f4eedc" : "#2b3a75";
    const list = side?.photos ?? [];
    const free = list.filter((ph) => !ph.place).length;
    let slot = 0;
    const boxes: { x: number; y: number; w: number; h: number; block: string }[] = [];
    const photos = list.map((ph) => {
      const id = `${key}-p${pid++}`;
      const frame = this.photoOf(ph.block, ph.at, id);
      if (frame === undefined) {
        this.issue("error", `album "${a.id}": photo of unknown block "${ph.block}"`);
        return "";
      }
      let { markup, size } = photoMarkup(frame, { ink, ...ph }, id);
      // A still picture: decoded once by the browser, not rebuilt every frame (its shadow reaches a
      // few px past the paper).
      markup = pictureMarkup(markup, [size[0] + 8, size[1] + 8]);
      // Its footprint turned (a tilted photo takes more room).
      const rad = ((ph.rotation ?? 0) * Math.PI) / 180, c = Math.abs(Math.cos(rad)), sn = Math.abs(Math.sin(rad));
      const foot = (k: number): [number, number] => [(size[0] * c + size[1] * sn) * k, (size[0] * sn + size[1] * c) * k];
      // Without a place, the photos share the page: one under the other, each centred in its band.
      const band: [number, number, number, number] = ph.place ? [M, M, w - 2 * M, h - 2 * M] : [M, M + ((h - 2 * M) * slot) / free, w - 2 * M, (h - 2 * M) / free];
      let k = Math.min(1, band[2] / foot(1)[0], band[3] / foot(1)[1]);
      if (k < 0.98) {
        if (ph.place) this.issue("warning", `album "${a.id}": photo of "${ph.block}" (${Math.round(foot(1)[0])}×${Math.round(foot(1)[1])} with its border, caption and tilt) is larger than the ${Math.round(w)}×${Math.round(h)} page: drawn at ${Math.round(k * 100)}%`);
        markup = `<g transform="scale(${r3(k)})">${markup}</g>`;
      } else k = 1;
      const [fw, fh] = foot(k);
      let px: number, py: number;
      if (ph.place) {
        // Kept on the page: moved in when it would run off it (`place` is its top-left on the page).
        px = Math.max(M, Math.min(w - M - fw, ph.place[0]));
        py = Math.max(M, Math.min(h - M - fh, ph.place[1]));
        if (Math.abs(px - ph.place[0]) > 2 || Math.abs(py - ph.place[1]) > 2)
          this.issue("warning", `album "${a.id}": photo of "${ph.block}" at ${ph.place.join(", ")} runs off the ${Math.round(w)}×${Math.round(h)} page (place is its top-left; it is ${Math.round(fw)}×${Math.round(fh)}): moved to ${Math.round(px)}, ${Math.round(py)}`);
      } else {
        px = band[0] + (band[2] - fw) / 2;
        py = band[1] + (band[3] - fh) / 2;
        slot++;
      }
      for (const o of boxes) {
        const ox = Math.min(px + fw, o.x + o.w) - Math.max(px, o.x), oy = Math.min(py + fh, o.y + o.h) - Math.max(py, o.y);
        if (ox > 8 && oy > 8) this.issue("warning", `album "${a.id}": photos of "${o.block}" and "${ph.block}" overlap on the same page (${Math.round(ox)}×${Math.round(oy)} px)`);
      }
      boxes.push({ x: px, y: py, w: fw, h: fh, block: ph.block });
      // (Drawn from the footprint's top-left: the turned paper centred in it.)
      const sw = size[0] * k, sh = size[1] * k;
      const gx = (left ? -w : 0) + px + (fw - sw) / 2, gy = py + (fh - sh) / 2;
      if (ph.id) this.photoSpots.set(ph.id, { x: x + gx + sw / 2, y: y - h / 2 + gy + sh / 2, w: fw, h: fh });
      return `<g transform="translate(${r3(gx)} ${r3(gy)}) rotate(${ph.rotation ?? 0} ${r3(sw / 2)} ${r3(sh / 2)})">${markup}</g>`;
    });
    return sideMarkup({ ...side, paper }, a.page, left, photos, key);
  };
  const binding = a.binding ?? "#5a3620";
  const put = (id: string, art: string, z: number, shown: boolean) => this.props.push({ id, art: `<g transform="translate(0 ${r3(-h / 2)})">${art}</g>`, x, y, z, opacity: shown ? 1 : 0, scale: [1, 1] });
  // The open covers under the pages, and its shadow on the table.
  put(`${a.id}-base`, `<rect x="${r3(-w - 14)}" y="-8" width="${r3(w * 2 + 34)}" height="${r3(h + 22)}" rx="10" fill="#000" opacity="0.28"/><rect x="${r3(-w - 12)}" y="-10" width="${r3(w * 2 + 24)}" height="${r3(h + 20)}" rx="8" fill="${binding}"/>`, -1, true);
  // Right sides stacked (the first on top), the left sides each shown once turned to.
  // (Only what can be seen is there: the open spread's sides and, under the right one, the next.)
  for (let k = n - 1; k >= 0; k--) put(`${a.id}-r${k}`, draw(a.spreads[k].right, false, `${a.id}-r${k}`), (n - k) * 0.01, k <= 1);
  for (let k = 0; k < n; k++) put(`${a.id}-l${k}`, draw(a.spreads[k].left, true, `${a.id}-l${k}`), k * 0.01, k === 0);
  const coverArt = this.kit.graphics?.[a.cover]?.({}) ?? a.cover;
  put(`${a.id}-cover`, `<rect x="0" y="-10" width="${r3(w + 12)}" height="${r3(h + 20)}" rx="8" fill="${binding}"/>${coverArt}`, 1, false);
  const ch: Record<string, [number, unknown, string?][]> = {};
  // (A page is there or not: its opacity switches, never fades.)
  const key = (id: string, c: string, t: number, v: unknown, ease?: string) => (ch[`props.${id}.${c}`] ??= []).push([this.t(t), v, ...(ease ? [ease] : c === "opacity" ? ["step"] : [])] as [number, unknown, string?]);
  // A turn: the right page narrows to the spine (seen edge on), then the next left side opens out
  // from it — lifted a little as it turns (taller).
  (a.flips ?? []).forEach((f, k) => {
    if (k + 1 >= n) return this.issue("error", `album "${a.id}": flip ${k + 1} but only ${n} spreads`);
    const t = this.safeAt(f, `album "${a.id}" flip ${k + 1}`), half = turn / 2;
    if (t === undefined) return;
    key(`${a.id}-r${k}`, "scale", t, [1, 1]);
    key(`${a.id}-r${k}`, "scale", t + half, [0.02, 1.04], "sineIn");
    key(`${a.id}-r${k}`, "opacity", t + half, 1);
    key(`${a.id}-r${k}`, "opacity", t + half + 0.001, 0);
    key(`${a.id}-l${k + 1}`, "opacity", t + half - 0.001, 0);
    key(`${a.id}-l${k + 1}`, "opacity", t + half, 1);
    key(`${a.id}-l${k + 1}`, "scale", t + half, [0.02, 1.04]);
    key(`${a.id}-l${k + 1}`, "scale", t + turn, [1, 1], "sineOut");
    // The left side now covered, and the right side after the next one, now under it.
    key(`${a.id}-l${k}`, "opacity", t + turn, 0);
    if (k + 2 < n) key(`${a.id}-r${k + 2}`, "opacity", t + half, 1);
    this.sfx("page", t);
  });
  const close = a.close ? this.safeAt(a.close, `album "${a.id}" close`) : undefined;
  if (close !== undefined) {
    // Closing: every left side folds over to the spine; the cover comes down over the right side.
    const t = close, half = turn / 2;
    for (let k = 0; k < n; k++) {
      key(`${a.id}-l${k}`, "scale", t, [1, 1]);
      key(`${a.id}-l${k}`, "scale", t + half, [0.02, 1.04], "sineIn");
      key(`${a.id}-l${k}`, "opacity", t + half + 0.001, 0);
      // Closed: the pages are inside, under the cover.
      key(`${a.id}-r${k}`, "opacity", t + turn, 0);
    }
    key(`${a.id}-base`, "scale", t + half, [1, 1]);
    key(`${a.id}-base`, "opacity", t + half, 1);
    key(`${a.id}-base`, "opacity", t + half + 0.001, 0);
    key(`${a.id}-cover`, "opacity", t + half - 0.001, 0);
    key(`${a.id}-cover`, "opacity", t + half, 1);
    key(`${a.id}-cover`, "scale", t + half, [0.02, 1.04]);
    key(`${a.id}-cover`, "scale", t + turn, [1, 1], "sineOut");
    this.sfx("close", t + turn);
  }
  // (Each animated channel starts from the prop's own value.)
  for (const [c, keys] of Object.entries(ch)) {
    const [, id, prop] = c.split(".");
    const def = this.props.find((q) => q.id === id) as Record<string, unknown> | undefined;
    keys.push([0, (def?.[prop] ?? (prop === "scale" ? [1, 1] : 1)) as unknown]);
    this.tracks[c] = (keys as Key[]).sort((p, q) => p[0] - q[0]);
  }
  this.photoSpots.set(a.id, { x, y, w: w * 2 + 24, h: h + 20 });
  this.photoSpots.set(`${a.id}-cover`, { x: x + w / 2, y, w: w + 12, h: h + 20 });
}

/**
 * A motion graphic: a screen-fixed prop (parallax 0, above the set) with its entrance, idle motion
 * and exit as keyframes — overshoots and bounces (back and bounce easings), like a motion designer's
 * presets — timed on lines and words.
 */
export function graphic(this: BlockScene, g: Graphic) {
  const make = this.kit.graphics?.[g.art];
  if (!make && !g.art.trim().startsWith("<")) return this.issue("error", `unknown graphic "${g.art}"${closest(g.art, Object.keys(this.kit.graphics ?? {}))} (kit.graphics, or SVG markup)`);
  const W = this.kit.width ?? 1920, H = this.kit.height ?? 1080;
  const from = g.from ? this.safeAt(g.from, `graphic "${g.id}" from`) : this.t0, until = g.until ? this.safeAt(g.until, `graphic "${g.id}" until`) : this.t1;
  if (from === undefined || until === undefined) return;
  const t0 = from, t1 = until;
  const s = g.scale ?? 1, rot = g.rotation ?? 0;
  const [x, y] = g.at;
  const art = make ? make({ color: g.color }) : g.art;
  // Heavy vector art (long extruded text, many filters) may be captured half painted by a browser
  // rendering in parallel: rasterize it, or give the render more time to paint.
  const filters = (art.match(/<fe(Morphology|GaussianBlur|DisplacementMap|Turbulence)\b/g) ?? []).length;
  // (Embedded pictures — data URIs — are cheap to paint: only the vector markup counts.)
  const vector = art.replace(/(href|xlink:href)=(["'])data:[^"']*\2/g, "$1=$2$2").length;
  if (vector > 80000 || filters > 3) this.issue("warning", `graphic "${g.id}" is heavy (${Math.round(vector / 1000)} kB of vector SVG, ${filters} costly filters): a browser rendering in parallel may capture it half painted — rasterize it (an <image>) or raise the composition's paintSettle`);
  this.props.push({ id: g.id, art, x, y, z: 1000 + (g.z ?? 0), parallax: 0, opacity: 0, scale: s, rotation: rot });
  const ch: Record<string, [number, number, string?][]> = { x: [], y: [], scale: [], rotation: [], opacity: [] };
  const key = (c: string, at: number, v: number, ease?: string) => ch[c].push([this.t(at), r3(v), ...(ease ? [ease] : [])] as [number, number, string?]);
  const off: Record<string, [number, number]> = { slideLeft: [-W * 0.6, 0], slideRight: [W * 0.6, 0], slideUp: [0, -H * 0.6], slideDown: [0, H * 0.6] };
  // Entrance.
  key("opacity", t0 - 0.001, 0);
  let tIn = t0;
  switch (g.enter ?? "pop") {
    case "pop":
      key("scale", t0, 0); key("scale", t0 + 0.18, s * 1.18, "backOut"); key("scale", t0 + 0.3, s, "sineInOut"); key("opacity", t0, 1); tIn = t0 + 0.3;
      break;
    case "drop":
      key("y", t0, -H * 0.4); key("y", t0 + 0.7, y, "bounceOut"); key("opacity", t0, 1); tIn = t0 + 0.7;
      break;
    case "stamp":
      key("scale", t0, s * 2.4); key("scale", t0 + 0.14, s, "easeIn"); key("rotation", t0, rot - 10); key("rotation", t0 + 0.14, rot, "easeIn"); key("opacity", t0, 0); key("opacity", t0 + 0.06, 1); tIn = t0 + 0.14;
      break;
    case "spin":
    case "flyIn":
      // From deep behind the screen, turning.
      key("scale", t0, s * 0.05); key("scale", t0 + 0.7, s, "backOut"); key("rotation", t0, rot + 540); key("rotation", t0 + 0.7, rot, "easeOut"); key("opacity", t0, 1); tIn = t0 + 0.7;
      break;
    case "fade":
      key("opacity", t0, 0); key("opacity", t0 + 0.35, 1); tIn = t0 + 0.35;
      break;
    default: {
      const o = off[g.enter!];
      key("x", t0, x + o[0]); key("y", t0, y + o[1]); key("x", t0 + 0.5, x, "backOut"); key("y", t0 + 0.5, y, "backOut"); key("opacity", t0, 1); tIn = t0 + 0.5;
    }
  }
  // While it is there.
  const tOut = g.exit ? t1 - 0.3 : t1;
  const steps = Math.max(1, Math.ceil((tOut - tIn) / 0.2));
  if (g.idle || g.scroll) for (let i = 0; i <= steps; i++) {
    const tt = tIn + ((tOut - tIn) * i) / steps, ph = tt - tIn;
    if (g.idle === "wobble") key("rotation", tt, rot + Math.sin(ph * 7) * 5, "sineInOut");
    if (g.idle === "float") key("y", tt, y + Math.sin(ph * 3.2) * 8, "sineInOut");
    if (g.idle === "pulse") key("scale", tt, s * (1 + Math.max(0, Math.sin(ph * 7.8)) * 0.06), "sineInOut");
    if (g.idle === "twinkle") {
      const v = Math.max(0, Math.sin(ph * 5.3 + x * 0.01));
      key("scale", tt, s * (0.85 + v * 0.3), "sineInOut");
      key("opacity", tt, 0.55 + v * 0.45, "sineInOut");
    }
    if (g.scroll) {
      key("x", tt, x + g.scroll[0] * ph, "linear");
      key("y", tt, y + g.scroll[1] * ph, "linear");
    }
  }
  // Exit.
  if (g.exit === "pop") { key("scale", tOut, s); key("scale", tOut + 0.1, s * 1.15, "sineOut"); key("scale", t1, 0, "backIn"); }
  else if (g.exit === "fade") { key("opacity", tOut, 1); key("opacity", t1, 0); }
  else if (g.exit === "drop") { key("y", tOut, y); key("y", t1, H * 1.4, "easeIn"); }
  else if (g.exit) { const o = off[g.exit]; key("x", tOut, x); key("y", tOut, y); key("x", t1, x + o[0], "backIn"); key("y", t1, y + o[1], "backIn"); }
  // Fully there until it goes (a fade-out has its own keys); gone after `until` — with an exit
  // once it is done, without one a cut.
  if (g.exit && g.exit !== "fade") key("opacity", t1, 1);
  if (g.idle !== "twinkle" && g.exit !== "fade") key("opacity", tOut, 1);
  if (g.exit || g.until) key("opacity", t1 + 0.001, 0);
  for (const [c, keys] of Object.entries(ch)) if (keys.length) this.tracks[`props.${g.id}.${c}`] = keys.sort((a, b) => a[0] - b[0]);
}
