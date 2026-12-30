// @vitest-environment edge-runtime
//
// Backend tests for the shared workspace portal. They run the real Convex functions against convex-test's
// in-memory emulation (schema validation and indexes included). Nothing here talks to a deployment.
//
// Codes in this file are made up for the tests. The repository is public, so never paste a real board or
// workspace code into a test, a doc or a PR.
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import schema from "../../convex/schema";
import { api, internal } from "../../convex/_generated/api";
import { generateWorkspaceCode } from "../../convex/workspaces";

const modules = import.meta.glob("../../convex/**/*.ts");
const newTest = () => convexTest(schema, modules);
type T = ReturnType<typeof newTest>;

// A board the way production has them: a project with no workspaceId, one board, columns and tasks.
async function seedLegacyBoard(t: T, title: string, collabCode: string) {
  return await t.run(async (ctx) => {
    const now = 1_700_000_000_000;
    const projectId = await ctx.db.insert("projects", { title, collabCode, createdAt: now, updatedAt: now });
    const boardId = await ctx.db.insert("boards", { projectId, title, createdAt: now, updatedAt: now });
    const todo = await ctx.db.insert("columns", { boardId, title: "To Do", order: 0 });
    const done = await ctx.db.insert("columns", { boardId, title: "Done", order: 1, wipLimit: 3 });
    await ctx.db.insert("tasks", {
      boardId, columnId: todo, title: `${title}: first card`, description: "keep me", priority: "high",
      storyPoints: 5, assignee: "Sam", tags: ["a", "b"], subtasks: [{ id: "s1", title: "sub", completed: true }],
      order: 0, createdAt: now, updatedAt: now + 1,
    });
    await ctx.db.insert("tasks", { boardId, columnId: done, title: `${title}: second card`, priority: "low", tags: [], order: 0, createdAt: now });
    return { projectId, boardId };
  });
}

async function newWorkspace(t: T, title = "Test Workspace") {
  const res = await t.action(api.workspaces.createWorkspace, { title });
  if (!res.ok) throw new Error("workspace creation failed in test setup");
  return res.workspaceCode;
}

// Everything that makes up a board's contents, so a test can prove linking changed none of it.
async function boardContents(t: T) {
  return await t.run(async (ctx) => ({
    boards: await ctx.db.query("boards").collect(),
    columns: await ctx.db.query("columns").collect(),
    tasks: await ctx.db.query("tasks").collect(),
  }));
}

afterEach(() => { vi.restoreAllMocks(); });

describe("workspace code generation", () => {
  it("makes WS-XXXX-XXXX-XXXX codes from the unambiguous alphabet, never repeating", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const code = generateWorkspaceCode();
      expect(code).toMatch(/^WS-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
      seen.add(code);
    }
    expect(seen.size).toBe(2000);
  });
});

