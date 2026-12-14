# Vizual Agentic Studio — Frontend Architecture

This guide describes the frontend as it exists in this repository, with emphasis
on the UI structure, its connections to the Studio API, and how to extend it
without unintentionally changing backend behavior. It complements
[Agentstudio_ReadMe.md](./Agentstudio_ReadMe.md), which covers setup and running
the whole stack.

## 1. System overview

The Studio is a browser-based React single-page application (SPA). It presents
the agent-building and operations UI; the FastAPI service owns persistence,
agent drafting/refinement, tool discovery, and agent execution. MongoDB stores
agents, conversations, connector configuration, and LLM provider settings.
Agent runs are performed by `vizuallib`; tools are discovered from MCP servers.

```text
Browser
  React app (Vite build; React Router; Tailwind + Radix/shadcn-style UI)
    pages -> feature components -> stores / API client modules
                              |
                              | HTTP JSON; POST /api/chat/stream uses SSE framing
                              v
  Studio API (FastAPI, port 8000)
    /api/agents  /api/chat  /api/persistence  /health
       |                 |                |
       |                 |                +--> MongoDB
       |                 +--> vizuallib workflow + discovered MCP tools
       +--> LLM provider used for agent draft/refinement

Development browser requests -> Vite proxy -> Studio API
Production browser requests  -> serving origin / configured API base -> Studio API
```

