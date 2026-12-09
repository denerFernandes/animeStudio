import { workspace as cast } from "../workspaces/cast";
import { workspace as character } from "../workspaces/character";
import { workspace as exportWorkspace } from "../workspaces/export";
import { workspace as project } from "../workspaces/project";
import { workspace as scenes } from "../workspaces/scenes";
import { workspace as sequence } from "../workspaces/sequence";
import { workspace as sets } from "../workspaces/sets";
import type { WorkspaceDef } from "./workspaces";

/**
 * The workspaces in rail order (Mod+1…7). Adding a workspace is one entry here and one folder
 * `src/workspaces/<id>/index.tsx` exporting `workspace: WorkspaceDef`.
 */
export const WORKSPACES: WorkspaceDef[] = [project, cast, character, sets, scenes, sequence, exportWorkspace];
