# Shared workspace: migration, rollback and security notes

Implements `docs/SHARED_WORKSPACE_PORTAL_SPEC.md`. A workspace is a named group of existing boards. Anyone who holds the workspace code can open the group from any browser. There are no accounts or roles.

Placeholders below (`WS-XXXX-XXXX-XXXX`, `<BOARD-CODE>`) are not real codes. Never paste real codes into Git, issues or PRs.

## What changed in the data

- New table `workspaces` (`title`, `workspaceCode`, `createdAt`, `updatedAt`) with an index on `workspaceCode`.
- `projects` gets one optional field, `workspaceId`, and an index `by_workspaceId`.
- Linking a board sets only `projects.workspaceId`. Cards, columns, boards and `projects.updatedAt` are not touched. Unlinking removes the field and restores the exact original record.
- The public `projects:listProjects` query was removed. It returned the newest projects with their collaboration codes to any caller.

## Deploy order

1. Back up the production deployment: `npx convex export --path backups/pre-workspace.zip` (keep the file out of Git).
2. Deploy the Convex functions first. The schema change is additive (a new table and an optional field), so existing boards keep working with the old frontend.
3. Deploy the frontend second. A frontend deployed before its functions shows a "portal unavailable" message instead of a blank page (`PortalErrorBoundary`).
4. Do the migration below.

## Migration (UI path)

1. Open the browser that already holds both boards (The Other Layer GIS and Prospector).
2. Open Workspace > My Boards, then create a workspace and give it a title.
3. Copy the workspace code that is shown after creation, store it somewhere private, and choose Continue.
4. Open each board, then use the "Add this board to your workspace" banner. Boards saved in this browser are also listed with an Add button.
5. Check that both boards are listed and that each card count matches what you had before.
6. Open the workspace from a second browser profile using the code, and confirm both boards appear.

## Migration (CLI alternative)

```
npx convex run workspaces:createWorkspace '{"title":"The Other Layer"}'
npx convex run workspaces:linkProject '{"workspaceCode":"WS-XXXX-XXXX-XXXX","projectCode":"<BOARD-CODE>"}'
```

PowerShell removes inner double quotes from native command arguments. Escape them (`{\"title\":\"...\"}`) or put the JSON in a variable first. Add `--prod` only when you mean production.

`linkProject` returns `{ok:true}` or `{ok:false, reason}`. Reasons: `invalid_workspace`, `invalid_project`, `linked_elsewhere`. A repeat link is a no-op (`alreadyLinked`). A board is never moved between workspaces silently.

## Rollback

- Per board: `npx convex run workspaces:unlinkProject '{"workspaceCode":"WS-XXXX-XXXX-XXXX","projectCode":"<BOARD-CODE>"}'`. The project record returns to its pre-link state, and the board can be linked again.
- Frontend: redeploy the previous frontend build. The old frontend ignores `workspaceId`.
- Schema: leave the additive table and field in place. Removing them was not tested.
- Last resort: restore the export from step 1 of the deploy order.

## Security model

- The workspace code is a bearer secret. Anyone with it can list the workspace's boards (including each board's collaboration code) and add boards they hold the code for. It cannot read card data by itself, and it cannot take a board that belongs to another workspace.
- Codes are 12 characters from a 32-symbol alphabet (about 60 bits), generated in a Convex action with `crypto.getRandomValues`. Users cannot choose their own.
- A wrong workspace code reveals nothing about board codes. The workspace is validated first.
- The browser keeps the workspace code in `localStorage`. It is never placed in the URL. A `?room=` invitation is removed from the URL after it resolves.
- Nothing creates a board from a lookup. An unknown code shows an explanation and creates nothing.

## Known limits (not fixed here)

- No rate limiting on code lookups.
- The UI has no unlink button. Unlinking is CLI only.
- Board collaboration codes have about 7 million combinations, so they are guessable. This predates this change.
- `projects:seedDemoBoard`, `projects:getProjectsByCodes`, `projects:getProject` and `projects:getProjectByCollabCode` let a caller test whether a board code exists. This predates this change and was left alone.
- `boards:getBoardData` accepts a board id without any check. This predates this change.
- Anyone holding a workspace code can see the board codes in it, and a board code is enough to edit that board.

## Verification performed

- `convex-test` backend tests, jsdom UI tests and the existing tests: 136 tests.
- Mutation check: 22 deliberate breakages of the new backend logic, all caught by the tests.
- Browser run against a real local Convex backend (`convex dev` local deployment, fake board codes) on Microsoft Edge and Firefox, with separate clean profiles: 58 checks, no console or page errors. Covered: legacy browser creates the workspace and adds both boards, clean browser sees onboarding and creates nothing, wrong code explained, right code shows both boards, refresh and close/reopen keep it, invitation offer, invalid invitation, board data unchanged by link and unlink, unlink restores exact records.
- axe-core on 8 new states: 0 violations. Two low-contrast text styles that already existed in `CollabModal` were darkened.
- Phone viewport 390x844: no horizontal overflow, board and modal usable.

Not verified: a production deploy, the real GIS and Prospector boards, other browsers (Safari, Chrome, the ChatGPT browser), dark mode, and screen readers.