In development, the UI is normally served at port `8080`, and [vite.config.ts](./vite.config.ts)
proxies `/api/persistence`, `/api/chat`, `/api/agents`, and `/health` to
`http://localhost:8000`. The browser should use the frontend API helpers rather
than hard-code the backend host. Production deployment/runtime configuration is
described under [Runtime configuration](#6-runtime-configuration).

## 2. Frontend technology and boot sequence

| Concern | Current implementation |
|---|---|
| Language / UI | TypeScript, React 18 |
| Build and development server | Vite 5 with React SWC plugin |
| Navigation | React Router v6, routes declared in `src/App.tsx` |
| Styling | Tailwind CSS; CSS variables/design tokens in `src/index.css` |
| UI primitives | Radix-based components in `src/components/ui/` (shadcn-style local wrappers) |
| Client state | Zustand stores in `src/stores/` |
| Appearance | `next-themes` class-based light/dark theme; toggle lives in the shared app shell |
| Data/query dependency | TanStack React Query provider is mounted at the app root; most current API reads/writes use the repository's `fetch` clients directly |
| Icons / notifications | `lucide-react`, Sonner and the local toaster |
| TypeScript configuration | `tsconfig.app.json` includes `src`; strict mode is currently disabled |

Boot sequence:

1. `src/main.tsx` creates the React root, imports global CSS, and renders `App`.
2. `src/App.tsx` mounts the query, theme, and tooltip providers, toast hosts,
   and `BrowserRouter`, then maps paths to page components.
3. App pages that require the application shell render `AppLayout`; it checks
   the client-side auth store and redirects unauthenticated users to `/login`.
4. The page loads/updates data using its feature components, Zustand stores,
   and/or `src/lib/*Api.ts` clients.

## 3. Routes and UI responsibility

The source of truth for routes is [src/App.tsx](./src/App.tsx). The sidebar
links are declared separately in [src/components/Sidebar.tsx](./src/components/Sidebar.tsx),
so adding a page usually means updating both files. The shared sidebar groups
the current product pages under Navigation, shows recent conversations from the
existing chat API, and links the signed-in profile to Settings.

| Route | Page / feature | Backend dependence |
|---|---|---|
| `/` | Landing | No operational API needed |
| `/login` | Login | Current login is a client-side demo flow, not a backend auth integration |
| `/workspace` | Agent workspace | First page after login; uses existing draft/refine, tool discovery, and persistence APIs |
| `/dashboard` | Dashboard | Loads agent list, `/api/persistence/stats`, `/health`, and tool catalogue |
| `/agents` | AI Workforce list | Loads saved agent documents; delete is persisted through the API |
| `/agents/new` | Agent creation | Loads MCP tools, drafts/refines through `/api/agents`, saves through persistence API |
| `/agents/:id` | Edit workforce | Loads/updates saved agent data and persists the resulting documents |
| `/agents/:agentId/chat` | Agent chat console | Conversation/history APIs and streaming chat API |
| `/tools` | Tool catalogue/connectors | MCP discovery and saved connector APIs |
| `/analytics` | Analytics | Currently uses page-local sample data; do not treat displayed values as backend metrics without checking the page |
| `/settings` | LLM provider settings | Reads/saves/tests provider configuration through persistence API |
| `/playground` | Agent Playground | Loads agents and sends chat requests; inspect page/client before changing its behavior |
| `*` | Not Found | No backend |

`AgentConfig.tsx` and `DomainSelection.tsx` are present in `src/pages/`, but
they are not routed by the current `App.tsx`. The active create/edit experience
is `AgentCreate.tsx` and its `components/agent-create/` feature components.
Do not assume an unrouted page is part of the current UI flow.

## 4. Source layout and dependency direction

```text
src/
  App.tsx, main.tsx              App composition and browser entry point
  pages/                         Route-level screens and page orchestration
  components/                    Shared layout and feature-level UI
    agent-create/                Domain -> describe -> review -> deploy workflow
    agent-chat/                  Conversation rail, chat pane, execution log
    ui/                          Reusable Radix-based UI primitives
  lib/                           HTTP API clients and API-specific types
  config/                        Runtime URLs, tool catalogue, prompts/channels
  stores/                        Zustand shared state and persistence policy
  hooks/                         Reusable UI/workflow hooks
  types/                         Shared frontend models (not runtime validation)
  utils/                         Serialization and mapping helpers
  index.css                      Global tokens and shared CSS utilities
```

Recommended dependency direction for new work:

```text
page -> feature component -> hook/store -> src/lib API client -> backend endpoint
                           -> src/types / src/config
```

Keep HTTP details in `src/lib/` rather than scattering endpoint strings and
`fetch` calls through presentational components. Keep route/page orchestration
in `src/pages/`; keep reusable UI behavior in feature or shared components.
Use `@/` as the alias for `src/` (configured in `vite.config.ts` and
`tsconfig.app.json`).

### Styling and shared components

- `src/index.css` owns HSL CSS variables such as `--background`, `--primary`,
  `--border`, and sidebar tokens. Tailwind maps these in `tailwind.config.ts`.
- Prefer existing semantic utilities (`bg-background`, `text-muted-foreground`,
  `border-border`, `text-primary`) over hard-coded colors so a visual update
  remains consistent.
- `src/components/ui/` contains reusable primitives. Extend/reuse these before
  adding another dependency or duplicating a control.
- `AppLayout` and `Sidebar` are the shared authenticated shell. The chat
  console opts into `fillViewport` and manages its own inner scrolling; changes
  to shell height, overflow, or padding can break the three-pane console.
- The app supports responsive sizing selectively; verify narrow viewport
  behavior for any layout change, particularly the sidebar and chat panes.

## 5. Shared state and persistence

| Store | Responsibility | Browser persistence |
|---|---|---|
| `useAgentStore` (`src/stores/agentStore.ts`) | Agent list, drafts, local updates, DB synchronization | Zustand `persist`, key `agent-storage` |
| `useAuthStore` (`src/stores/authStore.ts`) | Demo user and client-side login flag | Zustand `persist`, key `auth-storage` |
| `useSettingsStore` (`src/stores/settingsStore.ts`) | Provider/model form state and sync markers | Zustand `persist`, key `settings-storage` |
| `useChatStore` (`src/stores/chatStore.ts`) | Per-conversation messages, logs, pending stream state | Intentionally transient; not persisted |
| Theme preference | `next-themes` toggled from `src/components/ThemeToggle.tsx` | `localStorage`, key `vizual-agentic-studio-theme` |

Important implications:

- Zustand persistence is browser `localStorage`, not the source of truth for
  backend-owned records. The agents list is refreshed from Mongo-backed API
  data; successful agent writes/deletes must reach the backend.
- Chat state deliberately stays transient. Restoring an incomplete in-flight
  stream from `localStorage` could show a reply that never completes.
- The auth store's demo login is frontend-only. It is not a backend session,
  authorization check, or security boundary. Do not rely on `AppLayout` as
  server-side access control.
- The frontend TypeScript interfaces describe expected data but do not validate
  API responses at runtime. Avoid assuming a cast guarantees response shape.

## 6. Runtime configuration

[src/config/runtimeConfig.ts](./src/config/runtimeConfig.ts) reads config from
`window.__APP_CONFIG__` first, then Vite `import.meta.env`, then defaults.
Important values include:

| Setting | Default / purpose |
|---|---|
| `VITE_PERSISTENCE_API_URL` | `/api/persistence`; root for persistence, chat, and agent-draft API URLs |
| `VITE_API_BASE_URL` | Empty; optional base used by `withApiBase` |
| `VITE_TELCO_MCP_SERVER_URL` | `http://localhost:8002/sse`; MCP server URL sent to the Studio API for core tool discovery |
| `VITE_TMF629_URL`, `VITE_TMF637_URL`, `VITE_TMF641_URL`, `VITE_TMF666_URL`, `VITE_TMF678_URL` | TM Forum endpoint defaults |
| `VITE_FHIR_PATIENT_URL` | FHIR Patient endpoint default |

`withPersistenceApi()` builds persistence URLs. `withChatApi()` derives the
`/api/chat` base from the persistence URL; the agent-draft client derives
`/api/agents` the same way. Keep this relationship intact when modifying base
URL logic. Do not hard-code `localhost:8000` into page components: it bypasses
the Vite proxy and can break Docker/production deployments.

The Docker entrypoint generates a runtime `env.js` for the served SPA. Runtime
values are public browser configuration; never put API keys or secrets in
`VITE_*` variables or `window.__APP_CONFIG__`.

## 7. UI-to-backend connections and contracts

The backend routers are registered in [server/main.py](./server/main.py).
Request/response models are in [server/api/schemas.py](./server/api/schemas.py);
the owning implementations are in `server/api/routers/`. Frontend client
modules should remain the adaptation boundary between UI and those contracts.

| UI operation | Frontend boundary | HTTP contract / owner |
|---|---|---|
| Agent drafting/refinement | `src/lib/agentDraftApi.ts` | `POST /api/agents/draft`, `POST /api/agents/refine`; request includes description/domain/live tool summaries or draft/instruction, response is a structured draft |
| Workspace attachments | `src/pages/Workspace.tsx` | TXT, Markdown, CSV, and JSON content is included in the existing description field; no upload endpoint or backend change |
| Save agent | `src/lib/persistenceApi.ts`, called by `AgentCreate.tsx` | `POST /api/persistence/agent-documents`; `AgentDocumentsRequest` includes `agentId`, `agentName`, `domain`, `agenticJson`, `toolsJson`, and `platformJson` |
| List agents | `src/lib/persistenceApi.ts` and `agentStore.ts` | `GET /api/persistence/agents` returns `{ agents }`; this is the full-list UI path |
| Fetch one agent | `src/lib/persistenceApi.ts` | `GET /api/persistence/agent-documents/{agentId}` |
| Delete agent | `src/lib/persistenceApi.ts` and `agentStore.ts` | `DELETE /api/persistence/agent-documents/{agentId}`; backend also removes related conversations/messages/logs/workflow cache |
| Dashboard counts / health | `src/lib/persistenceApi.ts` | `GET /api/persistence/stats`, `GET /health` |
| Chat turn | `src/lib/chatStream.ts` via `useAgentChat` | `POST /api/chat/stream` with `agentId`, `message`, `messageId`, optional `conversationId`; consumes `data: {json}\n\n` frames and `[DONE]` |
| Chat history and conversations | `src/lib/chatApi.ts` | `GET /api/chat/conversations/{agentId}`, `GET /api/chat/history/{conversationId}`, `DELETE /api/chat/conversations/{conversationId}` |
| Replay execution log | `src/lib/chatStream.ts` | `GET /api/chat/logs/{conversationId}/{messageId}` |
| Tool discovery | `src/config/defaultTools.ts` | `POST /api/persistence/mcp/list-tools` with `serverUrl` and `transportType`; backend connects to the MCP service |
| Saved MCP connectors | `src/lib/connectorsApi.ts` | `GET/POST /api/persistence/mcp/connectors`, `DELETE /api/persistence/mcp/connectors/{id}` |
| LLM settings | `src/lib/settingsApi.ts` | `GET/PUT /api/persistence/llm-settings`, `POST /api/persistence/llm-settings/test` |

### High-sensitivity contract details

1. **Agent save is a multi-document persistence operation.** The UI maps a
   reviewed draft into an `AgentPlatform`, then uses
   `generateAgentConfigJSON()` and `generateToolsInfoJSON()` to build the
   backend payload. Changing the UI draft shape, the mapper in
   `src/lib/draftToAgent.ts`, the generator in
   `src/utils/agentJsonGenerator.ts`, or payload keys can affect runtime
   execution, not just display.
2. **Saved agent JSON is consumed downstream.** `platformJson` and generated
   agent/tool JSON are used by chat setup and the agent runtime. Keep existing
   fields, IDs, tool names, and the agreed stage/config shape stable unless the
   backend/runtime change is part of the task.
3. **Tool names are identifiers.** The create flow sends live catalogue entries
   to the drafter and matches selected tools by name. Renaming or deduplicating
   tools only in the UI can detach capabilities from their executable tools.
4. **Chat streaming is a protocol.** Preserve the POST body, event types,
   `messageId`, conversation-ID adoption, and completion behavior. The final
   reply tokens are separated from execution-log events in
   `src/lib/chatStream.ts`/`useAgentChat`; altering event names or stream
   framing can leave the chat or log pane blank.
5. **Secret-bearing fields are handled server-side.** Connector headers and LLM
   API keys have special backend storage/masking behavior. Do not display,
   persist, or log secrets beyond the existing form's intended handling.
6. **Agent deletion has server-side effects.** Keep it as an awaited API
   operation and report failures. Removing an item only from Zustand would let
   it return on the next database sync.
7. **Some UI data is illustrative.** For example, Analytics uses local
   constants; do not connect it to imagined backend metrics or label sample
   values as live without implementing a real contract.
8. **Workspace model selection is currently a frontend preference.** The
   existing draft endpoint does not accept a per-request model; the backend
   chooses the configured Gemini model. The selector must not imply that it
   changes model execution unless the API contract is extended deliberately.
9. **Ontology is a frontend preview/reserved panel.** It renders draft-derived
   concepts in the browser only; there is no ontology API or persisted graph
   contract yet.

## 8. Safe UI extension workflow

For a UI-only feature that should not change backend behavior:

1. **Confirm ownership of the data.** Is it purely presentational/local UI
   state, persisted frontend preference, or backend-owned business data? Do not
   put backend-owned data only in a Zustand store.
2. **Trace the existing flow before changing it.** Start at the route/page,
   follow its components/hook/store, then the API client and matching
   FastAPI router/schema. Reuse an existing client if the operation already
   exists.
3. **Keep the change at the narrowest layer.** A visual change should usually
   touch a page/feature component or shared design tokens, not API payloads,
   router paths, persistence mapping, or agent-generation code.
4. **Preserve contracts.** Keep HTTP method/path, required fields, IDs,
   casing, response handling, stream framing, and error semantics unchanged.
   If a feature needs new persisted data or an endpoint, treat that as a
   coordinated frontend/backend change, not a UI-only change.
5. **Cover async states.** For API-backed UI include loading, empty, success,
   and error states; do not present a failed save/delete as success. Respect
   request cancellation where the existing flow uses it.
6. **Use existing visual patterns.** Reuse `src/components/ui/`, semantic
   tokens, `cn()` from `src/lib/utils.ts`, toasts, and responsive layout
   conventions.
7. **Check neighboring flows.** Agent create/edit/list/chat, tool catalogue,
   and settings share state and API helpers. Verify the flows touched by the
   same store/client, even if the visible change is small.

### Regression checklist

- [ ] `npm run lint`
- [ ] `npx tsc --noEmit -p tsconfig.app.json` (a bare root `tsc --noEmit` does
  not check the app sources)
- [ ] `npm run build`
- [ ] Open the changed route and check normal, loading, empty, and error states
  as relevant.
- [ ] Confirm browser requests still use same-origin/proxy or configured base
  URLs; no accidental localhost or secret exposure.
- [ ] For agent changes, create/edit, save, reload from API, and verify chat
  still runs with selected tools.
- [ ] For chat changes, test new and existing conversations, streamed reply,
  execution logs, retry/cancel behavior if touched, history reload, and
  conversation deletion.
- [ ] For connector/settings changes, verify successful and failed operations
  and that saved values reload from the backend.

The repository's setup guide also documents
`python scripts/compile_presets.py --check` for generated agent presets. Run it
when a change touches prompt sources or generated preset data; it is not needed
for an ordinary UI styling/layout change.

## 9. Practical development commands

Run from the repository root:

```bash
npm run dev
npm run lint
npx tsc --noEmit -p tsconfig.app.json
npm run build
```

Use the development API proxy with the FastAPI service running on port `8000`.
See [Agentstudio_ReadMe.md](./Agentstudio_ReadMe.md) for installing and starting
the backend, MongoDB, and optional Telco/MCP services.

## 10. Useful files to open first

| Concern | Files |
|---|---|
| App root, route table | [src/App.tsx](./src/App.tsx), [src/main.tsx](./src/main.tsx) |
| Shared shell/navigation | [src/components/AppLayout.tsx](./src/components/AppLayout.tsx), [src/components/Sidebar.tsx](./src/components/Sidebar.tsx) |
| API URLs and proxy | [src/config/runtimeConfig.ts](./src/config/runtimeConfig.ts), [vite.config.ts](./vite.config.ts) |
| Shared model and mapping | [src/types/agent.ts](./src/types/agent.ts), `src/lib/draftToAgent.ts`, `src/utils/agentJsonGenerator.ts` |
| Agent workflow | [src/pages/Workspace.tsx](./src/pages/Workspace.tsx), [src/pages/AgentCreate.tsx](./src/pages/AgentCreate.tsx), `src/components/agent-create/`, [src/stores/agentStore.ts](./src/stores/agentStore.ts) |
| Sidebar history | [src/components/Sidebar.tsx](./src/components/Sidebar.tsx), [src/components/agent-chat/AgentChatShell.tsx](./src/components/agent-chat/AgentChatShell.tsx), [src/hooks/useAgentChat.ts](./src/hooks/useAgentChat.ts), [src/lib/chatApi.ts](./src/lib/chatApi.ts) |
| Chat workflow | `src/hooks/useAgentChat.ts`, [src/lib/chatStream.ts](./src/lib/chatStream.ts), [src/lib/chatApi.ts](./src/lib/chatApi.ts), `src/components/agent-chat/` |
| Tool catalogue/connectors | [src/config/defaultTools.ts](./src/config/defaultTools.ts), [src/lib/connectorsApi.ts](./src/lib/connectorsApi.ts), [src/pages/Tools.tsx](./src/pages/Tools.tsx) |
| Provider settings | [src/lib/settingsApi.ts](./src/lib/settingsApi.ts), [src/stores/settingsStore.ts](./src/stores/settingsStore.ts), [src/pages/Settings.tsx](./src/pages/Settings.tsx) |
| Design system | [src/index.css](./src/index.css), [tailwind.config.ts](./tailwind.config.ts), `src/components/ui/` |
| API schemas and router registration | [server/api/schemas.py](./server/api/schemas.py), [server/main.py](./server/main.py), `server/api/routers/` |
