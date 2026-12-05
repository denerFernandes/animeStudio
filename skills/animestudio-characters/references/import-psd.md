# Importing a raster drawing (`@anime-studio/import-psd`, `toon import`)

Read this when the character is painted, not vector: a Photoshop document (`.psd`, `.psb`, also
written by Krita, GIMP, Photopea, Affinity) or an OpenRaster file (`.ora`, Krita / GIMP / MyPaint).
The layer names follow the SVG importer's convention ([import-svg.md](import-svg.md)); the result
is a `*.toon.json` with a skeleton, rigid and switch parts whose art is the layers' pixels as
embedded `data:image/png` images, and anchors. Controls, behaviours and clips come afterwards
(see `custom-rig.md`).

```bash
toon import hero.psd --name hero -o hero.toon.json     # .psb, .ora and .svg too
# inside the animeStudio repo:
npx tsx packages/cli/src/bin.ts import hero.psd --name hero -o hero.toon.json
```

```ts
import { readFileSync, writeFileSync } from "node:fs";
import { importLayered } from "@anime-studio/import-psd";
const { doc, warnings } = importLayered(readFileSync("hero.psd"), { name: "hero" });
warnings.forEach((w) => console.warn(w));      // each one is something skipped or guessed
writeFileSync("hero.toon.json", JSON.stringify(doc, null, 2));
```

## Layer names

| Name | Layer | Becomes |
|---|---|---|
| `bone:<id>[@<parent>]` | a stroke painted from joint to tip, or a dot (zero length) | a bone; the end nearer the parent bone is the joint; `bone:root` places the root |
| `part:<id>@<bone>` | a pixel layer or a group of them | a rigid part with the pixels as images |
| `switch:<part>/<variant>@<bone>` | one layer (or group) per variant | a switch part; the topmost variant is the default |
| `skin:<id>@<bones>` | pixels | a rigid part on the first bone (pixels cannot be skinned; warned) |
| `anchor:<name>@<bone>` | a dot | a named point (its centre) |
| `origin` | a dot | the ground origin (default: the bottom centre of the canvas) |

Unnamed visible pixel layers become rigid parts on the root bone; unnamed groups are walked. Draw
order follows the layers panel (top layer in front).

## Painting the markers

- Paint bones as a single straight stroke with a hard round brush, a few pixels wide, on its own
  layer; the importer measures the stroke's long axis and takes the ends half a stroke-width in
  from the tips. Hide marker layers when you are done: hidden markers are still read.
- Draw each part on its own layer in its rest position (arms down and relaxed, the pose the
  skeleton is painted in). Leave overlap at the joints (a round shoulder under the sleeve) so
  rotations do not open gaps.
- Hidden ordinary layers are skipped (warned); hidden switch variants are kept (that is how the
  closed eyes usually are).

## Limits

- RGB or greyscale, 8 or 16 bits per channel; other colour modes and depths are rejected with a
  message. Layer masks, adjustment layers, layer effects and non-normal blend modes are not
  applied (blend modes warned).
- A Krita `.kra` is rejected with an error: save as `.ora` (File → Save As → OpenRaster) or `.psd`.
- Art stays raster: scale the character in a scene no larger than it was painted, or it blurs;
  palettes and recolouring do not apply to pixels.
