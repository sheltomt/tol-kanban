// @vitest-environment jsdom
//
// What a person sees in each portal state: first visit, loading, wrong code, empty workspace, and the workspace
// section of the board modal. These check the words and the controls, not the styling.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  EmptyWorkspaceNotice,
  InvalidProjectNotice,
  InvalidWorkspaceNotice,
  PortalLoading,
  PortalOnboarding,
  PortalScreen,
  WorkspaceCreatedNotice,
} from './PortalScreens';
import { CollabModal } from './CollabModal';
import { LinkOfferBanner } from './WorkspaceBoardTools';
import type { WorkspacePortal } from '../services/useWorkspacePortal';
import type { Project, UserProfile } from '../types/kanban';

afterEach(() => cleanup());

const WS = { id: 'ws-1', title: 'The Other Layer', workspaceCode: 'WS-TEST-AAAA-BBBB' };
const proj = (collabCode: string, title: string): Project => ({ id: `id-${collabCode}`, title, collabCode, createdAt: 1, updatedAt: 1 });
const GIS = proj('GIS-111', 'GIS');
const PRO = proj('PRO-222', 'Prospector');

function makePortal(over: Partial<WorkspacePortal> = {}): WorkspacePortal {
  return {
    view: { kind: 'onboarding' },
    workspace: null,
    activeProject: null,
    projects: [],
    offerLink: null,
    legacyBoards: [],
    joinWorkspace: vi.fn(async () => ({ ok: true as const })),
    createWorkspace: vi.fn(async () => ({ ok: true as const, code: WS.workspaceCode })),
    acknowledgeCreated: vi.fn(),
    leaveWorkspace: vi.fn(),
    openBoardByCode: vi.fn(() => true),
    dismissRequest: vi.fn(),
    selectProject: vi.fn(),
    createProject: vi.fn(async () => ({ ok: true as const })),
    linkBoard: vi.fn(async () => ({ ok: true as const, alreadyLinked: false })),
    dismissLinkOffer: vi.fn(),
    forgetSavedBoard: vi.fn(),
    ...over,
  };
}

const type = (label: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));

describe('first visit', () => {
  it('has one main landmark, a heading, and labelled fields', () => {
    render(<PortalOnboarding portal={makePortal()} />);
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Open your workspace' })).toBeTruthy();
    expect(screen.getByLabelText('Workspace code')).toBeTruthy();
    expect(screen.getByLabelText('Or create a new workspace')).toBeTruthy();
  });

  it('opens a workspace with the typed code, upper-cased', async () => {
    const portal = makePortal();
    render(<PortalOnboarding portal={portal} />);
    type('Workspace code', 'ws-test-aaaa-bbbb');
    submit('Open workspace');
    await waitFor(() => expect(portal.joinWorkspace).toHaveBeenCalledWith('WS-TEST-AAAA-BBBB'));
  });

  it('says so, in an alert, when the code is wrong', async () => {
    const portal = makePortal({ joinWorkspace: vi.fn(async () => ({ ok: false as const, reason: 'invalid' as const })) });
    render(<PortalOnboarding portal={portal} />);
    type('Workspace code', 'WS-NOPE');
    submit('Open workspace');
    const alert = await screen.findByText('That workspace code was not found. Check it and try again.');
    expect(alert.getAttribute('role')).toBe('alert');
    expect((screen.getByLabelText('Workspace code') as HTMLInputElement).getAttribute('aria-invalid')).toBe('true');
  });

  it('asks for a code when the field is empty, and explains a server problem', async () => {
    const portal = makePortal({ joinWorkspace: vi.fn(async () => ({ ok: false as const, reason: 'empty' as const })) });
    render(<PortalOnboarding portal={portal} />);
    submit('Open workspace');
    expect(await screen.findByText('Enter your workspace code.')).toBeTruthy();

    cleanup();
    const down = makePortal({ joinWorkspace: vi.fn(async () => ({ ok: false as const, reason: 'error' as const })) });
    render(<PortalOnboarding portal={down} />);
    type('Workspace code', 'WS-X');
    submit('Open workspace');
    expect(await screen.findByText(/Could not reach the server/)).toBeTruthy();
  });

  it('creates a workspace from a name, and explains a bad name', async () => {
    const portal = makePortal();
    render(<PortalOnboarding portal={portal} />);
    type('Or create a new workspace', 'My Team');
    submit('Create workspace');
    await waitFor(() => expect(portal.createWorkspace).toHaveBeenCalledWith('My Team'));

    cleanup();
    const bad = makePortal({ createWorkspace: vi.fn(async () => ({ ok: false as const, reason: 'invalid_title' as const })) });
    render(<PortalOnboarding portal={bad} />);
    submit('Create workspace');
    expect(await screen.findByText('Give the workspace a name of 1 to 80 characters.')).toBeTruthy();
  });

  it('can open a single board by its code, and refuses a blank one', () => {
    const portal = makePortal();
    render(<PortalOnboarding portal={portal} />);
    type('Board code', 'gis-111');
    submit('Open board');
    expect(portal.openBoardByCode).toHaveBeenCalledWith('GIS-111');

    cleanup();
    const refuse = makePortal({ openBoardByCode: vi.fn(() => false) });
    render(<PortalOnboarding portal={refuse} />);
    submit('Open board');
    expect(screen.getByText('Enter the board\u2019s code.')).toBeTruthy();
  });
});

