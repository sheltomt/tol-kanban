// @vitest-environment jsdom
//
// The portal hook against a fake Convex backend. Each "browser" is its own storage and window, and they share one
// backend, which is exactly the situation that used to fail: Convex held the boards, but a second browser could not
// find them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

vi.mock('convex/react', async () => {
  const { fakeConvexReact } = await import('../test/fakeBackend');
  return fakeConvexReact();
});

import { useWorkspacePortal, type WorkspacePortal } from './useWorkspacePortal';
import { STORAGE_KEYS } from './portalStorage';
import {
  addProject,
  addWorkspace,
  createFakeBackend,
  fakeStorage,
  fakeWindow,
  useFakeBackend,
  type FakeBackend,
} from '../test/fakeBackend';

const WS_CODE = 'WS-TEST-AAAA-BBBB';
let backend: FakeBackend;

beforeEach(() => {
  backend = createFakeBackend();
  useFakeBackend(backend);
  addWorkspace(backend, 'The Other Layer', WS_CODE);
  addProject(backend, 'The Other Layer GIS', 'GIS-111', WS_CODE);
  addProject(backend, 'Prospector', 'PRO-222', WS_CODE);
  addProject(backend, 'Someone\u2019s own board', 'OLD-333'); // exists, but is not in the workspace
});
afterEach(() => cleanup());

function browser(opts: { storage?: Record<string, string>; url?: string; blocked?: boolean } = {}) {
  const storage = fakeStorage(opts.storage ?? {}, opts.blocked ?? false);
  const win = fakeWindow(opts.url);
  const hook = renderHook(() => useWorkspacePortal({ storage, win }));
  return { storage, win, ...hook, portal: () => hook.result.current };
}

const creations = () => backend.calls.filter((c) => c.name === 'projects:createProject' || c.name === 'workspaces:createWorkspace');

async function run<T>(fn: () => Promise<T>): Promise<T> {
  let out!: T;
  await act(async () => {
    out = await fn();
  });
  return out;
}

function boardOf(p: WorkspacePortal) {
  if (p.view.kind !== 'board') throw new Error(`expected a board view, got ${p.view.kind}`);
  return p.view;
}

describe('first visit in a clean browser', () => {
  it('shows onboarding and creates nothing', () => {
    const b = browser();
    expect(b.portal().view.kind).toBe('onboarding');
    expect(b.storage.data.size).toBe(0);
    expect(backend.calls).toEqual([]);
  });

  it('still shows onboarding, with nothing created, when the browser blocks storage', () => {
    const b = browser({ blocked: true });
    expect(b.portal().view.kind).toBe('onboarding');
    expect(backend.calls).toEqual([]);
  });
});

describe('opening a workspace by code', () => {
  it('a second browser enters the code once and sees both boards, with no codes saved beforehand', async () => {
    const b = browser();
    const res = await run(() => b.portal().joinWorkspace(WS_CODE));
    expect(res).toEqual({ ok: true });
    const view = boardOf(b.portal());
    expect(view.workspace?.title).toBe('The Other Layer');
    expect(b.portal().projects.map((p) => p.title)).toEqual(['The Other Layer GIS', 'Prospector']);
    expect(b.storage.data.get(STORAGE_KEYS.workspaceCode)).toBe(WS_CODE);
    expect(creations()).toEqual([]);
  });

  it('accepts the code in lower case with spaces', async () => {
    const b = browser();
    expect((await run(() => b.portal().joinWorkspace(`  ${WS_CODE.toLowerCase()} `))).ok).toBe(true);
  });

  it('reports a wrong code, saves nothing, and creates nothing', async () => {
    const b = browser();
    const res = await run(() => b.portal().joinWorkspace('WS-WRONG-WRONG-WRONG'));
    expect(res).toEqual({ ok: false, reason: 'invalid' });
    expect(b.portal().view.kind).toBe('onboarding');
    expect(b.storage.data.has(STORAGE_KEYS.workspaceCode)).toBe(false);
    expect(creations()).toEqual([]);
  });

  it('reports a blank code', async () => {
    const b = browser();
    expect(await run(() => b.portal().joinWorkspace('   '))).toEqual({ ok: false, reason: 'empty' });
  });

  it('reports a server error without saving the code', async () => {
    backend.failing.add('workspaces:getWorkspace');
    const b = browser();
    expect(await run(() => b.portal().joinWorkspace(WS_CODE))).toEqual({ ok: false, reason: 'error' });
    expect(b.storage.data.has(STORAGE_KEYS.workspaceCode)).toBe(false);
  });

  it('works for the visit even when storage is blocked', async () => {
    const b = browser({ blocked: true });
    expect((await run(() => b.portal().joinWorkspace(WS_CODE))).ok).toBe(true);
    expect(b.portal().view.kind).toBe('board');
  });
});

