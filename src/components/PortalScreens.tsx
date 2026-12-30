import React, { useState } from 'react';
import { Check, Copy, FolderKanban, Loader2 } from 'lucide-react';
import type { WorkspacePortal } from '../services/useWorkspacePortal';
import type { WorkspaceInfo } from '../services/portalState';
import { describeCreateBoardFailure } from '../services/portalMessages';
import { AddExistingBoardForm, SavedBoardsList, WorkspaceEntryForms } from './WorkspaceBoardTools';

// Everything the app shows instead of a board: first visit, loading, a wrong code, an empty workspace.
// Each case says what is happening. None of them creates anything on its own.

const inputClass =
  'w-full bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-600';
const primaryButton =
  'px-4 py-2 bg-blue-700 hover:bg-blue-600 text-white text-sm font-medium rounded transition focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-600 focus-visible:outline-none disabled:opacity-60';
const secondaryButton =
  'px-4 py-2 bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100 text-sm font-medium rounded transition border border-zinc-300 dark:border-zinc-700 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none disabled:opacity-60';

const Frame: React.FC<{ title: string; intro?: React.ReactNode; children?: React.ReactNode }> = ({ title, intro, children }) => (
  <main
    id="portal-main"
    className="min-h-screen flex items-center justify-center p-4 bg-zinc-100/70 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
  >
    <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-lg p-6 space-y-5">
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 text-zinc-500 dark:text-zinc-400" aria-hidden="true">
          <FolderKanban className="w-4 h-4" />
        </div>
        <h1 className="text-lg font-semibold">{title}</h1>
        {intro && <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">{intro}</p>}
      </div>
      {children}
    </div>
  </main>
);

const ErrorLine: React.FC<{ id: string; text: string | null }> = ({ id, text }) => (
  <p id={id} role="alert" className="text-xs text-red-700 dark:text-red-400 min-h-4">
    {text ?? ''}
  </p>
);

// ---------------------------------------------------------------------------------------------------- onboarding

export const PortalOnboarding: React.FC<{ portal: WorkspacePortal }> = ({ portal }) => {
  const [boardCode, setBoardCode] = useState('');
  const [boardError, setBoardError] = useState<string | null>(null);

  const openBoard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!portal.openBoardByCode(boardCode)) setBoardError('Enter the board\u2019s code.');
  };

  return (
    <Frame
      title="Open your workspace"
      intro="Enter your workspace code once in this browser and your boards are here. If you do not have one yet, create a workspace below."
    >
      <WorkspaceEntryForms idPrefix="first" onJoin={portal.joinWorkspace} onCreate={portal.createWorkspace} large />

      <details className="text-xs">
        <summary className="cursor-pointer text-zinc-700 dark:text-zinc-300 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none rounded">
          I only have a code for one board
        </summary>
        <form onSubmit={openBoard} className="mt-2 space-y-2" noValidate>
          <label htmlFor="board-code" className="block font-medium">
            Board code
          </label>
          <input
            id="board-code"
            type="text"
            value={boardCode}
            onChange={(e) => setBoardCode(e.target.value.toUpperCase())}
            autoComplete="off"
            spellCheck={false}
            maxLength={64}
            placeholder="e.g. KAN-842"
            aria-describedby="board-code-error"
            className={`${inputClass} font-mono uppercase`}
          />
          <ErrorLine id="board-code-error" text={boardError} />
          <button type="submit" className={secondaryButton}>
            Open board
          </button>
        </form>
      </details>
    </Frame>
  );
};

// ---------------------------------------------------------------------------------------------- status screens

export const PortalLoading: React.FC<{ what: 'workspace' | 'boards' | 'board' }> = ({ what }) => {
  const text = what === 'workspace' ? 'Opening your workspace\u2026' : what === 'boards' ? 'Loading your boards\u2026' : 'Opening the board\u2026';
  return (
    <main id="portal-main" className="min-h-screen flex items-center justify-center bg-zinc-100/70 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300">
      <div role="status" aria-live="polite" className="flex items-center gap-2 text-sm">
        <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        <span>{text}</span>
      </div>
    </main>
  );
};