describe('status screens', () => {
  it('loading is announced politely and says what is loading', () => {
    render(<PortalLoading what="boards" />);
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('Loading your boards');
    expect(status.getAttribute('aria-live')).toBe('polite');
  });

  it('a new workspace shows its code, a warning to keep it, and a way to continue', () => {
    const onContinue = vi.fn();
    render(<WorkspaceCreatedNotice workspace={WS} onContinue={onContinue} />);
    expect(screen.getByLabelText('Workspace code').textContent).toBe(WS.workspaceCode);
    expect(screen.getByText(/Anyone who has it can open every board/)).toBeTruthy();
    submit('Continue');
    expect(onContinue).toHaveBeenCalled();
  });

  it('an invalid workspace code says nothing was created, and offers a way out', () => {
    const onChange = vi.fn();
    render(<InvalidWorkspaceNotice code="WS-GONE" onChange={onChange} />);
    expect(screen.getByRole('heading', { name: 'That workspace code was not found' })).toBeTruthy();
    expect(screen.getByText(/Nothing was changed or created/)).toBeTruthy();
    submit('Enter a different code');
    expect(onChange).toHaveBeenCalled();
  });

  it('an invalid board code says nothing was created, and goes back', () => {
    const onBack = vi.fn();
    render(<InvalidProjectNotice code="TYPO-999" source="requested" onBack={onBack} />);
    expect(screen.getByRole('heading', { name: 'That board code was not found' })).toBeTruthy();
    expect(screen.getByText(/Nothing was created/)).toBeTruthy();
    submit('Go back');
    expect(onBack).toHaveBeenCalled();
    cleanup();
    render(<InvalidProjectNotice code="PRV-OLD" source="saved" onBack={onBack} />);
    expect(screen.getByRole('button', { name: 'Start over' })).toBeTruthy();
  });

  it('an empty workspace lists saved boards to add, takes a code, and creates a board only on request', async () => {
    const portal = makePortal({ legacyBoards: [GIS, PRO], workspace: WS });
    render(<EmptyWorkspaceNotice workspace={WS} portal={portal} />);
    expect(screen.getByRole('heading', { level: 1, name: 'The Other Layer' })).toBeTruthy();
    expect(portal.createProject).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Add GIS to this workspace' }));
    await waitFor(() => expect(portal.linkBoard).toHaveBeenCalledWith('GIS-111'));
    expect(await screen.findByText('Board added to this workspace.')).toBeTruthy();

    type('Add an existing board by its code', 'pro-222');
    submit('Add board');
    await waitFor(() => expect(portal.linkBoard).toHaveBeenCalledWith('PRO-222'));

    type('Or create a new board', 'Fresh');
    submit('Create board');
    await waitFor(() => expect(portal.createProject).toHaveBeenCalledWith('Fresh'));
  });

  it('explains each way adding a board can fail', async () => {
    const cases: [Awaited<ReturnType<WorkspacePortal['linkBoard']>>, RegExp][] = [
      [{ ok: false, reason: 'invalid_project' }, /That board code was not found/],
      [{ ok: false, reason: 'linked_elsewhere' }, /already belongs to a different workspace, so it was not moved/],
      [{ ok: false, reason: 'invalid_workspace' }, /workspace code is not valid/],
      [{ ok: false, reason: 'error' }, /Could not add the board/],
      [{ ok: true, alreadyLinked: true }, /already in this workspace/],
    ];
    for (const [outcome, text] of cases) {
      cleanup();
      const portal = makePortal({ legacyBoards: [], linkBoard: vi.fn(async () => outcome) });
      render(<EmptyWorkspaceNotice workspace={WS} portal={portal} />);
      type('Add an existing board by its code', 'X-1');
      submit('Add board');
      expect(await screen.findByText(text)).toBeTruthy();
    }
  });

  it('PortalScreen shows the right screen for each view and nothing for a board', () => {
    const view = (v: WorkspacePortal['view']) => makePortal({ view: v });
    const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
    render(<PortalScreen portal={view({ kind: 'onboarding' })} />);
    expect(heading()).toBe('Open your workspace');
    cleanup();
    render(<PortalScreen portal={view({ kind: 'invalid-workspace', code: 'WS-X' })} />);
    expect(heading()).toBe('That workspace code was not found');
    cleanup();
    render(<PortalScreen portal={view({ kind: 'invalid-project', code: 'X', source: 'requested' })} />);
    expect(heading()).toBe('That board code was not found');
    cleanup();
    render(<PortalScreen portal={view({ kind: 'workspace-created', workspace: WS })} />);
    expect(heading()).toBe('Workspace created');
    cleanup();
    const { container } = render(<PortalScreen portal={view({ kind: 'board', workspace: null, projects: [GIS], active: GIS, offerLink: null })} />);
    expect(container.textContent).toBe('');
  });
});

