# Importing an SVG drawing (`@anime-studio/import-svg`, `toon import-svg`)

Read this when the character already exists as a drawing (Inkscape, Illustrator, Figma export, or an
SVG you write). The importer turns a layered SVG into a valid `*.toon.json` with a skeleton, parts
and anchors. It does **not** create controls, behaviours, physics or clips: add those afterwards
(see `custom-rig.md`). Worked example: `examples/lumo.svg` + `examples/import-svg.ts`.

```ts
import { readFileSync, writeFileSync } from "node:fs";
import { importSvg } from "@anime-studio/import-svg";
const { doc, warnings } = importSvg(readFileSync("lumo.svg", "utf8"), { name: "lumo" });
warnings.forEach((w) => console.warn(w));          // read them: each one is something dropped or guessed
writeFileSync("lumo.toon.json", JSON.stringify(doc, null, 2));
```

```bash
toon import-svg lumo.svg --name lumo -o lumo.toon.json      # npx @anime-studio/cli import-svg …
# inside the animeStudio repo:
npx tsx packages/cli/src/bin.ts import-svg lumo.svg --name lumo -o lumo.toon.json
```


## Naming convention

The name of an element is its `inkscape:label`, else `data-name`, else `id` (Illustrator's `_x3A_`
escapes for `:` are decoded).

| Name | Element | Becomes |
|---|---|---|
| `bone:<id>[@<parent>]` | `<line>` / `<path>` (first → last point) or `<circle>` (zero length) | a bone in setup form; `bone:root` places the root itself |
| `part:<id>@<bone>` | any element or group | a `rigid` part on that bone |
| `switch:<part>/<variant>@<bone>` | any element or group | a variant of switch `<part>`; the first one is the default |
| `skin:<id>@<bone1>,<bone2>` | a `<path>` | a `skinned` part bent by those bones (weights by distance) |
| `anchor:<name>@<bone>` | a `<circle>` | a named anchor at its centre |
| `origin` | a `<circle>` | the ground point between the feet (default: the bottom centre of the viewBox) |

Unnamed visible elements outside parts become rigid parts on the root bone (`art0`, `art1`…).
Draw order follows document order.

## Drawing rules

- Draw the character **facing right**, standing on the origin; coordinates are re-expressed
  relative to it, so y ends up negative upwards like every toon character.
- Put bones on their own hidden lines (`stroke="none"`) from the joint to the tip; a parent may come
  before or after its children in the file.
- Skins take `fill` / `stroke` / `stroke-width` as a browser would (inherited from groups, `style`
  attribute winning). Stylesheet classes are **not** applied to skins: set paint on the path.
- `transform` attributes are applied; an unreadable transform function is warned about and skipped.
- Relative units (`%`, `em`) cannot be resolved; absolute units (`mm`, `pt`…) are converted.
- Colours are copied literally. To make the actor recolourable, replace them with `palette(name)`
  tokens afterwards and add a `palette`.

## After the import

1. `toon validate` and `toon describe` the raw file: check the bones and parts are what you meant.
2. Add `meta.description`, a `blink` (the eyes need a switch with `open` / `closed`), a `breathe`,
   pose controls (`emotion`), an `aim` (`look`) and a `viseme` control if there is a mouth.
3. Add clips (`idle` at least) and springs on dangling bones.
4. Validate again (`parseToon` throws with every issue), render a strip of poses, look at it.