describe('a workspace code already saved in this browser', () => {
  it('opens straight to the boards, whatever else the browser has or lacks', () => {
    const b = browser({ storage: { [STORAGE_KEYS.workspaceCode]: WS_CODE } });
    expect(boardOf(b.portal()).active.collabCode).toBe('GIS-111');
    expect(b.portal().projects).toHaveLength(2);
  });

  it('shows a loading state, not an empty or new workspace, while Convex has not answered', () => {
    backend.loading.add('workspaces:getWorkspace');
    const b = browser({ storage: { [STORAGE_KEYS.workspaceCode]: WS_CODE } });
    expect(b.portal().view).toEqual({ kind: 'loading', what: 'workspace' });
    expect(creations()).toEqual([]);

    backend.loading.clear();
    backend.loading.add('workspaces:listWorkspaceProjects');
    b.rerender();
    expect(b.portal().view).toEqual({ kind: 'loading', what: 'boards' });
    expect(creations()).toEqual([]);
  });

  it('reports an invalid saved code and keeps it until the person acts', () => {
    const b = browser({ storage: { [STORAGE_KEYS.workspaceCode]: 'WS-GONE-GONE-GONE' } });
    expect(b.portal().view).toEqual({ kind: 'invalid-workspace', code: 'WS-GONE-GONE-GONE' });
    expect(b.storage.data.get(STORAGE_KEYS.workspaceCode)).toBe('WS-GONE-GONE-GONE');
    expect(creations()).toEqual([]);
  });

  it('lets the person leave an invalid workspace and start over', async () => {
    const b = browser({ storage: { [STORAGE_KEYS.workspaceCode]: 'WS-GONE-GONE-GONE', [STORAGE_KEYS.activeProjectCode]: 'GIS-111' } });
    await act(async () => b.portal().leaveWorkspace());
    expect(b.portal().view.kind).toBe('onboarding');
    expect(b.storage.data.has(STORAGE_KEYS.workspaceCode)).toBe(false);
    expect(b.storage.data.has(STORAGE_KEYS.activeProjectCode)).toBe(false);
  });

  it('shows an empty-workspace state for a workspace with no boards, and creates nothing', () => {
    addWorkspace(backend, 'Empty', 'WS-EMPTY-EMPT-YYYY');
    const b = browser({ storage: { [STORAGE_KEYS.workspaceCode]: 'WS-EMPTY-EMPT-YYYY' } });
    expect(b.portal().view.kind).toBe('empty-workspace');
    expect(creations()).toEqual([]);
  });
});

