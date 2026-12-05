import { unzlibSync } from "fflate";
import type { Layer, LayeredImage } from "./layers";

/**
 * A minimal reader for Photoshop documents (`.psd`, and the large-document `.psb`): the canvas
 * size and the layer tree with each layer's name (Unicode when the file has it), visibility,
 * opacity, blend mode, groups, and its pixels as 8-bit RGBA.
 *
 * Supported: RGB and greyscale documents at 8 or 16 bits per channel; raw, RLE (PackBits), ZIP and
 * ZIP-with-prediction channel data — what Photoshop, Krita, GIMP, Photopea and Affinity write.
 * Layer masks, adjustment layers, effects and text/vector data are not applied: a layer comes in as
 * the pixels it stores. CMYK, Lab, indexed, bitmap and 32-bit documents are rejected with an error
 * saying so.
 */
export function readPsd(input: Uint8Array | ArrayBuffer): LayeredImage {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const r = new Reader(bytes);
  if (r.ascii(4) !== "8BPS") throw new Error("not a Photoshop file (no 8BPS signature)");
  const version = r.u16();
  if (version !== 1 && version !== 2) throw new Error(`unsupported PSD version ${version}`);
  const big = version === 2;
  r.skip(6);
  r.u16(); // channels of the merged image
  const height = r.u32();
  const width = r.u32();
  const depth = r.u16();
  const mode = r.u16();
  if (depth !== 8 && depth !== 16) throw new Error(`unsupported PSD bit depth ${depth} (8 or 16 bits per channel are read)`);
  if (mode !== 1 && mode !== 3) {
    const names: Record<number, string> = { 0: "bitmap", 2: "indexed", 4: "CMYK", 7: "multichannel", 8: "duotone", 9: "Lab" };
    throw new Error(`unsupported PSD colour mode ${names[mode] ?? mode} (save the document as RGB or greyscale)`);
  }
  r.skip(r.u32()); // colour mode data
  r.skip(r.u32()); // image resources

  const layerAndMaskLength = big ? r.u64() : r.u32();
  const flat: RawLayer[] = [];
  if (layerAndMaskLength > 0) {
    const layerInfoLength = big ? r.u64() : r.u32();
    const layerInfoEnd = r.pos + layerInfoLength;
    if (layerInfoLength > 0) {
      const count = Math.abs(r.i16());
      for (let i = 0; i < count; i++) flat.push(readLayerRecord(r, big));
      for (const layer of flat) readLayerPixels(r, layer, depth, mode, big);
    }
    r.pos = layerInfoEnd;
  }
  return { width, height, layers: buildTree(flat) };
}

interface RawLayer {
  top: number;
  left: number;
  bottom: number;
  right: number;
  channels: { id: number; length: number }[];
  blend: string;
  opacity: number;
  hidden: boolean;
  name: string;
  /** Section divider: 0 a plain layer, 1 / 2 an open / closed group, 3 the end of a group. */
  section: number;
  /** The user mask's rectangle, whose channel (-2) has its own size. */
  mask?: { top: number; left: number; bottom: number; right: number };
  rgba?: Uint8Array;
}