describe("createWorkspace", () => {
  it("creates a workspace and returns its code", async () => {
    const t = newTest();
    const res = await t.action(api.workspaces.createWorkspace, { title: "  The Other Layer  " });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.workspaceCode).toMatch(/^WS-/);
    const rows = await t.run((ctx) => ctx.db.query("workspaces").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toBe("The Other Layer");
    expect(rows[0].workspaceCode).toBe(res.workspaceCode);
    expect(rows[0].createdAt).toBe(rows[0].updatedAt);
  });

  it("gives two workspaces two different codes", async () => {
    const t = newTest();
    expect(await newWorkspace(t, "A")).not.toBe(await newWorkspace(t, "B"));
  });

  it("rejects a blank or over-long title and stores nothing", async () => {
    const t = newTest();
    for (const title of ["", "   ", "x".repeat(81)]) {
      const res = await t.action(api.workspaces.createWorkspace, { title });
      expect(res).toEqual({ ok: false, reason: "invalid_title" });
    }
    expect(await t.run((ctx) => ctx.db.query("workspaces").collect())).toHaveLength(0);
  });

  it("will not store a second workspace under an existing code", async () => {
    const t = newTest();
    const code = await newWorkspace(t);
    const dup = await t.mutation(internal.workspaces.insertWorkspace, { title: "Copycat", workspaceCode: code });
    expect(dup).toEqual({ ok: false, reason: "code_taken" });
    // The check ignores case and surrounding spaces, so a differently typed copy is still a duplicate.
    const dup2 = await t.mutation(internal.workspaces.insertWorkspace, { title: "Copycat", workspaceCode: `  ${code.toLowerCase()} ` });
    expect(dup2).toEqual({ ok: false, reason: "code_taken" });
    expect(await t.run((ctx) => ctx.db.query("workspaces").collect())).toHaveLength(1);
  });

  it("generates a fresh code when the first one collides", async () => {
    const t = newTest();
    // Force the first generated code to be WS-AAAA-AAAA-AAAA, and occupy it already.
    vi.spyOn(crypto, "getRandomValues").mockImplementationOnce(<A extends ArrayBufferView | null>(a: A): A => {
      if (a) new Uint8Array(a.buffer, a.byteOffset, a.byteLength).fill(0);
      return a;
    });
    await t.run((ctx) => ctx.db.insert("workspaces", { title: "Taken", workspaceCode: "WS-AAAA-AAAA-AAAA", createdAt: 1, updatedAt: 1 }));
    const res = await t.action(api.workspaces.createWorkspace, { title: "Second" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.workspaceCode).not.toBe("WS-AAAA-AAAA-AAAA");
    expect(await t.run((ctx) => ctx.db.query("workspaces").collect())).toHaveLength(2);
  });
});

describe("getWorkspace (resolve by code)", () => {
  it("resolves a real code, ignoring case and spaces", async () => {
    const t = newTest();
    const code = await newWorkspace(t, "Resolve Me");
    for (const typed of [code, code.toLowerCase(), `  ${code}  `]) {
      const ws = await t.query(api.workspaces.getWorkspace, { workspaceCode: typed });
      expect(ws).toMatchObject({ title: "Resolve Me", workspaceCode: code });
    }
  });

  it("returns null for unknown, blank and absurdly long codes", async () => {
    const t = newTest();
    await newWorkspace(t);
    for (const bad of ["WS-NOPE-NOPE-NOPE", "", "   ", "A".repeat(500)]) {
      expect(await t.query(api.workspaces.getWorkspace, { workspaceCode: bad })).toBeNull();
    }
  });

  it("does not accept a board code as a workspace code", async () => {
    const t = newTest();
    await seedLegacyBoard(t, "GIS", "GIS-111");
    expect(await t.query(api.workspaces.getWorkspace, { workspaceCode: "GIS-111" })).toBeNull();
  });
});

describe("linkProject", () => {
  it("links an existing board when given both codes, and lists it", async () => {
    const t = newTest();
    const code = await newWorkspace(t);
    await seedLegacyBoard(t, "GIS", "GIS-111");
    const res = await t.mutation(api.workspaces.linkProject, { workspaceCode: code, projectCode: "GIS-111" });
    expect(res).toMatchObject({ ok: true, alreadyLinked: false, project: { title: "GIS", collabCode: "GIS-111" } });
    const list = await t.query(api.workspaces.listWorkspaceProjects, { workspaceCode: code });
    expect(list?.map((p) => p.collabCode)).toEqual(["GIS-111"]);
  });

  it("accepts codes typed in any case with stray spaces", async () => {
    const t = newTest();
    const code = await newWorkspace(t);
    await seedLegacyBoard(t, "GIS", "GIS-111");
    const res = await t.mutation(api.workspaces.linkProject, { workspaceCode: ` ${code.toLowerCase()} `, projectCode: " gis-111 " });
    expect(res.ok).toBe(true);
  });

  it("rejects an unknown workspace code and links nothing", async () => {
    const t = newTest();
    await seedLegacyBoard(t, "GIS", "GIS-111");
    const res = await t.mutation(api.workspaces.linkProject, { workspaceCode: "WS-NOPE-NOPE-NOPE", projectCode: "GIS-111" });
    expect(res).toEqual({ ok: false, reason: "invalid_workspace" });
    const proj = await t.run((ctx) => ctx.db.query("projects").first());
    expect(proj?.workspaceId).toBeUndefined();
  });

  it("rejects an unknown project code", async () => {
    const t = newTest();
    const code = await newWorkspace(t);
    const res = await t.mutation(api.workspaces.linkProject, { workspaceCode: code, projectCode: "NOT-REAL" });
    expect(res).toEqual({ ok: false, reason: "invalid_project" });
  });

  it("does not reveal which project codes exist to someone with a bad workspace code", async () => {
    const t = newTest();
    await seedLegacyBoard(t, "GIS", "GIS-111");
    const real = await t.mutation(api.workspaces.linkProject, { workspaceCode: "WS-NOPE-NOPE-NOPE", projectCode: "GIS-111" });
    const fake = await t.mutation(api.workspaces.linkProject, { workspaceCode: "WS-NOPE-NOPE-NOPE", projectCode: "ZZZ-999" });
    expect(real).toEqual(fake);
  });

  it("a workspace code alone cannot pull in a board it cannot name", async () => {
    const t = newTest();
    const code = await newWorkspace(t);
    await seedLegacyBoard(t, "Secret", "SEC-777");
    for (const guess of ["", "SEC", "SEC-77", "sec 777"]) {
      const res = await t.mutation(api.workspaces.linkProject, { workspaceCode: code, projectCode: guess });
      expect(res.ok).toBe(false);
    }
    expect(await t.query(api.workspaces.listWorkspaceProjects, { workspaceCode: code })).toEqual([]);
  });

  it("is idempotent: linking twice leaves one membership", async () => {
    const t = newTest();
    const code = await newWorkspace(t);
    await seedLegacyBoard(t, "GIS", "GIS-111");
    await t.mutation(api.workspaces.linkProject, { workspaceCode: code, projectCode: "GIS-111" });
    const again = await t.mutation(api.workspaces.linkProject, { workspaceCode: code, projectCode: "GIS-111" });
    expect(again).toMatchObject({ ok: true, alreadyLinked: true });
    expect(await t.query(api.workspaces.listWorkspaceProjects, { workspaceCode: code })).toHaveLength(1);
  });

  it("will not move a board out of another workspace", async () => {
    const t = newTest();
    const a = await newWorkspace(t, "A");
    const b = await newWorkspace(t, "B");
    await seedLegacyBoard(t, "GIS", "GIS-111");
    await t.mutation(api.workspaces.linkProject, { workspaceCode: a, projectCode: "GIS-111" });
    const res = await t.mutation(api.workspaces.linkProject, { workspaceCode: b, projectCode: "GIS-111" });
    expect(res).toEqual({ ok: false, reason: "linked_elsewhere" });
    expect(await t.query(api.workspaces.listWorkspaceProjects, { workspaceCode: a })).toHaveLength(1);
    expect(await t.query(api.workspaces.listWorkspaceProjects, { workspaceCode: b })).toEqual([]);
  });

  it("changes only projects.workspaceId: boards, columns, tasks and the project's updatedAt stay identical", async () => {
    const t = newTest();
    const code = await newWorkspace(t);
    const gis = await seedLegacyBoard(t, "GIS", "GIS-111");
    await seedLegacyBoard(t, "Prospector", "PRO-222");
    const contentsBefore = await boardContents(t);
    const projectBefore = await t.run((ctx) => ctx.db.get(gis.projectId));

    await t.mutation(api.workspaces.linkProject, { workspaceCode: code, projectCode: "GIS-111" });
    await t.mutation(api.workspaces.linkProject, { workspaceCode: code, projectCode: "PRO-222" });

    expect(await boardContents(t)).toEqual(contentsBefore);
    const projectAfter = await t.run((ctx) => ctx.db.get(gis.projectId));
    const { workspaceId, ...rest } = projectAfter!;
    expect(workspaceId).toBeDefined();
    expect(rest).toEqual(projectBefore);
  });
});

describe("unlinkProject (the migration rollback)", () => {
  it("puts a linked project back exactly as it was", async () => {
    const t = newTest();
    const code = await newWorkspace(t);
    const gis = await seedLegacyBoard(t, "GIS", "GIS-111");
    const before = await t.run((ctx) => ctx.db.get(gis.projectId));
    await t.mutation(api.workspaces.linkProject, { workspaceCode: code, projectCode: "GIS-111" });
    const res = await t.mutation(api.workspaces.unlinkProject, { workspaceCode: code, projectCode: "GIS-111" });
    expect(res.ok).toBe(true);
    const after = await t.run((ctx) => ctx.db.get(gis.projectId));
    expect(after).toEqual(before);
    expect(Object.keys(after!)).not.toContain("workspaceId");
    expect(await t.query(api.workspaces.listWorkspaceProjects, { workspaceCode: code })).toEqual([]);
  });

  it("refuses unknown codes and boards that are not in that workspace", async () => {
    const t = newTest();
    const a = await newWorkspace(t, "A");
    const b = await newWorkspace(t, "B");
    await seedLegacyBoard(t, "GIS", "GIS-111");
    await t.mutation(api.workspaces.linkProject, { workspaceCode: a, projectCode: "GIS-111" });
    expect(await t.mutation(api.workspaces.unlinkProject, { workspaceCode: "WS-NOPE-NOPE-NOPE", projectCode: "GIS-111" })).toEqual({ ok: false, reason: "invalid_workspace" });
    expect(await t.mutation(api.workspaces.unlinkProject, { workspaceCode: a, projectCode: "NOT-REAL" })).toEqual({ ok: false, reason: "invalid_project" });
    expect(await t.mutation(api.workspaces.unlinkProject, { workspaceCode: b, projectCode: "GIS-111" })).toEqual({ ok: false, reason: "not_linked" });
    expect(await t.query(api.workspaces.listWorkspaceProjects, { workspaceCode: a })).toHaveLength(1);
  });
});

describe("listWorkspaceProjects", () => {
  it("returns only the boards linked to that workspace", async () => {
    const t = newTest();
    const a = await newWorkspace(t, "A");
    const b = await newWorkspace(t, "B");
    await seedLegacyBoard(t, "GIS", "GIS-111");
    await seedLegacyBoard(t, "Prospector", "PRO-222");
    await seedLegacyBoard(t, "Someone else's board", "OTH-333");
    await seedLegacyBoard(t, "Unlinked", "UNL-444");
    await t.mutation(api.workspaces.linkProject, { workspaceCode: a, projectCode: "GIS-111" });
    await t.mutation(api.workspaces.linkProject, { workspaceCode: a, projectCode: "PRO-222" });
    await t.mutation(api.workspaces.linkProject, { workspaceCode: b, projectCode: "OTH-333" });
    const list = await t.query(api.workspaces.listWorkspaceProjects, { workspaceCode: a });
    expect(list?.map((p) => p.collabCode)).toEqual(["GIS-111", "PRO-222"]);
    expect(list?.every((p) => p.title && p._id && p.createdAt)).toBe(true);
  });

  it("returns null for an unknown code and [] for a real, empty workspace", async () => {
    const t = newTest();
    const code = await newWorkspace(t);
    expect(await t.query(api.workspaces.listWorkspaceProjects, { workspaceCode: "WS-NOPE-NOPE-NOPE" })).toBeNull();
    expect(await t.query(api.workspaces.listWorkspaceProjects, { workspaceCode: "" })).toBeNull();
    expect(await t.query(api.workspaces.listWorkspaceProjects, { workspaceCode: code })).toEqual([]);
  });
});

describe("createProject with a workspace", () => {
  it("links the new board to the workspace and gives it the default columns", async () => {
    const t = newTest();
    const code = await newWorkspace(t);
    const res = await t.mutation(api.projects.createProject, { title: "New board", workspaceCode: code });
    const list = await t.query(api.workspaces.listWorkspaceProjects, { workspaceCode: code });
    expect(list?.map((p) => p.collabCode)).toEqual([res.collabCode]);
    const cols = await t.run((ctx) => ctx.db.query("columns").collect());
    expect(cols.map((c) => c.title)).toEqual(["Backlog", "To Do", "In Progress", "In Review", "Done"]);
  });

  it("rejects an unknown workspace code and creates nothing", async () => {
    const t = newTest();
    await expect(t.mutation(api.projects.createProject, { title: "Orphan", workspaceCode: "WS-NOPE-NOPE-NOPE" })).rejects.toThrow(/invalid_workspace/);
    expect(await t.run((ctx) => ctx.db.query("projects").collect())).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.query("boards").collect())).toHaveLength(0);
  });

  it("still creates a standalone board when no workspace code is given", async () => {
    const t = newTest();
    const res = await t.mutation(api.projects.createProject, { title: "Standalone" });
    const proj = await t.run((ctx) => ctx.db.get(res.projectId));
    expect(proj?.workspaceId).toBeUndefined();
    expect(res.collabCode).toMatch(/^[A-Z]{3}-\d{3}$/);
  });

  it("refuses a custom code that another board already uses", async () => {
    const t = newTest();
    await seedLegacyBoard(t, "GIS", "GIS-111");
    await expect(t.mutation(api.projects.createProject, { title: "Clash", customCode: "gis-111" })).rejects.toThrow(/code_taken/);
    expect(await t.run((ctx) => ctx.db.query("projects").collect())).toHaveLength(1);
  });
});

