# Follow-ups after the shared workspace portal

These items came out of the shared workspace portal work (PR #3). They are deliberately not part of that release. Each one needs its own change and review.

1. **Stronger board codes.** Collaboration codes have about 7 million combinations (24^3 x 8^3), so they can be guessed. Fixing this needs a plan for the codes that already exist.
2. **Close the existence oracles.** `projects:seedDemoBoard`, `projects:getProjectsByCodes`, `projects:getProject` and `projects:getProjectByCollabCode` let a caller test whether a board code exists. `boards:getBoardData` returns a board to anyone who has its id.
3. **Unlink in the UI.** Removing a board from a workspace is CLI only today (`workspaces:unlinkProject`).
4. **Rate limiting** on workspace and board code lookups.
5. **More test coverage for the portal screens:** dark mode, Safari, Chrome, the ChatGPT browser, and a screen reader. Only Edge and Firefox were tested, plus a quick phone-size check.
6. **Document the Cloudflare Pages build settings,** in particular which environment variables each Pages environment (production and preview) sets. `VITE_CONVEX_URL` decides whether a build uses Convex at all.