describe('active board selection', () => {
  it('remembers the board that was picked, across a refresh', async () => {
    const b = browser({ storage: { [STORAGE_KEYS.workspaceCode]: WS_CODE } });
    const prospector = b.portal().projects.find((p) => p.title === 'Prospector')!;
    await act(async () => b.portal().selectProject(prospector.id));
    expect(boardOf(b.portal()).active.collabCode).toBe('PRO-222');
    expect(b.storage.data.get(STORAGE_KEYS.activeProjectCode)).toBe('PRO-222');

    // A refresh: a new hook over the same storage.
    cleanup();
    const again = renderHook(() => useWorkspacePortal({ storage: b.storage, win: fakeWindow() }));
    expect(boardOf(again.result.current).active.collabCode).toBe('PRO-222');
  });

  it('each browser keeps its own selection', async () => {
    const a = browser({ storage: { [STORAGE_KEYS.workspaceCode]: WS_CODE } });
    const c = browser({ storage: { [STORAGE_KEYS.workspaceCode]: WS_CODE } });
    const pro = a.portal().projects.find((p) => p.title === 'Prospector')!;
    await act(async () => a.portal().selectProject(pro.id));
    expect(boardOf(a.portal()).active.collabCode).toBe('PRO-222');
    expect(boardOf(c.portal()).active.collabCode).toBe('GIS-111');
  });

  it('ignores a selection that is not in the list', async () => {
    const b = browser({ storage: { [STORAGE_KEYS.workspaceCode]: WS_CODE } });
    await act(async () => b.portal().selectProject('no-such-id'));
    expect(boardOf(b.portal()).active.collabCode).toBe('GIS-111');
  });
});

describe('a direct board invitation', () => {
  it('opens that board, remembers it, and removes the invitation from the address', () => {
    const b = browser({ url: 'https://kanban.test/?room=pro-222' });
    expect(boardOf(b.portal())).toMatchObject({ workspace: null, active: { collabCode: 'PRO-222' } });
    expect(b.storage.data.get(STORAGE_KEYS.activeProjectCode)).toBe('PRO-222');
    expect(b.win.state.href).toBe('https://kanban.test/');
    expect(creations()).toEqual([]);
  });

  it('saves a standalone invitation to the browser\u2019s board list, as before workspaces', () => {
    const b = browser({ url: 'https://kanban.test/?room=OLD-333' });
    expect(JSON.parse(b.storage.data.get(STORAGE_KEYS.legacySavedCodes)!)).toEqual(['OLD-333']);
  });

  it('reports an invitation for a board that does not exist, and creates nothing', () => {
    const b = browser({ url: 'https://kanban.test/?room=TYPO-999' });
    expect(b.portal().view).toEqual({ kind: 'invalid-project', code: 'TYPO-999', source: 'requested' });
    expect(creations()).toEqual([]);
    expect(b.storage.data.has(STORAGE_KEYS.activeProjectCode)).toBe(false);
  });

  it('can be dismissed, which returns to the workspace', async () => {
    const b = browser({ url: 'https://kanban.test/?room=TYPO-999', storage: { [STORAGE_KEYS.workspaceCode]: WS_CODE } });
    expect(b.portal().view.kind).toBe('invalid-project');
    await act(async () => b.portal().dismissRequest());
    expect(boardOf(b.portal()).workspace?.workspaceCode).toBe(WS_CODE);
  });

  it('inside a workspace, opens the invitation and offers to add it, without adding it', () => {
    const b = browser({ url: 'https://kanban.test/?room=OLD-333', storage: { [STORAGE_KEYS.workspaceCode]: WS_CODE } });
    expect(boardOf(b.portal()).active.collabCode).toBe('OLD-333');
    expect(b.portal().offerLink?.collabCode).toBe('OLD-333');
    expect(backend.projects.find((p) => p.collabCode === 'OLD-333')?.workspaceCode).toBeUndefined();
  });

  it('adds the offered board when asked, and the offer goes away', async () => {
    const b = browser({ url: 'https://kanban.test/?room=OLD-333', storage: { [STORAGE_KEYS.workspaceCode]: WS_CODE } });
    const res = await run(() => b.portal().linkBoard('OLD-333'));
    expect(res).toEqual({ ok: true, alreadyLinked: false });
    b.rerender();
    expect(b.portal().offerLink).toBeNull();
    expect(b.portal().projects.map((p) => p.collabCode)).toEqual(['GIS-111', 'PRO-222', 'OLD-333']);
  });

  it('does not offer again after "not now"', async () => {
    const b = browser({ url: 'https://kanban.test/?room=OLD-333', storage: { [STORAGE_KEYS.workspaceCode]: WS_CODE } });
    await act(async () => b.portal().dismissLinkOffer());
    expect(b.portal().offerLink).toBeNull();
    expect(boardOf(b.portal()).active.collabCode).toBe('OLD-333');
  });

  it('keeps an invitation board open after a refresh even though it is not in the workspace', () => {
    const b = browser({ url: 'https://kanban.test/?room=OLD-333', storage: { [STORAGE_KEYS.workspaceCode]: WS_CODE } });
    cleanup();
    const again = renderHook(() => useWorkspacePortal({ storage: b.storage, win: fakeWindow() }));
    expect(boardOf(again.result.current).active.collabCode).toBe('OLD-333');
    expect(again.result.current.offerLink?.collabCode).toBe('OLD-333');
  });
});

