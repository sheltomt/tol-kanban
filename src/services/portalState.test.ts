import { describe, expect, it } from 'vitest';
import { derivePortalView, needsStoredActiveLookup, type Lookup, type PortalInputs } from './portalState';
import type { Project } from '../types/kanban';

// All codes here are made up. The repository is public.
const proj = (collabCode: string, title = collabCode): Project => ({ id: `id-${collabCode}`, title, collabCode, createdAt: 1, updatedAt: 1 });
const GIS = proj('GIS-111', 'GIS');
const PRO = proj('PRO-222', 'Prospector');
const STRAY = proj('OLD-333', 'Old board');
const WS = { id: 'ws-1', title: 'The Other Layer', workspaceCode: 'WS-TEST-AAAA-BBBB' };

const base: PortalInputs = {
  storedWorkspaceCode: null,
  workspace: undefined,
  workspaceProjects: undefined,
  requestedProjectCode: null,
  requestedProject: undefined,
  storedActiveCode: null,
  storedActiveProject: undefined,
  justCreatedWorkspaceCode: null,
};
const view = (over: Partial<PortalInputs>) => derivePortalView({ ...base, ...over });
const inWorkspace = (over: Partial<PortalInputs> = {}) =>
  view({ storedWorkspaceCode: WS.workspaceCode, workspace: WS, workspaceProjects: [GIS, PRO], ...over });

describe('first visit', () => {
  it('shows onboarding when the browser remembers nothing and nothing was asked for', () => {
    expect(view({})).toEqual({ kind: 'onboarding' });
  });
});

describe('a workspace saved in this browser', () => {
  it('waits while the workspace is loading, then while its boards are loading', () => {
    expect(view({ storedWorkspaceCode: WS.workspaceCode })).toEqual({ kind: 'loading', what: 'workspace' });
    expect(view({ storedWorkspaceCode: WS.workspaceCode, workspace: WS })).toEqual({ kind: 'loading', what: 'boards' });
  });

  it('reports an invalid workspace code instead of treating it as new', () => {
    expect(view({ storedWorkspaceCode: 'WS-NOPE', workspace: null })).toEqual({ kind: 'invalid-workspace', code: 'WS-NOPE' });
    expect(view({ storedWorkspaceCode: 'WS-NOPE', workspace: WS, workspaceProjects: null })).toEqual({ kind: 'invalid-workspace', code: 'WS-NOPE' });
  });

  it('lists the boards the server returned, and opens the first when none was open before', () => {
    const v = inWorkspace();
    expect(v).toMatchObject({ kind: 'board', workspace: WS, active: GIS, offerLink: null });
    expect(v.kind === 'board' && v.projects).toEqual([GIS, PRO]);
  });

  it('restores the board that was open last, ignoring case', () => {
    const v = inWorkspace({ storedActiveCode: 'pro-222' });
    expect(v.kind === 'board' && v.active).toEqual(PRO);
  });

  it('shows an empty-workspace state for a real workspace with no boards', () => {
    expect(inWorkspace({ workspaceProjects: [] })).toEqual({ kind: 'empty-workspace', workspace: WS });
  });

  it('keeps a last-open board that is outside the workspace open, and offers to add it', () => {
    const v = inWorkspace({ storedActiveCode: STRAY.collabCode, storedActiveProject: STRAY });
    expect(v).toMatchObject({ kind: 'board', active: STRAY, offerLink: STRAY });
    expect(v.kind === 'board' && v.projects).toEqual([GIS, PRO]);
  });

  it('waits for that outside board to load rather than showing a different one', () => {
    expect(inWorkspace({ storedActiveCode: STRAY.collabCode, storedActiveProject: undefined })).toEqual({ kind: 'loading', what: 'board' });
  });

  it('falls back to the workspace boards when the saved board no longer exists', () => {
    const v = inWorkspace({ storedActiveCode: 'GONE-000', storedActiveProject: null });
    expect(v).toMatchObject({ kind: 'board', active: GIS, offerLink: null });
  });

  it('with an empty workspace and a saved outside board, shows that board with an offer, not an empty screen', () => {
    const v = inWorkspace({ workspaceProjects: [], storedActiveCode: STRAY.collabCode, storedActiveProject: STRAY });
    expect(v).toMatchObject({ kind: 'board', active: STRAY, offerLink: STRAY });
  });
});

