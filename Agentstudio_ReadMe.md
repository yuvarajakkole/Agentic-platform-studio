# Vizual Agentic Studio

Build, configure and run multi-agent workforces from a browser.

The Studio is a React SPA plus a FastAPI backend. Agents it creates run on
**vizuallib** — a LangGraph pipeline of seven specialised stages (analyst,
collector, orchestrator, investigator, validator, refiner, recorder) — and the
tools those agents call are supplied over **MCP**, not hardcoded.

---

## How the pieces fit

| Service | Port | Repo | Required? |
|---|---|---|---|
| Studio UI (Vite dev server) | 8080 | this repo | yes |
| Studio API (FastAPI) | 8000 | this repo | yes |
| MongoDB | — | Atlas or local | yes |
| Telco MCP server (SSE) | 8002 | `Telco_Eco_System` | for tools |
| Telco Ecosystem REST API | 8001 | `Telco_Eco_System` | backs the MCP tools |

In development the Vite server proxies `/api/persistence`, `/api/chat`,
`/api/agents` and `/health` to `http://localhost:8000`, so you open **one** URL
(`http://localhost:8080`) and never talk to the API directly.

The Studio runs without the telco services — you just get an empty tool
catalogue, so agents can converse but cannot look anything up.

---

## Prerequisites

- **Node.js 20+** and npm 10+
- **Python 3.13** (see `.python-version`)
- **uv** — <https://docs.astral.sh/uv/> (or plain `venv` + `pip`, below)
- A **MongoDB** connection string
- A **Google Gemini API key**

### Directory layout

The compose file and the local workflow both expect the two repos as siblings:

```
your-workspace/
├── Agenticstudio/        # this repo
└── Telco_Eco_System/     # tools + MCP server
```

---

## 1. Configure

Two env files, neither committed:

```bash
cp .env.example .env               # frontend (VITE_* only)
cp server/.env.example server/.env # backend
```

Edit `server/.env` and set at minimum:

```
MONGO_URI=mongodb+srv://...
MONGO_DB=agenticdb
```

`MONGO_URI` is the only variable with no default — the API will not start
without it. Everything else has a working fallback.

> **Use a different `MONGO_DB` for local development than for any deployed
> instance.** They are otherwise the same database, and agents you create while
> testing appear in the deployed app immediately.

The Gemini key can go in `server/.env` as `GOOGLE_API_KEY`, or be added through
**Settings** in the UI, where it is stored encrypted in MongoDB. The UI route is
preferred — it is per-provider and does not sit in a file.

---

## 2. Install

**Frontend**

```bash
npm install
```

**Backend** — with uv:

```bash
uv sync
```

Or with a plain virtualenv:

```bash
python -m venv .venv
.venv/Scripts/activate          # Windows
# source .venv/bin/activate     # macOS / Linux

pip install -r server/requirements.txt       # Windows
# pip install -r server/requirements.prod.txt  # Linux / macOS
```

> **vizuallib is a platform-specific wheel.** `server/requirements.txt` installs
> the Windows wheel and `server/requirements.prod.txt` the Linux one, both from
> `server/packages/`. `pyproject.toml` points `uv` at the **Windows** wheel, so
> `uv sync` on Linux or macOS fails — use the pip route with
> `requirements.prod.txt` there.

---

## 3. Run

Four terminals. Start the telco services first if you want tools.

**1 — Telco Ecosystem API** (port 8001)

```bash
cd ../Telco_Eco_System/server
python main.py
```

**2 — Telco MCP server** (port 8002)

```bash
cd ../Telco_Eco_System/server/mcp_server
python main.py sse
```

> The `sse` argument is **not optional**. Without it the server starts in stdio
> mode and exits immediately with no error — it just looks like nothing
> happened.

**3 — Studio API** (port 8000)

```bash
cd server
uvicorn main:app --reload --port 8000
```

Wait for `vizuallib Orchestrator loaded ✓`. That import pulls in langgraph,
chromadb and sentence-transformers, so the first start takes a few seconds; it
runs off the startup path, so the API answers before it finishes.

**4 — Studio UI** (port 8080)

```bash
npm run dev
```

Open <http://localhost:8080>.

---

## 4. First run

1. **Settings** → add your Gemini API key.
2. **Tools** → the built-in catalogue should list the telco tools. If it is
   empty, the MCP server on 8002 is not reachable — check terminal 2.