describe('boards saved in this browser before workspaces (the migration path)', () => {
  const legacy = {
    [STORAGE_KEYS.activeProjectCode]: 'GIS-111',
    [STORAGE_KEYS.legacySavedCodes]: JSON.stringify(['GIS-111', 'PRO-222', 'OLD-333']),
  };

  beforeEach(() => {
    // Production before the fix: boards exist, none belongs to a workspace.
    for (const p of backend.projects) p.workspaceCode = undefined;
  });

  it('keeps working without a workspace: the saved board opens and the saved list is the board list', () => {
    const b = browser({ storage: legacy });
    expect(boardOf(b.portal())).toMatchObject({ workspace: null, active: { collabCode: 'GIS-111' } });
    expect(b.portal().projects.map((p) => p.collabCode)).toEqual(['GIS-111', 'PRO-222', 'OLD-333']);
    expect(creations()).toEqual([]);
  });

  it('creating a workspace there, then adding each saved board, brings them all into one workspace', async () => {
    const b = browser({ storage: legacy });
    const created = await run(() => b.portal().createWorkspace('The Other Layer'));
    expect(created.ok).toBe(true);
    expect(b.portal().view.kind).toBe('workspace-created');

    await act(async () => b.portal().acknowledgeCreated());
    // The open board is not in the new workspace yet: it stays open, with an offer, and both saved boards can be added.
    expect(boardOf(b.portal()).active.collabCode).toBe('GIS-111');
    expect(b.portal().legacyBoards.map((p) => p.collabCode)).toEqual(['GIS-111', 'PRO-222', 'OLD-333']);

    expect((await run(() => b.portal().linkBoard('GIS-111'))).ok).toBe(true);
    expect((await run(() => b.portal().linkBoard('PRO-222'))).ok).toBe(true);
    b.rerender();
    expect(b.portal().projects.map((p) => p.collabCode)).toEqual(['GIS-111', 'PRO-222']);
    expect(b.portal().legacyBoards.map((p) => p.collabCode)).toEqual(['OLD-333']);
    expect(b.portal().offerLink).toBeNull();

    // And a different browser now finds both with only the workspace code.
    const code = b.storage.data.get(STORAGE_KEYS.workspaceCode)!;
    const other = browser();
    await run(() => other.portal().joinWorkspace(code));
    expect(other.portal().projects.map((p) => p.title)).toEqual(['The Other Layer GIS', 'Prospector']);
  });

  it('an unknown board code is reported, and the saved board is not touched', async () => {
    const b = browser({ storage: legacy });
    await run(() => b.portal().createWorkspace('W'));
    await act(async () => b.portal().acknowledgeCreated());
    expect(await run(() => b.portal().linkBoard('NOT-REAL'))).toEqual({ ok: false, reason: 'invalid_project' });
    expect(await run(() => b.portal().linkBoard('   '))).toEqual({ ok: false, reason: 'empty' });
  });

  it('a board that already belongs to another workspace is refused, not moved', async () => {
    addWorkspace(backend, 'Other', 'WS-OTHER-OTHE-RRRR');
    backend.projects.find((p) => p.collabCode === 'PRO-222')!.workspaceCode = 'WS-OTHER-OTHE-RRRR';
    const b = browser({ storage: legacy });
    await run(() => b.portal().createWorkspace('W'));
    await act(async () => b.portal().acknowledgeCreated());
    expect(await run(() => b.portal().linkBoard('PRO-222'))).toEqual({ ok: false, reason: 'linked_elsewhere' });
    expect(backend.projects.find((p) => p.collabCode === 'PRO-222')!.workspaceCode).toBe('WS-OTHER-OTHE-RRRR');
  });

  it('forgetting a saved board outside a workspace removes it from the list', async () => {
    const b = browser({ storage: legacy });
    await act(async () => b.portal().forgetSavedBoard('OLD-333'));
    expect(b.portal().projects.map((p) => p.collabCode)).toEqual(['GIS-111', 'PRO-222']);
    expect(JSON.parse(b.storage.data.get(STORAGE_KEYS.legacySavedCodes)!)).toEqual(['GIS-111', 'PRO-222']);
  });

  it('a saved board code that no longer exists is reported, never recreated', () => {
    const b = browser({ storage: { [STORAGE_KEYS.activeProjectCode]: 'PRV-ZZZ999' } });
    expect(b.portal().view).toEqual({ kind: 'invalid-project', code: 'PRV-ZZZ999', source: 'saved' });
    expect(creations()).toEqual([]);
  });
});

