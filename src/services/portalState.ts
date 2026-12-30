import type { Project } from '../types/kanban';
import { normalizeCode } from './portalStorage';

// What the portal should show, worked out from what this browser remembers and what Convex has answered.
//
// This is a pure function on purpose. The rule it enforces is the heart of the fix: an unresolved or invalid
// lookup is a state to show, never a reason to create something. Nothing here, and nothing that calls it,
// creates a board because a code was not found.
//
// Convex query results have three meanings and this file keeps them apart:
//   undefined  still loading (or the query is skipped because it does not apply)
//   null       the server answered: no such thing
//   a value    found

export type Lookup<T> = T | null | undefined;

export interface WorkspaceInfo {
  id: string;
  title: string;
  workspaceCode: string;
}

export interface PortalInputs {
  /** The workspace code this browser has saved, if any. */
  storedWorkspaceCode: string | null;
  /** getWorkspace(storedWorkspaceCode). Ignored when there is no stored code. */
  workspace: Lookup<WorkspaceInfo>;
  /** listWorkspaceProjects(storedWorkspaceCode). Ignored when there is no stored code. */
  workspaceProjects: Lookup<Project[]>;
  /** A board the person asked for during this visit: a ?room= invitation link, or a code typed into "join". */
  requestedProjectCode: string | null;
  /** The lookup of requestedProjectCode. */
  requestedProject: Lookup<Project>;
  /** The board that was open last time. */
  storedActiveCode: string | null;
  /** The lookup of storedActiveCode, needed only when that board is not in the workspace list. */
  storedActiveProject: Lookup<Project>;
  /** Set right after a workspace is created, so the person sees its code before moving on. */
  justCreatedWorkspaceCode: string | null;
}

export type PortalView =
  | { kind: 'onboarding' }
  | { kind: 'loading'; what: 'workspace' | 'boards' | 'board' }
  | { kind: 'workspace-created'; workspace: WorkspaceInfo }
  | { kind: 'invalid-workspace'; code: string }
  | { kind: 'invalid-project'; code: string; source: 'requested' | 'saved' }
  | { kind: 'empty-workspace'; workspace: WorkspaceInfo }
  | {
      kind: 'board';
      /** The workspace the boards belong to, or null when working on a single board outside any workspace. */
      workspace: WorkspaceInfo | null;
      /** Boards to list. In a workspace this is exactly what the server returned. */
      projects: Project[];
      active: Project;
      /** A board that is open but not in the workspace. The app offers to add it. */
      offerLink: Project | null;
    };

const sameCode = (a: string, b: string) => normalizeCode(a) === normalizeCode(b);
const hasBoard = (list: Project[], code: string) => list.some((p) => sameCode(p.collabCode, code));

export function derivePortalView(i: PortalInputs): PortalView {
  const wsCode = i.storedWorkspaceCode;

  // A workspace was just created: show its code before anything else.
  if (wsCode && i.justCreatedWorkspaceCode && sameCode(i.justCreatedWorkspaceCode, wsCode) && i.workspace) {
    return { kind: 'workspace-created', workspace: i.workspace };
  }

  // The workspace context for a board view. Only a workspace the server confirmed, with its list loaded.
  const confirmedWorkspace = wsCode && i.workspace ? i.workspace : null;
  const confirmedList = confirmedWorkspace && i.workspaceProjects ? i.workspaceProjects : null;

  const boardView = (active: Project): PortalView => ({
    kind: 'board',
    workspace: confirmedWorkspace,
    projects: confirmedList ?? [active],
    active,
    offerLink: confirmedList && !hasBoard(confirmedList, active.collabCode) ? active : null,
  });

  // 1. A board the person explicitly asked for wins: an invitation link, or a code they typed.
  if (i.requestedProjectCode) {
    if (i.requestedProject === undefined) return { kind: 'loading', what: 'board' };
    if (i.requestedProject === null) return { kind: 'invalid-project', code: i.requestedProjectCode, source: 'requested' };
    return boardView(i.requestedProject);
  }

  // 2. A workspace is saved in this browser.
  if (wsCode) {
    if (i.workspace === undefined) return { kind: 'loading', what: 'workspace' };
    if (i.workspace === null) return { kind: 'invalid-workspace', code: wsCode };
    if (i.workspaceProjects === undefined) return { kind: 'loading', what: 'boards' };
    if (i.workspaceProjects === null) return { kind: 'invalid-workspace', code: wsCode };

    const list = i.workspaceProjects;
    const stored = i.storedActiveCode;

    if (stored && hasBoard(list, stored)) {
      const active = list.find((p) => sameCode(p.collabCode, stored));
      if (active) return boardView(active);
    }
    // The last-open board is not in the workspace (for example an invitation opened earlier). Keep it open if it
    // still exists, and offer to add it, rather than quietly showing a different board.
    if (stored) {
      if (i.storedActiveProject === undefined) return { kind: 'loading', what: 'board' };
      if (i.storedActiveProject) return boardView(i.storedActiveProject);
      // The saved code no longer exists. Fall through to the workspace's own boards.
    }
    if (list.length === 0) return { kind: 'empty-workspace', workspace: i.workspace };
    return boardView(list[0]);
  }

  // 3. No workspace. A single saved board still opens, as before workspaces existed.
  if (i.storedActiveCode) {
    if (i.storedActiveProject === undefined) return { kind: 'loading', what: 'board' };
    if (i.storedActiveProject === null) return { kind: 'invalid-project', code: i.storedActiveCode, source: 'saved' };
    return boardView(i.storedActiveProject);
  }

  // 4. Nothing saved and nothing asked for: first visit. Ask, do not create.
  return { kind: 'onboarding' };
}

/** Whether the saved last-open board needs its own lookup. It does unless the workspace list already has it. */
export function needsStoredActiveLookup(i: Pick<PortalInputs, 'storedWorkspaceCode' | 'workspaceProjects' | 'storedActiveCode' | 'requestedProjectCode'>): boolean {
  if (!i.storedActiveCode || i.requestedProjectCode) return false;
  if (!i.storedWorkspaceCode) return true;
  if (!i.workspaceProjects) return false;
  return !hasBoard(i.workspaceProjects, i.storedActiveCode);
}
