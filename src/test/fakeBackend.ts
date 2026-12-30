import { ConvexError } from 'convex/values';
import { getFunctionName } from 'convex/server';

// A stand-in for the Convex backend, used only by the React hook tests (they run in jsdom, where the real Convex
// emulation cannot run). It mimics just the workspace and project functions the portal uses. The real functions
// are tested in tests/convex/workspaces.test.ts, so if this fake ever drifts from them, that suite is the authority.
//
// All codes are invented for tests. The repository is public.

export interface FakeProject {
  _id: string;
  title: string;
  collabCode: string;
  createdAt: number;
  updatedAt: number;
  workspaceCode?: string;
}

export interface FakeCall {
  name: string;
  args: Record<string, unknown>;
}

export interface FakeBackend {
  workspaces: { title: string; code: string }[];
  projects: FakeProject[];
  /** Mutations and actions that were called, in order. Queries are not recorded. */
  calls: FakeCall[];
  /** Function names that never answer, to simulate a query that is still loading. */
  loading: Set<string>;
  /** Function names that throw when called, to simulate the server being unreachable. */
  failing: Set<string>;
}

const norm = (s: unknown) => String(s ?? '').trim().toUpperCase();

export function createFakeBackend(): FakeBackend {
  return { workspaces: [], projects: [], calls: [], loading: new Set(), failing: new Set() };
}

let active: FakeBackend = createFakeBackend();
export function useFakeBackend(b: FakeBackend): void {
  active = b;
}

let counter = 0;
export function addWorkspace(b: FakeBackend, title: string, code: string): void {
  b.workspaces.push({ title, code: norm(code) });
}
export function addProject(b: FakeBackend, title: string, collabCode: string, workspaceCode?: string): FakeProject {
  const p: FakeProject = {
    _id: `proj-${++counter}`,
    title,
    collabCode: norm(collabCode),
    createdAt: 1_700_000_000_000 + counter,
    updatedAt: 1_700_000_000_000 + counter,
    workspaceCode: workspaceCode ? norm(workspaceCode) : undefined,
  };
  b.projects.push(p);
  return p;
}

const toDoc = (p: FakeProject) => ({ _id: p._id, title: p.title, collabCode: p.collabCode, createdAt: p.createdAt, updatedAt: p.updatedAt });
const findWs = (b: FakeBackend, code: unknown) => b.workspaces.find((w) => w.code === norm(code));
const findProj = (b: FakeBackend, code: unknown) => b.projects.find((p) => p.collabCode === norm(code));

function runQuery(b: FakeBackend, name: string, args: Record<string, unknown>): unknown {
  if (b.failing.has(name)) throw new Error(`fake backend: ${name} is down`);
  switch (name) {
    case 'workspaces:getWorkspace': {
      const w = findWs(b, args.workspaceCode);
      return w ? { id: `ws-${w.code}`, title: w.title, workspaceCode: w.code, createdAt: 1 } : null;
    }
    case 'workspaces:listWorkspaceProjects': {
      const w = findWs(b, args.workspaceCode);
      return w ? b.projects.filter((p) => p.workspaceCode === w.code).map(toDoc) : null;
    }
    case 'projects:getProjectByCollabCode': {
      const p = findProj(b, args.collabCode);
      return p ? { project: toDoc(p), board: { _id: `board-${p._id}`, title: p.title } } : null;
    }
    case 'projects:getProjectsByCodes': {
      const codes = (args.codes as string[]).map(norm);
      return codes.map((c) => findProj(b, c)).filter((p): p is FakeProject => Boolean(p)).map(toDoc);
    }
    case 'boards:getBoardData':
      return null;
    default:
      throw new Error(`fake backend: no query ${name}`);
  }
}

