import { useCallback, useEffect, useState } from 'react';
import { useAction, useConvex, useMutation, useQuery } from 'convex/react';
import { ConvexError } from 'convex/values';
import { api } from '../../convex/_generated/api';
import type { Project } from '../types/kanban';
import { derivePortalView, needsStoredActiveLookup, type Lookup, type PortalView, type WorkspaceInfo } from './portalState';
import {
  clearActiveProjectCode,
  clearWorkspaceCode,
  normalizeCode,
  readActiveProjectCode,
  readLegacySavedCodes,
  readUrlProjectCode,
  readWorkspaceCode,
  removeProjectCodeFromUrl,
  writeActiveProjectCode,
  writeLegacySavedCodes,
  writeWorkspaceCode,
  type StorageLike,
} from './portalStorage';

// Finds the boards for this browser: from the workspace code saved here, or from a board invitation.
//
// Nothing in this hook creates a board because a lookup came back empty or invalid. A board is created only when a
// person submits the "create board" form. That is the fix for browsers silently making a new empty project.

export interface PortalEnv {
  storage: StorageLike;
  win: Pick<Window, 'location' | 'history'>;
}

function browserEnv(): PortalEnv {
  return { storage: window.localStorage, win: window };
}

interface ProjectDoc {
  _id: string;
  title: string;
  collabCode: string;
  createdAt: number;
  updatedAt: number;
}

export function toProject(d: ProjectDoc): Project {
  return { id: d._id, title: d.title, collabCode: d.collabCode, createdAt: d.createdAt, updatedAt: d.updatedAt };
}

export type JoinWorkspaceResult = { ok: true } | { ok: false; reason: 'empty' | 'invalid' | 'error' };
export type CreateWorkspaceOutcome = { ok: true; code: string } | { ok: false; reason: 'invalid_title' | 'error' };
export type LinkOutcome =
  | { ok: true; alreadyLinked: boolean }
  | { ok: false; reason: 'no_workspace' | 'empty' | 'invalid_workspace' | 'invalid_project' | 'linked_elsewhere' | 'error' };
export type CreateBoardOutcome = { ok: true } | { ok: false; reason: 'invalid_workspace' | 'error' };

export interface WorkspacePortal {
  view: PortalView;
  /** The confirmed workspace, or null when none is open. */
  workspace: WorkspaceInfo | null;
  /** The open board, or null when no board is open. */
  activeProject: Project | null;
  /** Boards for the "My Boards" list. In a workspace, exactly what the server returned for it. */
  projects: Project[];
  /** An open board that is not in the workspace, which the app offers to add. */
  offerLink: Project | null;
  /** Boards saved in this browser before workspaces existed, not yet in the open workspace. */
  legacyBoards: Project[];
  joinWorkspace: (code: string) => Promise<JoinWorkspaceResult>;
  createWorkspace: (title: string) => Promise<CreateWorkspaceOutcome>;
  acknowledgeCreated: () => void;
  leaveWorkspace: () => void;
  openBoardByCode: (code: string) => boolean;
  dismissRequest: () => void;
  selectProject: (projectId: string) => void;
  createProject: (title: string, description?: string) => Promise<CreateBoardOutcome>;
  linkBoard: (projectCode: string) => Promise<LinkOutcome>;
  dismissLinkOffer: () => void;
  forgetSavedBoard: (code: string) => void;
}

const sameCode = (a: string, b: string) => normalizeCode(a) === normalizeCode(b);

// The server throws ConvexError({ reason }) for the cases a caller can act on. Anything else is an unexpected error.
function errorReason(err: unknown): string | null {
  if (err instanceof ConvexError) {
    const data: unknown = err.data;
    if (data && typeof data === 'object' && 'reason' in data && typeof data.reason === 'string') return data.reason;
  }
  return null;
}

