# Shared Workspace Portal: Engineering Specification

**Owner:** Todd  
**Technical lead:** Atlas  
**Implementation:** Forge  
**Status:** Ready for implementation  
**Target:** The Other Layer Kanban fork

## Goal

Implement one shared **The Other Layer workspace portal** that discovers and switches between the existing GIS and Prospector boards across independent browsers (Edge, ChatGPT browser, etc.) without relying on each browser having manually collected every project collaboration code.

This is a product-level persistence/discovery fix, not a URL workaround.

## Current behavior and root cause

- Projects are persisted in Convex.
- `src/services/useConvexKanban.ts` keeps `mykanban_saved_room_codes` and the active room code in browser localStorage.
- `convex/projects.ts:getProjectsByCodes` only returns projects whose collaboration codes are already saved in that browser.
- `CollabModal` renders that browser-local list as “My Boards”.
- `getInitialRoomCode()` creates a random private code on a first visit, and the hook auto-provisions a “My Workspace” project when the lookup returns null.
- Therefore a fresh browser cannot discover the user's existing boards, and may silently create another empty project. This is the behavior to eliminate.

Relevant files:
- `convex/schema.ts`
- `convex/projects.ts`
- `src/services/useConvexKanban.ts`
- `src/components/CollabModal.tsx`
- `src/App.tsx`

## Product decision

One shared workspace portal is the desired UX. User enters one workspace invitation code once per browser. That workspace discovers the projects linked to it, including GIS and Prospector. Each board remains an independent project with its own tasks, columns and existing project collaboration code.

**Security model:** the app currently has no authenticated user identity. A workspace code is therefore a bearer secret, not identity-based access control. Anyone holding it can discover linked projects and receive the project access codes needed to open them. Do not describe this as user authentication. Do not make workspace/project lists globally public.

## 1. Convex data model

- Add a `workspaces` table with title, unique workspaceCode, createdAt, updatedAt.
- Add optional `workspaceId` to projects (or a normalized membership table if that better fits existing data).
- Add appropriate indexes and validators.
- Preserve all existing project records and task data. No destructive migration.
- Use collision-safe workspace-code generation and reject duplicates.

## 2. Workspace API

- Create workspace.
- Join/resolve workspace by code.
- List projects for a valid workspace code only.
- Link an existing project to a workspace by supplying BOTH valid workspace code and that project's existing collabCode. This is the migration path for GIS and Prospector.
- New projects created from a joined workspace should automatically be linked to that workspace.
- Do not allow a workspace code alone to link arbitrary projects; require the project code as proof of access.
- Do not return project codes or project details to callers without a valid workspace code.
- Avoid duplicate project membership and handle invalid/duplicate codes cleanly.

## 3. Frontend and UX

- Add a first-visit workspace join/create experience.
- Once a workspace code is entered, persist it locally for that browser and load its projects from Convex.
- “My Boards” must be driven by the Convex workspace query, not only a localStorage array of board codes.
- Selecting a board should work from a newly opened browser after entering the workspace code once.
- Preserve deep links for individual project invitations. A valid project invitation should continue to work and should offer to add/link that project to the current workspace where appropriate.
- Persist active project selection, but do not silently create a new empty project when workspace/project lookup is unresolved or invalid.
- Distinguish loading, invalid workspace code, invalid project code, and empty workspace states.
- Existing GIS and Prospector project codes must be linkable into one workspace without reimporting/replacing board contents.

## 4. Migration and safety

- No hard-coded assumptions that previous assistant-generated codes (e.g. FVE-924) are valid. Verify codes against Convex before using them.
- Do not delete, rename, overwrite, or recreate existing projects.
- Do not import Markdown or mutate board columns/tasks as part of this discovery fix.
- Provide a documented, reversible migration procedure for attaching the two existing boards to the new workspace.
- Do not expose the workspace code in public URLs by default. Store it locally after entry; project invitation URLs remain intentionally shareable bearer links.

## 5. Tests and acceptance

- Unit or Convex tests for create workspace, resolve workspace, link project with both codes, reject invalid codes, prevent duplicate links, and list only workspace-linked projects.
- Frontend tests for empty storage, valid workspace code, invalid workspace code, active project selection, direct project invitation, and no auto-provisioning on unresolved lookups.
- Typecheck, lint, full test suite, and production build pass.
- Verify in two clean browser profiles: enter workspace code once in each; both show GIS and Prospector; switching boards works; refresh and reopen preserve selection.
- Verify existing project codes still open their original boards and all original cards remain unchanged.

## Scope boundaries

- Keep this KISS. No full account system, OAuth, roles/permissions matrix, billing, or enterprise organization management.
- Do not deploy or change Cloudflare/DNS/production environment variables without explicit approval.
- Do not merge the PR.
- Report migration instructions and exact generated workspace code securely for Todd to enter.
- Do not claim completion until cross-browser verification is performed.

## Deliverables

1. Implementation PR with tests and deployment/migration notes.
2. Short explanation of the bearer-code security model and remaining limitations.
3. Reversible procedure for linking the existing GIS and Prospector projects.
4. Verification evidence for two independent browser profiles.
