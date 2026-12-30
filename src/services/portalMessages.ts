import type { CreateBoardOutcome, CreateWorkspaceOutcome, JoinWorkspaceResult, LinkOutcome } from './useWorkspacePortal';

// The words people see when a portal action does not go through. Kept apart from the components so each message
// can be tested, and so a wrong code is always explained rather than silently ignored.

export function describeJoinFailure(reason: Extract<JoinWorkspaceResult, { ok: false }>['reason']): string {
  switch (reason) {
    case 'empty':
      return 'Enter your workspace code.';
    case 'invalid':
      return 'That workspace code was not found. Check it and try again.';
    default:
      return 'Could not reach the server to check that code. Try again in a moment.';
  }
}

export function describeCreateWorkspaceFailure(reason: Extract<CreateWorkspaceOutcome, { ok: false }>['reason']): string {
  return reason === 'invalid_title'
    ? 'Give the workspace a name of 1 to 80 characters.'
    : 'Could not create the workspace. Try again in a moment.';
}

export function describeCreateBoardFailure(reason: Extract<CreateBoardOutcome, { ok: false }>['reason']): string {
  return reason === 'invalid_workspace'
    ? 'This browser\u2019s workspace code is no longer valid, so the board was not created.'
    : 'Could not create the board. Try again in a moment.';
}

export function describeLinkOutcome(o: LinkOutcome): { ok: boolean; text: string } {
  if (o.ok) {
    return { ok: true, text: o.alreadyLinked ? 'That board is already in this workspace.' : 'Board added to this workspace.' };
  }
  switch (o.reason) {
    case 'empty':
      return { ok: false, text: 'Enter the board\u2019s code.' };
    case 'invalid_project':
      return { ok: false, text: 'That board code was not found. Check it and try again.' };
    case 'linked_elsewhere':
      return { ok: false, text: 'That board already belongs to a different workspace, so it was not moved.' };
    case 'invalid_workspace':
    case 'no_workspace':
      return { ok: false, text: 'This browser\u2019s workspace code is not valid, so the board was not added.' };
    default:
      return { ok: false, text: 'Could not add the board. Try again in a moment.' };
  }
}
