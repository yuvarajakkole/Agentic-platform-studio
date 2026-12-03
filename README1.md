# Agentic Platform Studio

Frontend and backend workspace for building and testing multi-agent workflows.

## Local Setup

### 1. Clone the Repository
```bash
git clone [https://github.com/Vizual-Platform/Agentic-platform-studio.git](https://github.com/Vizual-Platform/Agentic-platform-studio.git)
cd Agentic-platform-studio
```

### 2. Configure Environment Variables
Copy the example environment file and fill in your local development keys:
```bash
cp .env.example .env
```
*(Never commit `.env` to Git.)*

### 3. Start the Backend (Python / FastAPI)
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate   # On Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### 4. Start the Frontend (React / Vite)
Open a second terminal tab:
```bash
cd frontend
npm install
npm run dev
```

## Git Workflow Rules for Contributors
1. **Never push directly to `main`.** Create a new branch for every task:
   ```bash
   git checkout -b feature/your-task-name
   ```
2. **Keep commits clean.** Do not commit `.env`, `.venv/`, `node_modules/`, or temporary log files.
3. **Open a Pull Request.** Push your feature branch and open a PR into `main` for review:
   ```bash
   git push -u origin feature/your-task-name
   ```
