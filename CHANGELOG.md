# Changelog

This file records notable project changes for people and agents maintaining the
codebase.

## 2026-12-14T12:26:46+05:30 — Group account actions in the sidebar

**Changed**

- Made the account area a dropdown with Settings and Logout actions, and removed
  Settings from the main navigation to keep both account actions together.
- **Files:** `src/components/Sidebar.tsx`
- **Impact:** Account actions now appear in a compact menu opened from the
  account section; logout behavior and the existing settings route are unchanged.
- **Validation:** Focused ESLint and production build passed; browser check
  confirmed both menu actions are available from the account section.

## How to maintain this log

- Add an entry after completing each requested project change; do not wait for a
  release.
- Put the newest entry first and use an ISO 8601 timestamp with timezone, for
  example `2026-12-14T00:07:11+05:30`.
- Keep entries concise but useful: summarize what changed and why, list the
  affected project-relative files, describe user-visible or technical impact,
  and record relevant validation (or why it was not run).
- Use headings such as **Added**, **Changed**, **Fixed**, **Removed**, and
  **Documentation** to make changes easy to scan.
- Group closely related changes from one task in a single entry. Do not record
  plans as completed work, and do not include credentials or other secrets.
- For historical entries where the exact time is unavailable, use the known
  date rather than inventing a time.

## 2026-12-14T12:18:41+05:30 — Add a chat-first agent workspace

**Added / Changed**

- Made the single-page agent workspace the first destination after login. Users
  can describe a workforce, attach small text references, review/refine the
  generated design, and save it using the existing API clients.
- Grouped navigation in the sidebar, added recent conversation links and an
  account/settings area, and enabled direct continuation of a selected
  conversation.
- Added an illustrative input/output example and an ontology preview area.
  Model selection is explicitly a local preference because the existing API
  does not accept a per-request model.
- **Files:** `src/App.tsx`, `src/pages/Login.tsx`, `src/pages/Workspace.tsx`,
  `src/components/Sidebar.tsx`, `src/components/agent-chat/AgentChatShell.tsx`,
  `src/hooks/useAgentChat.ts`, `FRONTEND_ARCHITECTURE.md`
- **Impact:** Frontend-only; existing backend routes and request schemas were
  reused without backend changes.
- **Validation:** Production build and focused ESLint passed. Browser check
  confirmed login lands on the workspace and the sample output/ontology preview
  render. TypeScript check still reports existing errors in
  `DomainPicker.tsx`, `McpScanner.tsx`, and `AgentCreate.tsx`.

## 2026-12-14T00:07:11+05:30 — Start the project changelog

**Documentation**

- Added a shared change-recording format for future human and agent work, with
  timestamp, summary, affected files, impact, and validation details.
- **Files:** `CHANGELOG.md`
- **Impact:** Documentation only; no application behavior changed.
- **Validation:** Reviewed the new entry and its format; no build or tests run
  because this change only adds documentation.

## 2026-12-10 — Add persistent light and dark themes

**Added / Changed**

- Added a top-right theme toggle to the shared application layout and saved the
  selected light/dark theme in browser storage.
- Added dark color tokens and updated select menu colors to follow the active
  theme.
- **Files:** `src/App.tsx`, `src/components/AppLayout.tsx`,
  `src/components/ThemeToggle.tsx`, `src/index.css`,
  `FRONTEND_ARCHITECTURE.md`
- **Impact:** Users can switch the application appearance without changing
  backend behavior; the preference remains after reload.
- **Validation:** Production build and focused ESLint passed; both themes and
  reload persistence were checked in the browser. Full lint and TypeScript
  checks reported existing errors in other source files.

## 2026-12-10 — Document frontend architecture

**Documentation**

- Added a frontend architecture guide describing routes, state ownership,
  styling, API contracts, backend boundaries, and a regression checklist for
  UI changes.
- **Files:** `FRONTEND_ARCHITECTURE.md`
- **Impact:** Gives maintainers a reference for extending the UI while
  preserving existing backend contracts.
- **Validation:** Documentation reviewed; no build or tests run because this
  change only added documentation.
