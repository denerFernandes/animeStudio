import "./ui/tokens.css";
import "./ui/ui.css";
import "@anime-studio/editor/style.css";
import "./app/app.css";
import { boot } from "./app/App";

void boot(document.getElementById("root")!).catch((e: unknown) => {
  // Nothing can be shown through the app: write the reason into the page.
  const pre = document.createElement("pre");
  pre.className = "boot-error";
  pre.textContent = `animeStudio could not start:\n${e instanceof Error ? (e.stack ?? e.message) : String(e)}`;
  document.body.replaceChildren(pre);
});
