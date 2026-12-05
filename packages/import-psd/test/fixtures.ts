/**
 * Tiny layered drawings generated in code: a canvas painter and minimal PSD / ORA writers, so the
 * tests need no binary files (one real PSD written by another library is kept in `fixtures/` as a
 * cross-check).
 */
import { zipSync } from "fflate";
import { encodePng } from "../src/png";

export interface TestLayer {
  name: string;
  hidden?: boolean;
  opacity?: number;
  blend?: string;
  children?: TestLayer[];
  /** Pixels in the layer's own rectangle. */
  image?: { left: number; top: number; width: number; height: number; data: Uint8Array };
}

export type Color = [number, number, number, number?];

/** A layer painted on a full-size transparent canvas and cropped to what was painted. */
export function paint(name: string, width: number, height: number, draw: (set: (x: number, y: number, c: Color) => void) => void, extra: Partial<TestLayer> = {}): TestLayer {
  const data = new Uint8Array(width * height * 4);
  draw((x, y, c) => {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = (y * width + x) * 4;
    data[i] = c[0];
    data[i + 1] = c[1];
    data[i + 2] = c[2];
    data[i + 3] = c[3] ?? 255;
  });
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3]) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
  if (x1 < 0) return { name, ...extra };
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) out.set(data.subarray(((y0 + y) * width + x0) * 4, ((y0 + y) * width + x1 + 1) * 4), y * w * 4);
  return { name, image: { left: x0, top: y0, width: w, height: h, data: out }, ...extra };
}

export const rect = (x0: number, y0: number, x1: number, y1: number, c: Color) => (set: (x: number, y: number, c: Color) => void) => {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) set(x, y, c);
};

export const disc = (cx: number, cy: number, r: number, c: Color) => (set: (x: number, y: number, c: Color) => void) => {
  for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) set(x, y, c);
};

/** A 3 px wide stroke from a to b. */
export const line = (ax: number, ay: number, bx: number, by: number, c: Color) => (set: (x: number, y: number, c: Color) => void) => {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay)) * 2;
  for (let i = 0; i <= n; i++) {
    const x = ax + ((bx - ax) * i) / n;
    const y = ay + ((by - ay) * i) / n;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) set(x - 0.5 + dx, y - 0.5 + dy, c);
  }
};

export const BLACK: Color = [0, 0, 0];
export const SKIN: Color = [255, 204, 153];
export const SHIRT: Color = [60, 120, 220];

/** The test character, 200 × 300, layers top first. */
export function character(): { width: number; height: number; layers: TestLayer[] } {
  const W = 200, H = 300;
  const p = (name: string, d: Parameters<typeof paint>[3], extra?: Partial<TestLayer>) => paint(name, W, H, d, extra);
  return {
    width: W,
    height: H,
    layers: [
      p("origin", disc(100, 290, 3, BLACK), { hidden: true }),
      p("bone:head@body", line(100, 150, 100, 100, BLACK), { hidden: true }),
      p("bone:body", line(100, 250, 100, 150, BLACK), { hidden: true }),
      p("bone:arm@body", line(150, 200, 100, 170, BLACK), { hidden: true }),
      p("anchor:hand@arm", disc(150, 200, 3, BLACK), { hidden: true }),
      p("switch:mouth/open@head", disc(100, 122, 6, BLACK)),
      p("switch:mouth/closed@head", rect(90, 120, 110, 123, BLACK), { hidden: true }),
      {
        name: "part:face@head",
        children: [p("eyes", rect(85, 100, 115, 106, BLACK)), p("skin", disc(100, 110, 40, SKIN))],
      },
      p("part:torso@body", rect(70, 150, 130, 250, SHIRT), { opacity: 0.5 }),
      p("sketch", rect(0, 0, 50, 50, [255, 0, 0]), { hidden: true }),
      p("", rect(0, 290, 200, 300, [100, 180, 70])),
    ],
  };
}

// ---------------------------------------------------------------------------
// PSD writer (8-bit RGB, raw or RLE channels, groups with section dividers, Unicode names)
// ---------------------------------------------------------------------------