describe('a board invitation (?room= link, or a typed code)', () => {
  it('waits while the board is being looked up', () => {
    expect(view({ requestedProjectCode: 'GIS-111' })).toEqual({ kind: 'loading', what: 'board' });
  });

  it('reports an unknown board code and shows nothing else, even if a workspace is saved', () => {
    expect(view({ requestedProjectCode: 'NOPE-000', requestedProject: null })).toEqual({ kind: 'invalid-project', code: 'NOPE-000', source: 'requested' });
    expect(inWorkspace({ requestedProjectCode: 'NOPE-000', requestedProject: null })).toEqual({ kind: 'invalid-project', code: 'NOPE-000', source: 'requested' });
  });

  it('opens a valid invitation as a standalone board when there is no workspace', () => {
    const v = view({ requestedProjectCode: 'OLD-333', requestedProject: STRAY });
    expect(v).toMatchObject({ kind: 'board', workspace: null, active: STRAY, offerLink: null });
  });

  it('beats a different board that was open before', () => {
    const v = inWorkspace({ requestedProjectCode: 'PRO-222', requestedProject: PRO, storedActiveCode: 'GIS-111' });
    expect(v.kind === 'board' && v.active).toEqual(PRO);
  });

  it('offers to add an invitation that is not in the workspace, and does not offer for one that is', () => {
    expect(inWorkspace({ requestedProjectCode: 'OLD-333', requestedProject: STRAY })).toMatchObject({ offerLink: STRAY });
    expect(inWorkspace({ requestedProjectCode: 'GIS-111', requestedProject: GIS })).toMatchObject({ offerLink: null });
  });

  it('does not offer anything while the workspace boards are still loading', () => {
    const v = view({ storedWorkspaceCode: WS.workspaceCode, workspace: WS, workspaceProjects: undefined, requestedProjectCode: 'OLD-333', requestedProject: STRAY });
    expect(v).toMatchObject({ kind: 'board', offerLink: null });
  });

  it('opens the invitation on its own when the saved workspace code turns out to be invalid', () => {
    const v = view({ storedWorkspaceCode: 'WS-NOPE', workspace: null, requestedProjectCode: 'OLD-333', requestedProject: STRAY });
    expect(v).toMatchObject({ kind: 'board', workspace: null, active: STRAY, offerLink: null });
  });
});

describe('a single board saved from before workspaces existed', () => {
  it('waits, then opens it standalone', () => {
    expect(view({ storedActiveCode: 'OLD-333' })).toEqual({ kind: 'loading', what: 'board' });
    expect(view({ storedActiveCode: 'OLD-333', storedActiveProject: STRAY })).toMatchObject({ kind: 'board', workspace: null, active: STRAY });
  });

  it('reports a saved code that no longer exists, rather than creating a board for it', () => {
    expect(view({ storedActiveCode: 'PRV-ABC123', storedActiveProject: null })).toEqual({ kind: 'invalid-project', code: 'PRV-ABC123', source: 'saved' });
  });
});

describe('a workspace that was just created', () => {
  it('shows its code first, once the workspace has loaded', () => {
    const v = view({ storedWorkspaceCode: WS.workspaceCode, workspace: WS, workspaceProjects: [], justCreatedWorkspaceCode: WS.workspaceCode });
    expect(v).toEqual({ kind: 'workspace-created', workspace: WS });
  });

  it('does not show it before the workspace is known, and moves on after it is acknowledged', () => {
    expect(view({ storedWorkspaceCode: WS.workspaceCode, justCreatedWorkspaceCode: WS.workspaceCode })).toEqual({ kind: 'loading', what: 'workspace' });
    expect(view({ storedWorkspaceCode: WS.workspaceCode, workspace: WS, workspaceProjects: [] })).toEqual({ kind: 'empty-workspace', workspace: WS });
  });
});

describe('the rule behind the fix: nothing is ever created from a lookup result', () => {
  it('every combination of loading, missing and found maps to a view that only reads', () => {
    const results = [undefined, null, 'found'] as const;
    const lists: Lookup<Project[]>[] = [undefined, null, [], [GIS]];
    const kinds = new Set<string>();
    for (const sw of [null, WS.workspaceCode])
      for (const ws of results)
        for (const list of lists)
          for (const req of [null, 'GIS-111'])
            for (const rp of results)
              for (const act of [null, 'GIS-111', 'OLD-333'])
                for (const ap of results) {
                  const v = derivePortalView({
                    storedWorkspaceCode: sw,
                    workspace: ws === 'found' ? WS : ws,
                    workspaceProjects: list,
                    requestedProjectCode: req,
                    requestedProject: rp === 'found' ? GIS : rp,
                    storedActiveCode: act,
                    storedActiveProject: ap === 'found' ? STRAY : ap,
                    justCreatedWorkspaceCode: null,
                  });
                  kinds.add(v.kind);
                }
    // A view is only ever one of these. None of them is a "provision a board" step.
    expect([...kinds].sort()).toEqual(['board', 'empty-workspace', 'invalid-project', 'invalid-workspace', 'loading', 'onboarding']);
  });
});

describe('needsStoredActiveLookup', () => {
  it('is false with nothing saved, and when an invitation is in play', () => {
    expect(needsStoredActiveLookup({ storedWorkspaceCode: null, workspaceProjects: undefined, storedActiveCode: null, requestedProjectCode: null })).toBe(false);
    expect(needsStoredActiveLookup({ storedWorkspaceCode: null, workspaceProjects: undefined, storedActiveCode: 'GIS-111', requestedProjectCode: 'PRO-222' })).toBe(false);
  });

  it('is true for a standalone saved board', () => {
    expect(needsStoredActiveLookup({ storedWorkspaceCode: null, workspaceProjects: undefined, storedActiveCode: 'OLD-333', requestedProjectCode: null })).toBe(true);
  });

  it('in a workspace, is true only once the list is known and does not contain the saved board', () => {
    const args = { storedWorkspaceCode: WS.workspaceCode, storedActiveCode: 'OLD-333', requestedProjectCode: null };
    expect(needsStoredActiveLookup({ ...args, workspaceProjects: undefined })).toBe(false);
    expect(needsStoredActiveLookup({ ...args, workspaceProjects: [GIS, PRO] })).toBe(true);
    expect(needsStoredActiveLookup({ ...args, storedActiveCode: 'gis-111', workspaceProjects: [GIS, PRO] })).toBe(false);
  });
});