export function useWorkspacePortal(env?: PortalEnv): WorkspacePortal {
  // The default is read once per mount. Tests pass their own storage and window.
  const [{ storage, win }] = useState<PortalEnv>(() => env ?? browserEnv());
  const convex = useConvex();
  const createWorkspaceAction = useAction(api.workspaces.createWorkspace);
  const createProjectMutation = useMutation(api.projects.createProject);
  const linkProjectMutation = useMutation(api.workspaces.linkProject);

  const [workspaceCode, setWorkspaceCode] = useState<string | null>(() => readWorkspaceCode(storage));
  const [activeCode, setActiveCode] = useState<string | null>(() => readActiveProjectCode(storage));
  const [requestedCode, setRequestedCode] = useState<string | null>(() => readUrlProjectCode(win.location.search));
  const [legacyCodes, setLegacyCodes] = useState<string[]>(() => readLegacySavedCodes(storage));
  const [justCreated, setJustCreated] = useState<string | null>(null);
  const [dismissedOffer, setDismissedOffer] = useState<string | null>(null);

  // ---- Convex lookups. 'skip' leaves a query unused, and an unused query reads as undefined.
  const workspaceDoc = useQuery(api.workspaces.getWorkspace, workspaceCode ? { workspaceCode } : 'skip');
  const listDocs = useQuery(api.workspaces.listWorkspaceProjects, workspaceCode ? { workspaceCode } : 'skip');
  const requestedDoc = useQuery(api.projects.getProjectByCollabCode, requestedCode ? { collabCode: requestedCode } : 'skip');

  const workspace: Lookup<WorkspaceInfo> = workspaceDoc;
  const workspaceProjects: Lookup<Project[]> = listDocs === undefined || listDocs === null ? listDocs : listDocs.map(toProject);
  const requestedProject: Lookup<Project> = requestedDoc ? toProject(requestedDoc.project) : requestedDoc;

  const wantStoredLookup = needsStoredActiveLookup({
    storedWorkspaceCode: workspaceCode,
    workspaceProjects,
    storedActiveCode: activeCode,
    requestedProjectCode: requestedCode,
  });
  const storedDoc = useQuery(api.projects.getProjectByCollabCode, wantStoredLookup && activeCode ? { collabCode: activeCode } : 'skip');
  const storedActiveProject: Lookup<Project> = storedDoc ? toProject(storedDoc.project) : storedDoc;

  const legacyDocs = useQuery(api.projects.getProjectsByCodes, legacyCodes.length > 0 ? { codes: legacyCodes } : 'skip');

  // A cheap pure function of the inputs, so it is simply recomputed each render.
  const view = derivePortalView({
    storedWorkspaceCode: workspaceCode,
    workspace,
    workspaceProjects,
    requestedProjectCode: requestedCode,
    requestedProject,
    storedActiveCode: activeCode,
    storedActiveProject,
    justCreatedWorkspaceCode: justCreated,
  });

  const boardView = view.kind === 'board' ? view : null;
  let confirmedWorkspace: WorkspaceInfo | null = null;
  if (view.kind === 'board') confirmedWorkspace = view.workspace;
  else if (view.kind === 'empty-workspace' || view.kind === 'workspace-created') confirmedWorkspace = view.workspace;
  const activeProject = boardView ? boardView.active : null;
  const savedLegacyBoards: Project[] = legacyDocs ? legacyDocs.map(toProject) : [];

  // ---- Remember the board once an invitation (or a typed code) has been confirmed to exist.
  // This only writes to storage and the address bar. It sets no React state.
  const confirmedRequestCode = requestedCode && boardView ? boardView.active.collabCode : null;
  useEffect(() => {
    if (!confirmedRequestCode) return;
    writeActiveProjectCode(storage, confirmedRequestCode);
    if (!workspaceCode) {
      const saved = readLegacySavedCodes(storage);
      if (!saved.some((c) => sameCode(c, confirmedRequestCode))) writeLegacySavedCodes(storage, [...saved, confirmedRequestCode]);
    }
    removeProjectCodeFromUrl(win);
  }, [confirmedRequestCode, workspaceCode, storage, win]);

  // ---- What the "My Boards" list shows.
  let projects: Project[] = [];
  if (boardView) {
    if (boardView.workspace) {
      projects = boardView.projects;
    } else {
      // Outside a workspace the list is the boards saved in this browser, as it was before workspaces existed.
      const out = new Map<string, Project>();
      for (const p of savedLegacyBoards) out.set(normalizeCode(p.collabCode), p);
      out.set(normalizeCode(boardView.active.collabCode), boardView.active);
      projects = Array.from(out.values());
    }
  }

  const inWorkspace = boardView ? boardView.projects : [];
  const legacyBoards: Project[] = confirmedWorkspace
    ? savedLegacyBoards.filter((p) => !inWorkspace.some((w) => sameCode(w.collabCode, p.collabCode)))
    : [];

  const offerLink = boardView && boardView.offerLink && !(dismissedOffer && sameCode(dismissedOffer, boardView.offerLink.collabCode)) ? boardView.offerLink : null;

  // ---- Actions. All state changes happen here, in response to something a person did.
  const selectByCode = useCallback(
    (code: string) => {
      const c = normalizeCode(code);
      writeActiveProjectCode(storage, c);
      setActiveCode(c);
      setRequestedCode(null);
      removeProjectCodeFromUrl(win);
    },
    [storage, win],
  );

  const joinWorkspace = useCallback(
    async (raw: string): Promise<JoinWorkspaceResult> => {
      const code = normalizeCode(raw);
      if (!code) return { ok: false, reason: 'empty' };
      try {
        const found = await convex.query(api.workspaces.getWorkspace, { workspaceCode: code });
        if (!found) return { ok: false, reason: 'invalid' };
        writeWorkspaceCode(storage, found.workspaceCode);
        setWorkspaceCode(found.workspaceCode);
        return { ok: true };
      } catch {
        return { ok: false, reason: 'error' };
      }
    },
    [convex, storage],
  );

  const createWorkspace = useCallback(
    async (title: string): Promise<CreateWorkspaceOutcome> => {
      try {
        const res = await createWorkspaceAction({ title });
        if (!res.ok) return { ok: false, reason: res.reason };
        writeWorkspaceCode(storage, res.workspaceCode);
        setWorkspaceCode(res.workspaceCode);
        setJustCreated(res.workspaceCode);
        return { ok: true, code: res.workspaceCode };
      } catch {
        return { ok: false, reason: 'error' };
      }
    },
    [createWorkspaceAction, storage],
  );

  const acknowledgeCreated = useCallback(() => setJustCreated(null), []);

  const leaveWorkspace = useCallback(() => {
    clearWorkspaceCode(storage);
    clearActiveProjectCode(storage);
    setWorkspaceCode(null);
    setActiveCode(null);
    setRequestedCode(null);
    setJustCreated(null);
    removeProjectCodeFromUrl(win);
  }, [storage, win]);

  const openBoardByCode = useCallback((raw: string): boolean => {
    const code = normalizeCode(raw);
    if (!code) return false;
    setRequestedCode(code);
    return true;
  }, []);

  const dismissRequest = useCallback(() => {
    setRequestedCode(null);
    removeProjectCodeFromUrl(win);
  }, [win]);

  // Not memoized: the board list is rebuilt every render, and nothing depends on this function's identity.
  const selectProject = (projectId: string) => {
    const target = projects.find((p) => p.id === projectId);
    if (target) selectByCode(target.collabCode);
  };

  const confirmedWorkspaceCode = confirmedWorkspace ? confirmedWorkspace.workspaceCode : null;

  const createProject = useCallback(
    async (title: string, description?: string): Promise<CreateBoardOutcome> => {
      try {
        const res = await createProjectMutation({ title, description, workspaceCode: confirmedWorkspaceCode ?? undefined });
        selectByCode(res.collabCode);
        return { ok: true };
      } catch (err) {
        return { ok: false, reason: errorReason(err) === 'invalid_workspace' ? 'invalid_workspace' : 'error' };
      }
    },
    [createProjectMutation, confirmedWorkspaceCode, selectByCode],
  );

  const linkBoard = useCallback(
    async (raw: string): Promise<LinkOutcome> => {
      if (!confirmedWorkspaceCode) return { ok: false, reason: 'no_workspace' };
      const projectCode = normalizeCode(raw);
      if (!projectCode) return { ok: false, reason: 'empty' };
      try {
        const res = await linkProjectMutation({ workspaceCode: confirmedWorkspaceCode, projectCode });
        return res.ok ? { ok: true, alreadyLinked: res.alreadyLinked } : { ok: false, reason: res.reason };
      } catch {
        return { ok: false, reason: 'error' };
      }
    },
    [linkProjectMutation, confirmedWorkspaceCode],
  );

  const dismissLinkOffer = useCallback(() => {
    if (boardView && boardView.offerLink) setDismissedOffer(boardView.offerLink.collabCode);
  }, [boardView]);

  const forgetSavedBoard = useCallback(
    (code: string) => {
      const remaining = legacyCodes.filter((c) => !sameCode(c, code));
      setLegacyCodes(remaining);
      writeLegacySavedCodes(storage, remaining);
    },
    [legacyCodes, storage],
  );

  return {
    view,
    workspace: confirmedWorkspace,
    activeProject,
    projects,
    offerLink,
    legacyBoards,
    joinWorkspace,
    createWorkspace,
    acknowledgeCreated,
    leaveWorkspace,
    openBoardByCode,
    dismissRequest,
    selectProject,
    createProject,
    linkBoard,
    dismissLinkOffer,
    forgetSavedBoard,
  };
}
