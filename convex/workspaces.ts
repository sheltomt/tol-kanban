import { action, internalMutation, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { findProjectByCode, findWorkspaceByCode, normalizeCode } from "./codes";

// Shared workspace portal.
//
// SECURITY MODEL. This app has no user accounts. A workspaceCode is a bearer secret: anyone who holds it can list
// the boards linked to that workspace and receive each board's collabCode, which opens the board. Nothing here
// lists workspaces or projects without a valid workspaceCode. Linking a board needs BOTH codes, so holding a
// workspace code alone can never pull in a board that the caller cannot already open.

const TITLE_MAX = 80;
// 32 symbols (no I, O, 0, 1). 256 is a multiple of 32, so taking a random byte modulo 32 has no bias.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_ATTEMPTS = 5;

// WS-XXXX-XXXX-XXXX: 12 symbols from 32, about 60 bits.
export function generateWorkspaceCode(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]);
  return `WS-${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8, 12).join("")}`;
}

type ProjectSummary = {
  _id: Id<"projects">;
  title: string;
  description?: string;
  collabCode: string;
  createdAt: number;
  updatedAt: number;
};

export type CreateWorkspaceResult =
  | { ok: true; workspaceId: Id<"workspaces">; workspaceCode: string }
  | { ok: false; reason: "invalid_title" };

export type LinkResult =
  | { ok: true; alreadyLinked: boolean; project: ProjectSummary }
  | { ok: false; reason: "invalid_workspace" | "invalid_project" | "linked_elsewhere" };

export type UnlinkResult =
  | { ok: true; project: ProjectSummary }
  | { ok: false; reason: "invalid_workspace" | "invalid_project" | "not_linked" };

function summarize(p: {
  _id: Id<"projects">;
  title: string;
  description?: string;
  collabCode: string;
  createdAt: number;
  updatedAt: number;
}): ProjectSummary {
  return {
    _id: p._id,
    title: p.title,
    description: p.description,
    collabCode: p.collabCode,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

// Internal: stores a workspace under a code that the action generated. The unique-code check lives here, in the
// same transaction as the insert, so two creators can never end up with the same code.
export const insertWorkspace = internalMutation({
  args: { title: v.string(), workspaceCode: v.string() },
  handler: async (ctx, args) => {
    const workspaceCode = normalizeCode(args.workspaceCode);
    if (await findWorkspaceByCode(ctx, workspaceCode)) {
      return { ok: false as const, reason: "code_taken" as const };
    }
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", {
      title: args.title,
      workspaceCode,
      createdAt: now,
      updatedAt: now,
    });
    return { ok: true as const, workspaceId, workspaceCode };
  },
});

// An action, not a mutation: mutations get a seeded random generator, and a bearer secret should come from the
// platform's real random source. Callers cannot choose their own code, so every code is a strong one.
export const createWorkspace = action({
  args: { title: v.string() },
  handler: async (ctx, args): Promise<CreateWorkspaceResult> => {
    const title = args.title.trim();
    if (title.length === 0 || title.length > TITLE_MAX) return { ok: false, reason: "invalid_title" };
    for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
      const res = await ctx.runMutation(internal.workspaces.insertWorkspace, {
        title,
        workspaceCode: generateWorkspaceCode(),
      });
      if (res.ok) return { ok: true, workspaceId: res.workspaceId, workspaceCode: res.workspaceCode };
    }
    throw new Error("Could not generate a unique workspace code. Please try again.");
  },
});

// Resolve a workspace by code. null means "no such workspace", which is how a client tells a wrong code
// (null) from one that is still loading (undefined).
export const getWorkspace = query({
  args: { workspaceCode: v.string() },
  handler: async (ctx, args) => {
    const ws = await findWorkspaceByCode(ctx, args.workspaceCode);
    if (!ws) return null;
    return { id: ws._id, title: ws.title, workspaceCode: ws.workspaceCode, createdAt: ws.createdAt };
  },
});

// The boards linked to a workspace, oldest first. null for an unknown code. [] for a real but empty workspace.
export const listWorkspaceProjects = query({
  args: { workspaceCode: v.string() },
  handler: async (ctx, args): Promise<ProjectSummary[] | null> => {
    const ws = await findWorkspaceByCode(ctx, args.workspaceCode);
    if (!ws) return null;
    const projects = await ctx.db
      .query("projects")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", ws._id))
      .collect();
    return projects.map(summarize);
  },
});

// Attach an existing board to a workspace. Needs both codes. Sets projects.workspaceId and nothing else:
// the board, its columns and its tasks, and the project's own updatedAt, are not touched.
export const linkProject = mutation({
  args: { workspaceCode: v.string(), projectCode: v.string() },
  handler: async (ctx, args): Promise<LinkResult> => {
    // The workspace is checked first so a bad workspace code reveals nothing about which project codes exist.
    const ws = await findWorkspaceByCode(ctx, args.workspaceCode);
    if (!ws) return { ok: false, reason: "invalid_workspace" };
    const project = await findProjectByCode(ctx, args.projectCode);
    if (!project) return { ok: false, reason: "invalid_project" };
    if (project.workspaceId === ws._id) return { ok: true, alreadyLinked: true, project: summarize(project) };
    // Never move a board out of another workspace silently. Unlink it there first.
    if (project.workspaceId) return { ok: false, reason: "linked_elsewhere" };
    await ctx.db.patch(project._id, { workspaceId: ws._id });
    return { ok: true, alreadyLinked: false, project: summarize(project) };
  },
});

// The reverse of linkProject, for the migration rollback. Removes the workspaceId field, which puts the
// project back exactly as it was before it was linked.
export const unlinkProject = mutation({
  args: { workspaceCode: v.string(), projectCode: v.string() },
  handler: async (ctx, args): Promise<UnlinkResult> => {
    const ws = await findWorkspaceByCode(ctx, args.workspaceCode);
    if (!ws) return { ok: false, reason: "invalid_workspace" };
    const project = await findProjectByCode(ctx, args.projectCode);
    if (!project) return { ok: false, reason: "invalid_project" };
    if (project.workspaceId !== ws._id) return { ok: false, reason: "not_linked" };
    await ctx.db.patch(project._id, { workspaceId: undefined });
    return { ok: true, project: summarize(project) };
  },
});
