import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import type { Project } from '../types/kanban';
import type { CreateWorkspaceOutcome, JoinWorkspaceResult, LinkOutcome } from '../services/useWorkspacePortal';
import { describeCreateWorkspaceFailure, describeJoinFailure, describeLinkOutcome } from '../services/portalMessages';

// Two small forms used both on the "empty workspace" screen and inside the workspace modal.

const inputClass =
  'flex-1 min-w-0 bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-600';
const buttonClass =
  'px-3 py-1.5 bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100 font-medium rounded transition border border-zinc-300 dark:border-zinc-700 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none disabled:opacity-60';

interface AddBoardFormProps {
  idPrefix: string;
  onLink: (projectCode: string) => Promise<LinkOutcome>;
}

/** Add a board that already exists by typing its own code. Needs the workspace to be open. */
export const AddExistingBoardForm: React.FC<AddBoardFormProps> = ({ idPrefix, onLink }) => {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const outcome = describeLinkOutcome(await onLink(code));
    setBusy(false);
    setResult(outcome);
    if (outcome.ok) setCode('');
  };

  return (
    <form onSubmit={submit} className="space-y-1.5">
      <label htmlFor={`${idPrefix}-board-code`} className="block font-medium text-xs text-zinc-800 dark:text-zinc-200">
        Add an existing board by its code
      </label>
      <div className="flex gap-2">
        <input
          id={`${idPrefix}-board-code`}
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          autoComplete="off"
          spellCheck={false}
          maxLength={64}
          placeholder="e.g. KAN-842"
          aria-describedby={`${idPrefix}-board-result`}
          className={`${inputClass} font-mono uppercase`}
        />
        <button type="submit" disabled={busy} className={buttonClass}>
          {busy ? 'Adding\u2026' : 'Add board'}
        </button>
      </div>
      <p
        id={`${idPrefix}-board-result`}
        role={result && !result.ok ? 'alert' : 'status'}
        className={`text-[11px] min-h-4 ${result && !result.ok ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}
      >
        {result ? result.text : ''}
      </p>
    </form>
  );
};

interface SavedBoardsProps {
  boards: Project[];
  onLink: (projectCode: string) => Promise<LinkOutcome>;
}

/** Boards this browser already knows from before workspaces existed, each with a one-click add. */
interface EntryFormsProps {
  idPrefix: string;
  onJoin: (code: string) => Promise<JoinWorkspaceResult>;
  onCreate: (title: string) => Promise<CreateWorkspaceOutcome>;
  /** Larger text for the full-page first-visit screen. */
  large?: boolean;
}

/**
 * The two ways into a workspace: enter its code, or create one. Used on the first-visit screen and inside the
 * board modal for browsers that already have boards but no workspace yet.
 */
export const WorkspaceEntryForms: React.FC<EntryFormsProps> = ({ idPrefix, onJoin, onCreate, large }) => {
  const [code, setCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [title, setTitle] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const input = `w-full bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded px-3 ${large ? 'py-2 text-sm' : 'py-1.5 text-xs'} text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-600`;
  const primary = `px-4 py-2 bg-blue-700 hover:bg-blue-600 text-white ${large ? 'text-sm' : 'text-xs'} font-medium rounded transition focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-600 focus-visible:outline-none disabled:opacity-60`;
  const label = `block ${large ? 'text-xs' : 'text-[11px]'} font-medium`;
  const errorClass = 'text-xs text-red-700 dark:text-red-400 min-h-4';

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoining(true);
    setJoinError(null);
    const res = await onJoin(code);
    setJoining(false);
    if (!res.ok) setJoinError(describeJoinFailure(res.reason));
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    const res = await onCreate(title);
    setCreating(false);
    if (!res.ok) setCreateError(describeCreateWorkspaceFailure(res.reason));
  };

  return (
    <div className="space-y-4">
      <form onSubmit={join} className="space-y-2" noValidate>
        <label htmlFor={`${idPrefix}-ws-code`} className={label}>
          Workspace code
        </label>
        <input
          id={`${idPrefix}-ws-code`}
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          autoComplete="off"
          spellCheck={false}
          maxLength={64}
          placeholder="WS-XXXX-XXXX-XXXX"
          aria-describedby={`${idPrefix}-ws-code-error`}
          aria-invalid={joinError ? true : undefined}
          className={`${input} font-mono uppercase`}
        />
        <p id={`${idPrefix}-ws-code-error`} role="alert" className={errorClass}>
          {joinError ?? ''}
        </p>
        <button type="submit" disabled={joining} className={primary}>
          {joining ? 'Checking\u2026' : 'Open workspace'}
        </button>
      </form>

      <hr className="border-zinc-200 dark:border-zinc-800" />

      <form onSubmit={create} className="space-y-2" noValidate>
        <label htmlFor={`${idPrefix}-ws-title`} className={label}>
          Or create a new workspace
        </label>
        <input
          id={`${idPrefix}-ws-title`}
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
          placeholder="Workspace name"
          aria-describedby={`${idPrefix}-ws-title-error`}
          aria-invalid={createError ? true : undefined}
          className={input}
        />
        <p id={`${idPrefix}-ws-title-error`} role="alert" className={errorClass}>
          {createError ?? ''}
        </p>
        <button type="submit" disabled={creating} className={`${buttonClass} ${large ? 'px-4 py-2 text-sm' : 'text-xs'}`}>
          {creating ? 'Creating\u2026' : 'Create workspace'}
        </button>
      </form>
    </div>
  );
};

interface LinkOfferProps {
  board: Project;
  workspaceTitle: string;
  onAdd: () => Promise<LinkOutcome>;
  onDismiss: () => void;
}

/**
 * Shown when a board is open that is not in the workspace, for example from an invitation link. It only asks.
 * Nothing is added until the person presses the button.
 */
export const LinkOfferBanner: React.FC<LinkOfferProps> = ({ board, workspaceTitle, onAdd, onDismiss }) => {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const add = async () => {
    setBusy(true);
    const outcome = describeLinkOutcome(await onAdd());
    setBusy(false);
    setResult(outcome);
  };

  return (
    <section
      aria-label="Add this board to your workspace"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 bg-blue-50 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-900 text-xs text-zinc-900 dark:text-zinc-100"
    >
      <p className="flex-1 min-w-48">
        <strong>{board.title}</strong> is not in your workspace <strong>{workspaceTitle}</strong>. Add it so it shows up in every browser?
      </p>
      <div className="flex items-center gap-2">
        <button type="button" onClick={add} disabled={busy} className={`${buttonClass} bg-blue-700 text-white hover:bg-blue-600 border-blue-700`}>
          {busy ? 'Adding\u2026' : 'Add to workspace'}
        </button>
        <button type="button" onClick={onDismiss} className={buttonClass}>
          Not now
        </button>
      </div>
      <p role={result && !result.ok ? 'alert' : 'status'} className={`basis-full text-[11px] min-h-0 ${result && !result.ok ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
        {result ? result.text : ''}
      </p>
    </section>
  );
};

export const SavedBoardsList: React.FC<SavedBoardsProps> = ({ boards, onLink }) => {
  const [messages, setMessages] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [busyCode, setBusyCode] = useState<string | null>(null);
  if (boards.length === 0) return null;

  const add = async (board: Project) => {
    setBusyCode(board.collabCode);
    const outcome = describeLinkOutcome(await onLink(board.collabCode));
    setBusyCode(null);
    setMessages((m) => ({ ...m, [board.collabCode]: outcome }));
  };

  return (
    <section aria-labelledby="saved-boards-heading" className="space-y-1.5">
      <h3 id="saved-boards-heading" className="font-medium text-xs text-zinc-800 dark:text-zinc-200">
        Boards saved in this browser
      </h3>
      <p className="text-[11px] text-zinc-600 dark:text-zinc-400">These are not in the workspace yet.</p>
      <ul className="space-y-1.5">
        {boards.map((b) => (
          <li key={b.collabCode} className="flex items-center justify-between gap-2 p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
            <div className="min-w-0">
              <span className="block text-xs font-medium truncate text-zinc-900 dark:text-zinc-100">{b.title}</span>
              <span className="block text-[10px] font-mono text-zinc-500 dark:text-zinc-400">{b.collabCode}</span>
              {messages[b.collabCode] && (
                <span role={messages[b.collabCode].ok ? 'status' : 'alert'} className={`block text-[11px] ${messages[b.collabCode].ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                  {messages[b.collabCode].text}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => add(b)}
              disabled={busyCode === b.collabCode}
              aria-label={`Add ${b.title} to this workspace`}
              className={`${buttonClass} flex items-center gap-1 shrink-0`}
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              <span>Add</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};
