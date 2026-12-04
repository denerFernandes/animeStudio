## What this changes

<!-- What the change does for users of the library, and why. Link the issue: "Closes #…". -->

## How it was checked

<!-- Tests added or changed. For anything that moves on screen: before/after renders from several
views (front, three-quarter, side, back), both facings, consecutive frames. -->

## Checklist

- [ ] `pnpm typecheck` and `pnpm test` pass
- [ ] Public functions and types documented in `docs/API.md`; format fields, channels and actions in `docs/FORMAT.md`
- [ ] `pnpm schemas` run if the format changed
- [ ] Existing documents still render the same, or the changed default is called out above
- [ ] The behaviour lives in the engine (works for every character and view), not in a scene or example
- [ ] Renders attached for visual changes