export const WorkspaceCreatedNotice: React.FC<{ workspace: WorkspaceInfo; onContinue: () => void }> = ({ workspace, onContinue }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(workspace.workspaceCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the code is on screen to copy by hand */
    }
  };
  return (
    <Frame
      title="Workspace created"
      intro={
        <>
          Save this code somewhere safe. Anyone who has it can open every board in <strong>{workspace.title}</strong>. Enter it once in each browser you use.
        </>
      }
    >
      <div className="flex items-center justify-between gap-3 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg p-3">
        <code aria-label="Workspace code" className="font-mono text-base font-bold tracking-wider break-all">
          {workspace.workspaceCode}
        </code>
        <button type="button" onClick={copy} className={`${secondaryButton} flex items-center gap-1.5 shrink-0`}>
          {copied ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <p role="status" className="sr-only">
        {copied ? 'Workspace code copied to the clipboard.' : ''}
      </p>
      <button type="button" onClick={onContinue} className={primaryButton}>
        Continue
      </button>
    </Frame>
  );
};

export const InvalidWorkspaceNotice: React.FC<{ code: string; onChange: () => void }> = ({ code, onChange }) => (
  <Frame
    title="That workspace code was not found"
    intro="The code saved in this browser does not match any workspace. Nothing was changed or created."
  >
    <p className="text-xs">
      Saved code: <code className="font-mono">{code}</code>
    </p>
    <button type="button" onClick={onChange} className={primaryButton}>
      Enter a different code
    </button>
  </Frame>
);

export const InvalidProjectNotice: React.FC<{ code: string; source: 'requested' | 'saved'; onBack: () => void }> = ({ code, source, onBack }) => (
  <Frame
    title="That board code was not found"
    intro="No board matches this code, so nothing was opened. Check the code or the invitation link. Nothing was created."
  >
    <p className="text-xs">
      Code: <code className="font-mono">{code}</code>
    </p>
    <button type="button" onClick={onBack} className={primaryButton}>
      {source === 'requested' ? 'Go back' : 'Start over'}
    </button>
  </Frame>
);

export const EmptyWorkspaceNotice: React.FC<{ workspace: WorkspaceInfo; portal: WorkspacePortal }> = ({ workspace, portal }) => {
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Give the board a name.');
      return;
    }
    setBusy(true);
    setError(null);
    const res = await portal.createProject(title.trim());
    setBusy(false);
    if (!res.ok) setError(describeCreateBoardFailure(res.reason));
  };

  return (
    <Frame
      title={workspace.title}
      intro="This workspace has no boards yet. Add one you already have, or create a new one."
    >
      <SavedBoardsList boards={portal.legacyBoards} onLink={portal.linkBoard} />
      <AddExistingBoardForm idPrefix="empty" onLink={portal.linkBoard} />

      <form onSubmit={create} className="space-y-2" noValidate>
        <label htmlFor="new-board-title" className="block text-xs font-medium">
          Or create a new board
        </label>
        <input
          id="new-board-title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Board name"
          aria-describedby="new-board-error"
          aria-invalid={error ? true : undefined}
          className={inputClass}
        />
        <ErrorLine id="new-board-error" text={error} />
        <button type="submit" disabled={busy} className={secondaryButton}>
          {busy ? 'Creating\u2026' : 'Create board'}
        </button>
      </form>

      <button type="button" onClick={portal.leaveWorkspace} className="text-xs underline text-zinc-600 dark:text-zinc-400 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none rounded">
        Use a different workspace
      </button>
    </Frame>
  );
};

// ------------------------------------------------------------------------------------------------------ chooser

/** Shows the right screen for every view except an open board, which the app renders itself. */
export const PortalScreen: React.FC<{ portal: WorkspacePortal }> = ({ portal }) => {
  const view = portal.view;
  switch (view.kind) {
    case 'onboarding':
      return <PortalOnboarding portal={portal} />;
    case 'loading':
      return <PortalLoading what={view.what} />;
    case 'workspace-created':
      return <WorkspaceCreatedNotice workspace={view.workspace} onContinue={portal.acknowledgeCreated} />;
    case 'invalid-workspace':
      return <InvalidWorkspaceNotice code={view.code} onChange={portal.leaveWorkspace} />;
    case 'invalid-project':
      return (
        <InvalidProjectNotice
          code={view.code}
          source={view.source}
          onBack={view.source === 'requested' ? portal.dismissRequest : portal.leaveWorkspace}
        />
      );
    case 'empty-workspace':
      return <EmptyWorkspaceNotice workspace={view.workspace} portal={portal} />;
    case 'board':
      return null;
  }
};
