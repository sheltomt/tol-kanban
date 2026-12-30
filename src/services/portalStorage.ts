// What this browser remembers about the shared workspace portal.
//
// Only three things live in localStorage: the workspace code (a bearer secret, see convex/workspaces.ts), the
// board that was open last, and the older list of saved board codes from before workspaces existed.
// The workspace code is never read from or written to the URL.
//
// Every function takes the storage as an argument so tests can pass a fake, and every function survives a
// browser that blocks storage (private modes, strict settings) by behaving as if it were empty.

export const STORAGE_KEYS = {
  workspaceCode: 'mykanban_workspace_code',
  activeProjectCode: 'mykanban_active_collab_code',
  legacySavedCodes: 'mykanban_saved_room_codes',
} as const;

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase();
}

function read(storage: StorageLike, key: string): string | null {
  try {
    const value = storage.getItem(key);
    return value && value.trim() ? value : null;
  } catch {
    return null;
  }
}

function write(storage: StorageLike, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    /* storage is blocked or full: the app still works for this visit, it just will not remember */
  }
}

function remove(storage: StorageLike, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    /* see write() */
  }
}

export function readWorkspaceCode(storage: StorageLike): string | null {
  const raw = read(storage, STORAGE_KEYS.workspaceCode);
  return raw ? normalizeCode(raw) : null;
}

export function writeWorkspaceCode(storage: StorageLike, code: string): void {
  write(storage, STORAGE_KEYS.workspaceCode, normalizeCode(code));
}

export function clearWorkspaceCode(storage: StorageLike): void {
  remove(storage, STORAGE_KEYS.workspaceCode);
}

export function readActiveProjectCode(storage: StorageLike): string | null {
  const raw = read(storage, STORAGE_KEYS.activeProjectCode);
  return raw ? normalizeCode(raw) : null;
}

export function writeActiveProjectCode(storage: StorageLike, code: string): void {
  write(storage, STORAGE_KEYS.activeProjectCode, normalizeCode(code));
}

export function clearActiveProjectCode(storage: StorageLike): void {
  remove(storage, STORAGE_KEYS.activeProjectCode);
}

// Board codes saved by earlier versions of the app. Returned as stored: nothing is added here, because the old
// code silently added a random private code on first visit, and that is the behaviour being removed.
export function readLegacySavedCodes(storage: StorageLike): string[] {
  const raw = read(storage, STORAGE_KEYS.legacySavedCodes);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const codes = parsed.filter((c): c is string => typeof c === 'string').map(normalizeCode).filter(Boolean);
    return Array.from(new Set(codes));
  } catch {
    return [];
  }
}

export function writeLegacySavedCodes(storage: StorageLike, codes: string[]): void {
  write(storage, STORAGE_KEYS.legacySavedCodes, JSON.stringify(Array.from(new Set(codes.map(normalizeCode)))));
}

// A board invitation link: /?room=CODE (older links used ?code=CODE). Blank values count as absent.
export function readUrlProjectCode(search: string): string | null {
  const params = new URLSearchParams(search);
  const raw = params.get('room') ?? params.get('code');
  if (!raw) return null;
  const code = normalizeCode(raw);
  return code || null;
}

// After an invitation has been used, drop it from the address bar so a refresh keeps whichever board the person
// switched to, instead of jumping back to the invitation.
export function removeProjectCodeFromUrl(win: Pick<Window, 'location' | 'history'>): void {
  try {
    const url = new URL(win.location.href);
    if (!url.searchParams.has('room') && !url.searchParams.has('code')) return;
    url.searchParams.delete('room');
    url.searchParams.delete('code');
    win.history.replaceState(win.history.state, '', url.pathname + url.search + url.hash);
  } catch {
    /* an unusual environment (no history API): leave the URL alone */
  }
}