function runMutation(b: FakeBackend, name: string, args: Record<string, unknown>): unknown {
  if (b.failing.has(name)) throw new Error(`fake backend: ${name} is down`);
  switch (name) {
    case 'workspaces:linkProject': {
      const w = findWs(b, args.workspaceCode);
      if (!w) return { ok: false, reason: 'invalid_workspace' };
      const p = findProj(b, args.projectCode);
      if (!p) return { ok: false, reason: 'invalid_project' };
      if (p.workspaceCode === w.code) return { ok: true, alreadyLinked: true, project: toDoc(p) };
      if (p.workspaceCode) return { ok: false, reason: 'linked_elsewhere' };
      p.workspaceCode = w.code;
      return { ok: true, alreadyLinked: false, project: toDoc(p) };
    }
    case 'projects:createProject': {
      let workspaceCode: string | undefined;
      if (args.workspaceCode !== undefined) {
        const w = findWs(b, args.workspaceCode);
        if (!w) throw new ConvexError({ reason: 'invalid_workspace' });
        workspaceCode = w.code;
      }
      const p = addProject(b, String(args.title), `NEW-${100 + b.projects.length}`, workspaceCode);
      return { projectId: p._id, boardId: `board-${p._id}`, collabCode: p.collabCode };
    }
    default:
      throw new Error(`fake backend: no mutation ${name}`);
  }
}

function runAction(b: FakeBackend, name: string, args: Record<string, unknown>): unknown {
  if (b.failing.has(name)) throw new Error(`fake backend: ${name} is down`);
  if (name === 'workspaces:createWorkspace') {
    const title = String(args.title ?? '').trim();
    if (!title || title.length > 80) return { ok: false, reason: 'invalid_title' };
    const code = `WS-TEST-${String(b.workspaces.length + 1).padStart(4, '0')}-ZZZZ`;
    addWorkspace(b, title, code);
    return { ok: true, workspaceId: `ws-${code}`, workspaceCode: code };
  }
  throw new Error(`fake backend: no action ${name}`);
}

/** The shape of the 'convex/react' module, backed by whichever fake backend useFakeBackend() set last. */
export function fakeConvexReact() {
  return {
    useQuery: (ref: Parameters<typeof getFunctionName>[0], args: Record<string, unknown> | 'skip') => {
      if (args === 'skip') return undefined;
      const name = getFunctionName(ref);
      if (active.loading.has(name)) return undefined;
      return runQuery(active, name, args);
    },
    useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
      const name = getFunctionName(ref);
      return async (args: Record<string, unknown>) => {
        active.calls.push({ name, args });
        return runMutation(active, name, args);
      };
    },
    useAction: (ref: Parameters<typeof getFunctionName>[0]) => {
      const name = getFunctionName(ref);
      return async (args: Record<string, unknown>) => {
        active.calls.push({ name, args });
        return runAction(active, name, args);
      };
    },
    useConvex: () => ({
      query: async (ref: Parameters<typeof getFunctionName>[0], args: Record<string, unknown>) => runQuery(active, getFunctionName(ref), args),
    }),
  };
}

/** A Storage stand-in. Pass `blocked: true` to make every call throw, like a browser that blocks storage. */
export function fakeStorage(initial: Record<string, string> = {}, blocked = false) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem(k: string) {
      if (blocked) throw new Error('storage blocked');
      return data.has(k) ? data.get(k)! : null;
    },
    setItem(k: string, v: string) {
      if (blocked) throw new Error('storage blocked');
      data.set(k, String(v));
    },
    removeItem(k: string) {
      if (blocked) throw new Error('storage blocked');
      data.delete(k);
    },
  };
}

/** A window stand-in with just a location and a history, to test invitation links. */
export function fakeWindow(url = 'https://kanban.test/') {
  const state = { href: url, replaced: [] as string[] };
  return {
    state,
    location: {
      get href() {
        return state.href;
      },
      get search() {
        return new URL(state.href).search;
      },
    },
    history: {
      state: null,
      replaceState(_s: unknown, _t: string, next: string) {
        state.replaced.push(next);
        state.href = new URL(next, state.href).toString();
      },
    },
  } as unknown as Pick<Window, 'location' | 'history'> & { state: { href: string; replaced: string[] } };
}