3. **AI Workforce → Create** → describe an agent in plain language. The draft is
   matched against the *live* tool catalogue, so a capability is only ever bound
   to a tool that actually exists.

### FAQ index

`faq_bot` answers from a FAISS index that is not in the repo. Without it the
tool returns "no answer found" for everything and questions fall through to
`chat_with_llm`. Build it once, in the telco repo:

```bash
cd ../Telco_Eco_System/server/mcp_server
python -m rag.ingest ../../corpus
```

---

## Running the whole stack in Docker

With both repos cloned as siblings and both `.env` files present:

```bash
docker compose build
docker compose up -d
docker compose logs -f
```

The Studio is then on **http://localhost:8005** (the container listens on 8000;
only the left side of the port mapping is safe to change). The telco API and MCP
server come up on 8001 and 8002 on the same Docker network.

On a host that already runs the telco containers, bring up the Studio alone:

```bash
docker compose -f docker-compose.vm-standalone.yml up -d --build
```

> **A connector saved as `http://localhost:8002/sse` will not work inside
> Docker.** Inside a container `localhost` is the container itself. Use the
> compose service name — `http://telco-mcp:8002/sse` — which is what
> `VITE_TELCO_MCP_SERVER_URL` is already set to in `docker-compose.yml`.

---

## Agent prompts

Each domain preset in `src/config/presets/` is **generated**, not hand-edited.
The source of truth is `server/prompts/`:

```
server/prompts/master.json              # the engine prompt, with slots
server/prompts/domains/<domain>.json    # per-domain slot values
```

Regenerate after changing either:

```bash
python scripts/compile_presets.py
```

Verify the committed presets still match their source:

```bash
python scripts/compile_presets.py --check
```

Edit a file under `src/config/presets/` directly and the next compile
overwrites it.

---

## Useful commands

| | |
|---|---|
| `npm run dev` | UI with hot reload on 8080 |
| `npm run build` | production bundle into `dist/` |
| `npm run lint` | ESLint |
| `npx tsc --noEmit -p tsconfig.app.json` | typecheck |
| `python scripts/compile_presets.py --check` | presets match `server/prompts/` |

> Typecheck with `-p tsconfig.app.json`. A bare `npx tsc --noEmit` reads the root
> `tsconfig.json`, which has `"files": []` and only project references — it
> reports success without checking anything.

---

## Troubleshooting

**`MONGO_URI` missing** — the API exits on startup. It is the one required
variable.

**Tool catalogue is empty** — the MCP server on 8002 is not running, or was
started without the `sse` argument.

**`faq_bot` always says it found nothing** — the FAISS index was never built.

**Agents answer but never call a tool** — no tools were ticked when the agent
was created. The agent is told explicitly which tools it may call; an empty
selection means it is told it has none.

**502 from `/api/persistence/mcp/list-tools`** — a saved connector points at a
host the API cannot reach. Inspect them with:

```bash
curl -s http://localhost:8000/api/persistence/mcp/connectors
```

and delete the dead one:

```bash
curl -X DELETE http://localhost:8000/api/persistence/mcp/connectors/<id>
```

Agents already built keep their tool lists; deleting a connector only forgets
the server.

---

## Environment variables

### Backend — `server/.env`

| Variable | Default | Purpose |
|---|---|---|
| `MONGO_URI` | — | **Required.** MongoDB connection string |
| `MONGO_DB` | `agenticdb` | Database name |
| `PORT` | `8000` | API port |
| `ENCRYPTION_KEY` | derived from `MONGO_URI` | Key material for stored API keys |
| `CORS_ALLOW_ORIGINS` | `["*"]` | Allowed origins |
| `GOOGLE_API_KEY` | — | Gemini key, if not set through Settings |
| `AI_AGENT_MODEL_NAME` | `gemini-2.5-flash` | Model used by the agent stages |
| `VITE_TELCO_MCP_SERVER_URL` | `http://localhost:8002/sse` | Built-in tool catalogue |
| `SECURITY_ENABLED` | `false` | Runs the validator stage on every reply |

### Frontend — `.env`

Only `VITE_`-prefixed variables reach the browser. In Docker these are written
at container start into `env.js` by `docker-entrypoint.sh`, so the same image
serves any environment.

| Variable | Default |
|---|---|
| `VITE_TELCO_MCP_SERVER_URL` | `http://localhost:8002/sse` |
| `VITE_PERSISTENCE_API_URL` | `/api/persistence` |
| `VITE_API_BASE_URL` | *(empty — same origin)* |