describe('creating a workspace', () => {
  it('saves the new code, shows it first, then continues to an empty workspace', async () => {
    const b = browser();
    const res = await run(() => b.portal().createWorkspace('  My Space  '));
    expect(res.ok).toBe(true);
    expect(b.portal().view.kind).toBe('workspace-created');
    expect(b.storage.data.get(STORAGE_KEYS.workspaceCode)).toMatch(/^WS-/);
    await act(async () => b.portal().acknowledgeCreated());
    expect(b.portal().view.kind).toBe('empty-workspace');
  });

  it('reports an invalid title or a server error and saves nothing', async () => {
    const b = browser();
    expect(await run(() => b.portal().createWorkspace('   '))).toEqual({ ok: false, reason: 'invalid_title' });
    backend.failing.add('workspaces:createWorkspace');
    expect(await run(() => b.portal().createWorkspace('Fine'))).toEqual({ ok: false, reason: 'error' });
    expect(b.storage.data.has(STORAGE_KEYS.workspaceCode)).toBe(false);
  });
});

describe('creating a board', () => {
  it('inside a workspace, the new board belongs to it and is opened', async () => {
    const b = browser({ storage: { [STORAGE_KEYS.workspaceCode]: WS_CODE } });
    expect((await run(() => b.portal().createProject('Fresh board'))).ok).toBe(true);
    const call = backend.calls.find((c) => c.name === 'projects:createProject')!;
    expect(call.args).toMatchObject({ title: 'Fresh board', workspaceCode: WS_CODE });
    b.rerender();
    expect(boardOf(b.portal()).active.title).toBe('Fresh board');
    expect(b.portal().projects.map((p) => p.title)).toContain('Fresh board');
  });

  it('outside a workspace, creates a standalone board with no workspace code', async () => {
    const b = browser({ url: 'https://kanban.test/?room=OLD-333' });
    await run(() => b.portal().createProject('Solo'));
    const call = backend.calls.find((c) => c.name === 'projects:createProject')!;
    expect(call.args.workspaceCode).toBeUndefined();
  });
});

describe('leaving a workspace', () => {
  it('forgets the workspace and the open board in this browser, and changes nothing on the server', async () => {
    const b = browser({ storage: { [STORAGE_KEYS.workspaceCode]: WS_CODE, [STORAGE_KEYS.activeProjectCode]: 'GIS-111' } });
    const before = JSON.stringify(backend.projects);
    await act(async () => b.portal().leaveWorkspace());
    expect(b.portal().view.kind).toBe('onboarding');
    expect(b.storage.data.has(STORAGE_KEYS.workspaceCode)).toBe(false);
    expect(JSON.stringify(backend.projects)).toBe(before);
  });
});