class Writer {
  bytes: number[] = [];
  u8(v: number) {
    this.bytes.push(v & 0xff);
  }
  u16(v: number) {
    this.u8(v >> 8);
    this.u8(v);
  }
  u32(v: number) {
    this.u16(v >>> 16);
    this.u16(v & 0xffff);
  }
  i32(v: number) {
    this.u32(v >>> 0);
  }
  ascii(s: string) {
    for (const ch of s) this.u8(ch.charCodeAt(0));
  }
  raw(b: ArrayLike<number>) {
    for (let i = 0; i < b.length; i++) this.bytes.push(b[i]);
  }
  /** Writes a u32 length, the body, and patches the length. */
  section(fn: () => void) {
    const at = this.bytes.length;
    this.u32(0);
    fn();
    const len = this.bytes.length - at - 4;
    this.bytes.splice(at, 4, (len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff);
  }
}

function packBits(row: Uint8Array): number[] {
  const out: number[] = [];
  let i = 0;
  while (i < row.length) {
    let run = 1;
    while (i + run < row.length && run < 128 && row[i + run] === row[i]) run++;
    if (run >= 2) {
      out.push((1 - run) & 0xff, row[i]);
      i += run;
      continue;
    }
    const start = i;
    while (i < row.length && i - start < 128 && !(i + 1 < row.length && row[i + 1] === row[i])) i++;
    if (i === start) i++;
    out.push(i - start - 1, ...row.subarray(start, i));
  }
  return out;
}

interface FlatRecord {
  layer: TestLayer;
  section: number;
  name: string;
}

export function writePsd(doc: { width: number; height: number; layers: TestLayer[] }, compression: 0 | 1 = 1): Uint8Array {
  // Bottom-first flat list with group dividers.
  const flat: FlatRecord[] = [];
  const flatten = (layers: TestLayer[]) => {
    for (const l of [...layers].reverse()) {
      if (l.children) {
        flat.push({ layer: { name: "</Layer group>" }, section: 3, name: "</Layer group>" });
        flatten(l.children);
        flat.push({ layer: l, section: 1, name: l.name });
      } else flat.push({ layer: l, section: 0, name: l.name });
    }
  };
  flatten(doc.layers);

  const channelData = (rec: FlatRecord): { id: number; data: number[] }[] => {
    const img = rec.layer.image;
    const ids = [-1, 0, 1, 2];
    return ids.map((id) => {
      const w = new Writer();
      w.u16(compression);
      if (!img) return { id, data: w.bytes };
      const plane = new Uint8Array(img.width * img.height);
      const off = id === -1 ? 3 : id;
      for (let i = 0; i < plane.length; i++) plane[i] = img.data[i * 4 + off];
      if (compression === 0) w.raw(plane);
      else {
        const rows = Array.from({ length: img.height }, (_, y) => packBits(plane.subarray(y * img.width, (y + 1) * img.width)));
        for (const r of rows) w.u16(r.length);
        for (const r of rows) w.raw(r);
      }
      return { id, data: w.bytes };
    });
  };

  const w = new Writer();
  w.ascii("8BPS");
  w.u16(1);
  w.raw([0, 0, 0, 0, 0, 0]);
  w.u16(3);
  w.u32(doc.height);
  w.u32(doc.width);
  w.u16(8);
  w.u16(3);
  w.u32(0);
  w.u32(0);
  w.section(() => {
    w.section(() => {
      w.u16(flat.length);
      const channels = flat.map(channelData);
      flat.forEach((rec, i) => {
        const img = rec.layer.image;
        w.i32(img?.top ?? 0);
        w.i32(img?.left ?? 0);
        w.i32(img ? img.top + img.height : 0);
        w.i32(img ? img.left + img.width : 0);
        w.u16(channels[i].length);
        for (const c of channels[i]) {
          w.u16(c.id & 0xffff);
          w.u32(c.data.length);
        }
        w.ascii("8BIM");
        w.ascii(rec.section ? "pass" : (rec.layer.blend ?? "norm"));
        w.u8(Math.round((rec.layer.opacity ?? 1) * 255));
        w.u8(0);
        w.u8(rec.layer.hidden ? 2 : 0);
        w.u8(0);
        w.section(() => {
          w.u32(0); // mask
          w.u32(0); // blending ranges
          // Pascal name (ASCII only here), padded to 4.
          const ascii = rec.name.replace(/[^\x20-\x7e]/g, "?");
          w.u8(ascii.length);
          w.ascii(ascii);
          for (let k = (ascii.length + 1) % 4; k % 4; k++) w.u8(0);
          // Unicode name.
          w.ascii("8BIM");
          w.ascii("luni");
          w.section(() => {
            w.u32(rec.name.length);
            for (const ch of rec.name) w.u16(ch.charCodeAt(0));
            if ((rec.name.length * 2 + 4) % 4) w.u16(0);
          });
          if (rec.section) {
            w.ascii("8BIM");
            w.ascii("lsct");
            w.section(() => w.u32(rec.section));
          }
        });
      });
      for (const cs of channels) for (const c of cs) w.raw(c.data);
      if (w.bytes.length % 2) w.u8(0);
    });
    w.u32(0); // global mask info
  });
  // Merged image: blank, raw.
  w.u16(0);
  w.raw(new Uint8Array(doc.width * doc.height * 3));
  return new Uint8Array(w.bytes);
}

// ---------------------------------------------------------------------------
// ORA writer
// ---------------------------------------------------------------------------

export function writeOra(doc: { width: number; height: number; layers: TestLayer[] }, opts: { kra?: boolean } = {}): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  let n = 0;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const xml = (layers: TestLayer[]): string =>
    layers
      .map((l) => {
        const common = `name="${esc(l.name)}" visibility="${l.hidden ? "hidden" : "visible"}" opacity="${l.opacity ?? 1}"${l.blend ? ` composite-op="${l.blend}"` : ""}`;
        if (l.children) return `<stack ${common}>${xml(l.children)}</stack>`;
        const src = `data/layer${n++}.png`;
        const img = l.image ?? { left: 0, top: 0, width: 1, height: 1, data: new Uint8Array(4) };
        files[src] = encodePng(img);
        return `<layer ${common} src="${src}" x="${img.left}" y="${img.top}"/>`;
      })
      .join("\n");
  const stack = `<?xml version="1.0" encoding="UTF-8"?>\n<image version="0.0.3" w="${doc.width}" h="${doc.height}"><stack>${xml(doc.layers)}</stack></image>`;
  return zipSync({
    mimetype: [new TextEncoder().encode(opts.kra ? "application/x-krita" : "image/openraster"), { level: 0 }],
    "stack.xml": new TextEncoder().encode(stack),
    ...files,
  });
}
