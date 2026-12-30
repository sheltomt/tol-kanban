import type { QueryCtx } from "./_generated/server";

// Shared helpers for the two kinds of bearer code: a project's collabCode and a workspace's workspaceCode.
// This file registers no Convex functions. It only holds code that projects.ts and workspaces.ts both need.

// Longest code the app will look up. Anything longer cannot be a real code, so it never reaches the index.
export const MAX_CODE_LENGTH = 64;

export function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase();
}

function isLookupable(code: string): boolean {
  return code.length > 0 && code.length <= MAX_CODE_LENGTH;
}

export async function findProjectByCode(ctx: QueryCtx, raw: string) {
  const code = normalizeCode(raw);
  if (!isLookupable(code)) return null;
  return await ctx.db
    .query("projects")
    .withIndex("by_collabCode", (q) => q.eq("collabCode", code))
    .first();
}

export async function findWorkspaceByCode(ctx: QueryCtx, raw: string) {
  const code = normalizeCode(raw);
  if (!isLookupable(code)) return null;
  return await ctx.db
    .query("workspaces")
    .withIndex("by_workspaceCode", (q) => q.eq("workspaceCode", code))
    .first();
}
