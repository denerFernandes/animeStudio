import type { LucideIcon } from "lucide-react";
import type { ComponentType } from "react";
import type { DocKind } from "../project/paths";
import type { Command } from "./commands";

/** The rail's workspaces, in order. */
export type WorkspaceId = "project" | "cast" | "character" | "sets" | "scenes" | "sequence" | "export";

/**
 * One workspace: a folder `src/workspaces/<id>/` whose `index.tsx` exports its `WorkspaceDef`
 * (the component and its commands). A workspace imports from `src/ui`, `src/project`, `src/host`,
 * `src/app` and the engine packages, never from another workspace.
 */
export interface WorkspaceDef {
  id: WorkspaceId;
  /** In the rail's tooltip, the palette and the title bar. */
  title: string;
  icon: LucideIcon;
  /** Fills the area between the title bar and the status bar; reads the stores itself. */
  component: ComponentType;
  /**
   * Commands available all the time (in the palette from anywhere: "New Character…"). Commands for
   * while the workspace is shown: `useCommands` inside the component.
   */
  commands?: Command[];
  /** The kind of document this workspace edits (opening such a tab shows this workspace). */
  documentKind?: DocKind;
  /** One line under the title in the palette. */
  description?: string;
}