function readLayerRecord(r: Reader, big: boolean): RawLayer {
  const top = r.i32();
  const left = r.i32();
  const bottom = r.i32();
  const right = r.i32();
  const channelCount = r.u16();
  const channels: RawLayer["channels"] = [];
  for (let c = 0; c < channelCount; c++) channels.push({ id: r.i16(), length: big ? r.u64() : r.u32() });
  if (r.ascii(4) !== "8BIM") throw new Error("PSD layer record: bad blend mode signature");
  const blend = r.ascii(4).trim();
  const opacity = r.u8() / 255;
  r.u8(); // clipping
  const flags = r.u8();
  r.u8(); // filler
  const extraLength = r.u32();
  const extraEnd = r.pos + extraLength;
  // Layer mask data.
  const maskLength = r.u32();
  let mask: RawLayer["mask"];
  if (maskLength >= 16) {
    const mt = r.i32();
    const ml = r.i32();
    const mb = r.i32();
    const mr = r.i32();
    mask = { top: mt, left: ml, bottom: mb, right: mr };
    r.skip(maskLength - 16);
  } else r.skip(maskLength);
  r.skip(r.u32()); // blending ranges
  const nameLength = r.u8();
  let name = r.latin1(nameLength);
  r.skip((4 - ((nameLength + 1) % 4)) % 4);
  let section = 0;
  // Additional layer information blocks.
  while (r.pos + 12 <= extraEnd) {
    const sig = r.ascii(4);
    if (sig !== "8BIM" && sig !== "8B64") break;
    const key = r.ascii(4);
    const wide = big && ["LMsk", "Lr16", "Lr32", "Layr", "Mt16", "Mt32", "Mtrn", "Alph", "FMsk", "lnk2", "FEid", "FXid", "PxSD"].includes(key);
    const length = wide ? r.u64() : r.u32();
    const start = r.pos;
    if (key === "luni" && length >= 4) {
      const n = r.u32();
      let s = "";
      for (let i = 0; i < n && r.pos + 2 <= start + length; i++) s += String.fromCharCode(r.u16());
      name = s.replace(/\0+$/, "");
    } else if ((key === "lsct" || key === "lsdk") && length >= 4) section = r.u32();
    r.pos = start + length;
    // Blocks are padded to an even length (some writers pad to four): skip padding up to the next signature.
    while (r.pos < extraEnd && r.pos < start + length + 4 && !["8BIM", "8B64"].includes(r.peekAscii(4))) r.pos++;
  }
  r.pos = extraEnd;
  return { top, left, bottom, right, channels, blend, opacity, hidden: (flags & 2) !== 0, name, section, mask };
}

function readLayerPixels(r: Reader, layer: RawLayer, depth: number, mode: number, big: boolean) {
  const width = layer.right - layer.left;
  const height = layer.bottom - layer.top;
  const has = width > 0 && height > 0;
  const rgba = has ? new Uint8Array(width * height * 4) : undefined;
  if (rgba) for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
  for (const ch of layer.channels) {
    const start = r.pos;
    const end = start + ch.length;
    // A user mask (-2, -3) has its own rectangle; its pixels are not applied.
    if (!rgba || ch.id < -1 || ch.length < 2) {
      r.pos = end;
      continue;
    }
    const target = ch.id === -1 ? 3 : mode === 1 ? -1 : ch.id;
    if (target > 3) {
      r.pos = end;
      continue;
    }
    const plane = readChannel(r, width, height, depth, big, end);
    if (target === -1) {
      // Greyscale: the one colour channel fills R, G and B.
      for (let i = 0; i < width * height; i++) rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = plane[i];
    } else for (let i = 0; i < width * height; i++) rgba[i * 4 + target] = plane[i];
    r.pos = end;
  }
  layer.rgba = rgba;
}

/** One channel's samples as 8-bit values (16-bit samples reduced to their high byte). */
function readChannel(r: Reader, width: number, height: number, depth: number, big: boolean, end: number): Uint8Array {
  const compression = r.u16();
  const bytesPerSample = depth / 8;
  const rowBytes = width * bytesPerSample;
  let raw: Uint8Array;
  if (compression === 0) raw = r.bytes(rowBytes * height);
  else if (compression === 1) {
    const counts: number[] = [];
    for (let y = 0; y < height; y++) counts.push(big ? r.u32() : r.u16());
    raw = new Uint8Array(rowBytes * height);
    for (let y = 0; y < height; y++) {
      const rowEnd = r.pos + counts[y];
      unpackBits(r.bytes(counts[y]), raw, y * rowBytes, rowBytes);
      r.pos = rowEnd;
    }
  } else if (compression === 2 || compression === 3) {
    raw = unzlibSync(r.bytes(end - r.pos));
    if (compression === 3) {
      for (let y = 0; y < height; y++) {
        const o = y * rowBytes;
        if (depth === 8) for (let x = 1; x < width; x++) raw[o + x] = (raw[o + x] + raw[o + x - 1]) & 0xff;
        else {
          for (let x = 1; x < width; x++) {
            const prev = (raw[o + 2 * (x - 1)] << 8) | raw[o + 2 * (x - 1) + 1];
            const v = (((raw[o + 2 * x] << 8) | raw[o + 2 * x + 1]) + prev) & 0xffff;
            raw[o + 2 * x] = v >> 8;
            raw[o + 2 * x + 1] = v & 0xff;
          }
        }
      }
    }
  } else throw new Error(`unsupported PSD channel compression ${compression}`);
  if (depth === 8) return raw;
  const out = new Uint8Array(width * height);
  for (let i = 0; i < out.length; i++) out[i] = raw[2 * i];
  return out;
}

