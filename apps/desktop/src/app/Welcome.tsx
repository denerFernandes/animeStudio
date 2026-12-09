import { ArrowRight, FilePlus2, FolderOpen, PackageOpen, Sparkles, X } from "lucide-react";
import { host } from "../host";
import { forgetRecent } from "../project/io";
import { Kbd } from "../ui/Kbd";
import { openProjectAt, openSample } from "./actions";
import { runCommand } from "./commands";
import { useApp } from "./settings";
import { AppMark } from "./Shell";

function ago(ms: number): string {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? "yesterday" : d < 30 ? `${d} days ago` : new Date(ms).toLocaleDateString();
}

function Action({ icon: Icon, title, detail, shortcut, onClick, primary }: { icon: typeof FilePlus2; title: string; detail: string; shortcut?: string; onClick(): void; primary?: boolean }) {
  return (
    <button type="button" className={`welcome-action ${primary ? "is-primary" : ""}`} onClick={onClick}>
      <span className="welcome-action-icon">
        <Icon size={17} strokeWidth={1.75} aria-hidden />
      </span>
      <span className="welcome-action-text">
        <span className="welcome-action-title">{title}</span>
        <span className="welcome-action-detail">{detail}</span>
      </span>
      {shortcut ? <Kbd shortcut={shortcut} /> : null}
    </button>
  );
}

/** The welcome screen (no project open): new, open, import, the sample, recent projects. */
export function Welcome() {
  const recent = useApp((s) => s.recent);
  const memory = host().kind === "memory";
  return (
    <div className="welcome">
      <div className="welcome-inner">
        <header className="welcome-header">
          <AppMark size={44} />
          <div>
            <h1>animeStudio</h1>
            <p>Characters, sets, scenes and episodes for the animeStudio engine.</p>
          </div>
        </header>

        <div className="welcome-columns">
          <section className="welcome-start" aria-labelledby="welcome-start">
            <h2 id="welcome-start">Start</h2>
            <Action icon={FilePlus2} title="New project" detail="An empty production: pick a name, size and frame rate" shortcut="Mod+Shift+N" primary onClick={() => void runCommand("project.new")} />
            <Action icon={FolderOpen} title="Open project…" detail={memory ? "A project in this browser session" : "A folder holding project.animestudio.json"} shortcut="Mod+O" onClick={() => void runCommand("project.open")} />
            <Action icon={PackageOpen} title="Import archive…" detail="Unpack a .animestudio file and open it" onClick={() => void runCommand("project.import")} />
            <Action icon={Sparkles} title="Open the sample project" detail="Puddle Park: three characters, a park, two scenes, an episode" onClick={() => void openSample()} />
          </section>

          <section className="welcome-recent" aria-labelledby="welcome-recent">
            <h2 id="welcome-recent">Recent</h2>
            {recent.length ? (
              <ul>
                {recent.map((r) => (
                  <li key={r.path}>
                    <button type="button" className="welcome-recent-item" onClick={() => void openProjectAt(r.path)} title={r.path}>
                      <span className="welcome-recent-name">{r.name}</span>
                      <span className="welcome-recent-path">{r.path}</span>
                      <span className="welcome-recent-when">{ago(r.opened)}</span>
                      <ArrowRight size={14} strokeWidth={1.75} aria-hidden className="welcome-recent-go" />
                    </button>
                    <button type="button" className="welcome-recent-forget" aria-label={`Remove ${r.name} from recent projects`} title="Remove from the list" onClick={async () => useApp.setState({ recent: await forgetRecent(host(), r.path) })}>
                      <X size={13} strokeWidth={1.75} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="welcome-recent-empty">Projects you open appear here. Try the sample project to look around.</p>
            )}
          </section>
        </div>

        <footer className="welcome-footer">
          <span>
            <Kbd shortcut="Mod+K" /> commands
          </span>
          <span>
            <Kbd shortcut="Mod+," /> settings
          </span>
          {memory ? <span className="welcome-memory">Browser preview: files live in memory until you reload. Export an archive to keep your work.</span> : null}
        </footer>
      </div>
    </div>
  );
}
