import { describe, expect, it } from 'vitest';
import {
  STORAGE_KEYS,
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
} from './portalStorage';
import { fakeStorage, fakeWindow } from '../test/fakeBackend';

describe('workspace and board codes in storage', () => {
  it('is empty on a clean browser, and does not invent a code', () => {
    const s = fakeStorage();
    expect(readWorkspaceCode(s)).toBeNull();
    expect(readActiveProjectCode(s)).toBeNull();
    expect(readLegacySavedCodes(s)).toEqual([]);
    expect(s.data.size).toBe(0);
  });

  it('saves a workspace code normalized, and clears it', () => {
    const s = fakeStorage();
    writeWorkspaceCode(s, '  ws-abcd-efgh-jklm ');
    expect(s.data.get(STORAGE_KEYS.workspaceCode)).toBe('WS-ABCD-EFGH-JKLM');
    expect(readWorkspaceCode(s)).toBe('WS-ABCD-EFGH-JKLM');
    clearWorkspaceCode(s);
    expect(readWorkspaceCode(s)).toBeNull();
  });

  it('saves and clears the open board separately from the workspace', () => {
    const s = fakeStorage();
    writeWorkspaceCode(s, 'WS-TEST');
    writeActiveProjectCode(s, 'gis-111');
    expect(readActiveProjectCode(s)).toBe('GIS-111');
    clearActiveProjectCode(s);
    expect(readActiveProjectCode(s)).toBeNull();
    expect(readWorkspaceCode(s)).toBe('WS-TEST');
  });

  it('treats blank stored values as absent', () => {
    const s = fakeStorage({ [STORAGE_KEYS.workspaceCode]: '   ', [STORAGE_KEYS.activeProjectCode]: '' });
    expect(readWorkspaceCode(s)).toBeNull();
    expect(readActiveProjectCode(s)).toBeNull();
  });

  it('keeps working, as if empty, when the browser blocks storage', () => {
    const s = fakeStorage({}, true);
    expect(readWorkspaceCode(s)).toBeNull();
    expect(() => writeWorkspaceCode(s, 'WS-TEST')).not.toThrow();
    expect(() => clearWorkspaceCode(s)).not.toThrow();
    expect(readLegacySavedCodes(s)).toEqual([]);
    expect(() => writeLegacySavedCodes(s, ['A'])).not.toThrow();
  });
});

describe('boards saved by older versions', () => {
  it('reads the saved list as stored, de-duplicated and normalized, adding nothing', () => {
    const s = fakeStorage({ [STORAGE_KEYS.legacySavedCodes]: JSON.stringify(['gis-111', 'GIS-111', ' pro-222 ']) });
    expect(readLegacySavedCodes(s)).toEqual(['GIS-111', 'PRO-222']);
  });

  it('survives garbage: bad JSON, the wrong shape, non-string entries', () => {
    expect(readLegacySavedCodes(fakeStorage({ [STORAGE_KEYS.legacySavedCodes]: '{not json' }))).toEqual([]);
    expect(readLegacySavedCodes(fakeStorage({ [STORAGE_KEYS.legacySavedCodes]: '{"a":1}' }))).toEqual([]);
    expect(readLegacySavedCodes(fakeStorage({ [STORAGE_KEYS.legacySavedCodes]: JSON.stringify(['ok-1', 7, null, '']) }))).toEqual(['OK-1']);
  });

  it('round-trips a list', () => {
    const s = fakeStorage();
    writeLegacySavedCodes(s, ['a-1', 'A-1', 'b-2']);
    expect(readLegacySavedCodes(s)).toEqual(['A-1', 'B-2']);
  });
});

describe('invitation links', () => {
  it('reads ?room= and the older ?code=, normalized', () => {
    expect(readUrlProjectCode('?room=gis-111')).toBe('GIS-111');
    expect(readUrlProjectCode('?code= pro-222 ')).toBe('PRO-222');
    expect(readUrlProjectCode('?room=a&code=b')).toBe('A');
  });

  it('treats a missing or blank value as no invitation', () => {
    expect(readUrlProjectCode('')).toBeNull();
    expect(readUrlProjectCode('?room=')).toBeNull();
    expect(readUrlProjectCode('?room=%20%20')).toBeNull();
    expect(readUrlProjectCode('?other=1')).toBeNull();
  });

  it('never reads a workspace code from the address bar', () => {
    expect(readUrlProjectCode('?workspace=WS-TEST-AAAA-BBBB')).toBeNull();
    expect(readUrlProjectCode('?ws=WS-TEST-AAAA-BBBB&workspaceCode=WS-X')).toBeNull();
  });

  it('removes only the invitation from the address bar, keeping other parts', () => {
    const w = fakeWindow('https://kanban.test/app?room=GIS-111&view=list#top');
    removeProjectCodeFromUrl(w);
    expect(w.state.href).toBe('https://kanban.test/app?view=list#top');
    expect(w.state.replaced).toHaveLength(1);
  });

  it('does nothing when there is no invitation in the address', () => {
    const w = fakeWindow('https://kanban.test/?view=list');
    removeProjectCodeFromUrl(w);
    expect(w.state.replaced).toHaveLength(0);
  });
});

describe('normalizeCode', () => {
  it('trims and upper-cases', () => {
    expect(normalizeCode('  ws-a1  ')).toBe('WS-A1');
  });
});