describe("existing data and the public surface", () => {
  it("boards created before workspaces existed still open by their own code", async () => {
    const t = newTest();
    await seedLegacyBoard(t, "GIS", "GIS-111");
    const found = await t.query(api.projects.getProjectByCollabCode, { collabCode: "gis-111" });
    expect(found?.project.title).toBe("GIS");
    expect(found?.board?.title).toBe("GIS");
    const data = await t.query(api.boards.getBoardData, { boardId: found!.board!._id });
    expect(data?.tasks).toHaveLength(2);
    expect(data?.columns).toHaveLength(2);
  });

  it("the old code-list query keeps working for browsers that still hold saved codes", async () => {
    const t = newTest();
    await seedLegacyBoard(t, "GIS", "GIS-111");
    const list = await t.query(api.projects.getProjectsByCodes, { codes: ["gis-111", "NOPE-000"] });
    expect(list.map((p) => p.collabCode)).toEqual(["GIS-111"]);
  });

  it("no public function lists projects without a code", async () => {
    const t = newTest();
    await seedLegacyBoard(t, "GIS", "GIS-111");
    // @ts-expect-error listProjects was removed on purpose: it returned every board's code to anyone.
    await expect(t.query(api.projects.listProjects, {})).rejects.toThrow();
  });
});
