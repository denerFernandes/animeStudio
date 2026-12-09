import { describe, expect, it } from "vitest";
import { fuzzyScore } from "../src/app/Palette";
import { evalExpression } from "../src/ui/fields";
import { isMac, matchShortcut } from "../src/ui/keys";

const key = (k: string, o: Partial<KeyboardEvent> = {}) => ({ key: k, code: "", metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...o });

describe("ui helpers", () => {
  it("evaluates number field expressions", () => {
    expect(evalExpression("12")).toBe(12);
    expect(evalExpression("10 + 5 * 2")).toBe(20);
    expect(evalExpression("(1+1)/4")).toBe(0.5);
    expect(evalExpression("-3")).toBe(-3);
    expect(evalExpression("alert(1)")).toBeNull();
    expect(evalExpression("")).toBeNull();
  });
  it("matches shortcuts", () => {
    // Mod is Cmd on macOS (where Node's navigator says so) and Ctrl elsewhere.
    const mod = isMac ? { metaKey: true } : { ctrlKey: true };
    expect(matchShortcut(key("s", mod), "Mod+S")).toBe(true);
    expect(matchShortcut(key("S", { ...mod, shiftKey: true }), "Mod+Shift+S")).toBe(true);
    expect(matchShortcut(key("s", { ...mod, shiftKey: true }), "Mod+S")).toBe(false);
    expect(matchShortcut(key("s"), "Mod+S")).toBe(false);
    expect(matchShortcut(key("!", { ...mod, code: "Digit1" }), "Mod+1")).toBe(true);
    expect(matchShortcut(key("F2"), "F2")).toBe(true);
  });
  it("ranks palette matches", () => {
    expect(fuzzyScore("sav", "Save All")).toBeGreaterThan(fuzzyScore("sav", "Show Saved Versions"));
    expect(fuzzyScore("xyz", "Save")).toBe(-1);
    expect(fuzzyScore("ep", "Export Project")).toBeGreaterThan(0);
  });
});