/** PackBits: a header byte n, then n + 1 literal bytes (n ≥ 0) or one byte repeated 1 − n times (n < 0; −128 is a no-op). */
function unpackBits(src: Uint8Array, dst: Uint8Array, offset: number, length: number) {
  let i = 0;
  let o = offset;
  const end = offset + length;
  while (i < src.length && o < end) {
    const n = (src[i++] << 24) >> 24;
    if (n >= 0) {
      for (let k = 0; k <= n && o < end; k++) dst[o++] = src[i++];
    } else if (n !== -128) {
      const v = src[i++];
      for (let k = 0; k < 1 - n && o < end; k++) dst[o++] = v;
    }
  }
}

/** Turns the bottom-first flat list (groups closed by divider records) into a top-first tree. */
function buildTree(flat: RawLayer[]): Layer[] {
  const root: Layer[] = [];
  const stack: Layer[][] = [root];
  for (const raw of flat) {
    if (raw.section === 3) {
      // The end of a group comes first (bottom); its children follow.
      const children: Layer[] = [];
      stack.push(children);
      continue;
    }
    const layer: Layer = { name: raw.name, hidden: raw.hidden, opacity: raw.opacity, blend: raw.blend };
    if (raw.section === 1 || raw.section === 2) {
      const children = stack.length > 1 ? stack.pop()! : [];
      layer.children = children.reverse();
    } else if (raw.rgba) {
      layer.image = { left: raw.left, top: raw.top, width: raw.right - raw.left, height: raw.bottom - raw.top, data: raw.rgba };
    }
    stack[stack.length - 1].push(layer);
  }
  // Unclosed groups (a malformed file): keep their layers at the top level.
  while (stack.length > 1) root.push(...stack.pop()!);
  return root.reverse();
}

class Reader {
  pos = 0;
  private dv: DataView;
  constructor(private b: Uint8Array) {
    this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  private need(n: number) {
    if (this.pos + n > this.b.length) throw new Error("PSD file is truncated");
  }
  u8() {
    this.need(1);
    return this.b[this.pos++];
  }
  u16() {
    this.need(2);
    const v = this.dv.getUint16(this.pos);
    this.pos += 2;
    return v;
  }
  i16() {
    this.need(2);
    const v = this.dv.getInt16(this.pos);
    this.pos += 2;
    return v;
  }
  u32() {
    this.need(4);
    const v = this.dv.getUint32(this.pos);
    this.pos += 4;
    return v;
  }
  i32() {
    this.need(4);
    const v = this.dv.getInt32(this.pos);
    this.pos += 4;
    return v;
  }
  u64() {
    const hi = this.u32();
    const lo = this.u32();
    return hi * 2 ** 32 + lo;
  }
  skip(n: number) {
    this.need(n);
    this.pos += n;
  }
  bytes(n: number) {
    this.need(n);
    const v = this.b.subarray(this.pos, this.pos + n);
    this.pos += n;
    return v;
  }
  ascii(n: number) {
    return String.fromCharCode(...this.bytes(n));
  }
  latin1(n: number) {
    return String.fromCharCode(...this.bytes(n));
  }
  peekAscii(n: number) {
    if (this.pos + n > this.b.length) return "";
    return String.fromCharCode(...this.b.subarray(this.pos, this.pos + n));
  }
}