describe('the add-this-board banner', () => {
  it('asks first, adds only on request, and can be dismissed', async () => {
    const onAdd = vi.fn(async () => ({ ok: true as const, alreadyLinked: false }));
    const onDismiss = vi.fn();
    render(<LinkOfferBanner board={GIS} workspaceTitle="The Other Layer" onAdd={onAdd} onDismiss={onDismiss} />);
    expect(screen.getByText(/is not in your workspace/)).toBeTruthy();
    expect(onAdd).not.toHaveBeenCalled();
    submit('Add to workspace');
    await waitFor(() => expect(onAdd).toHaveBeenCalled());
    expect(await screen.findByText('Board added to this workspace.')).toBeTruthy();
    submit('Not now');
    expect(onDismiss).toHaveBeenCalled();
  });
});

describe('the board modal', () => {
  const user: UserProfile = { id: 'u', name: 'Sam Lee', avatarColor: '#000', initials: 'SL' };
  const baseProps = {
    isOpen: true,
    onClose: vi.fn(),
    currentProject: GIS,
    projects: [GIS, PRO],
    user,
    onUpdateUser: vi.fn(),
    onJoinCode: vi.fn(() => true),
    onCreateProject: vi.fn(),
    onSelectProject: vi.fn(),
  };

  it('in a workspace, shows its name and code, the boards, and the ways to add a board', async () => {
    const onLinkBoard = vi.fn(async () => ({ ok: true as const, alreadyLinked: false }));
    const onLeaveWorkspace = vi.fn();
    render(<CollabModal {...baseProps} workspace={WS} savedBoards={[proj('OLD-333', 'Old board')]} onLinkBoard={onLinkBoard} onLeaveWorkspace={onLeaveWorkspace} />);
    expect(screen.getByRole('heading', { name: 'Workspace: The Other Layer' })).toBeTruthy();
    expect(screen.getByLabelText('Workspace code').textContent).toBe(WS.workspaceCode);
    expect(screen.getByText('BOARDS IN THIS WORKSPACE')).toBeTruthy();
    expect(screen.getByText('Boards saved in this browser')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add Old board to this workspace' }));
    await waitFor(() => expect(onLinkBoard).toHaveBeenCalledWith('OLD-333'));
    fireEvent.click(screen.getByRole('button', { name: 'Use a different workspace' }));
    expect(onLeaveWorkspace).toHaveBeenCalled();
  });

  it('without a workspace, a browser that already has boards can open or start one from here', async () => {
    const onJoin = vi.fn(async () => ({ ok: true as const }));
    const onCreate = vi.fn(async () => ({ ok: true as const, code: WS.workspaceCode }));
    render(<CollabModal {...baseProps} onJoinWorkspace={onJoin} onCreateWorkspace={onCreate} />);
    fireEvent.click(screen.getByRole('button', { name: /My Boards/ }));
    expect(screen.getByRole('heading', { name: 'Keep your boards together in a shared workspace' })).toBeTruthy();
    expect(screen.getByText(/Your boards and cards are not changed/)).toBeTruthy();

    type('Workspace code', 'ws-test-aaaa-bbbb');
    submit('Open workspace');
    await waitFor(() => expect(onJoin).toHaveBeenCalledWith('WS-TEST-AAAA-BBBB'));

    type('Or create a new workspace', 'My Team');
    submit('Create workspace');
    await waitFor(() => expect(onCreate).toHaveBeenCalledWith('My Team'));
  });

  it('inside a workspace it does not offer to start another one', () => {
    render(<CollabModal {...baseProps} workspace={WS} onLinkBoard={vi.fn()} onJoinWorkspace={vi.fn()} onCreateWorkspace={vi.fn()} />);
    expect(screen.queryByRole('heading', { name: 'Keep your boards together in a shared workspace' })).toBeNull();
  });

  it('shows no trash buttons for workspace boards', () => {
    render(<CollabModal {...baseProps} workspace={WS} onLinkBoard={vi.fn()} />);
    expect(screen.queryByTitle('Remove from saved boards')).toBeNull();
  });

  it('outside a workspace it is the old saved-boards list, with no workspace section', () => {
    render(<CollabModal {...baseProps} onLeaveProject={vi.fn()} />);
    expect(screen.queryByLabelText('Workspace code')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /My Boards/ }));
    expect(screen.getByText('YOUR SAVED BOARDS')).toBeTruthy();
    expect(screen.getByTitle('Remove from saved boards')).toBeTruthy();
  });
});
