# Qvantel Agentic Studio

Frontend application for building and managing enterprise agent teams.

## Prerequisites

- Node.js 20+
- npm 10+

## Local Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
npm run preview
```

## Environment Configuration

Copy `.env.example` to `.env` and set values as needed:

```bash
cp .env.example .env
```

Primary variables:

- `VITE_API_BASE_URL`
- `VITE_SOLO_STUDIO_URL`
- `VITE_TMF629_URL`
- `VITE_TMF637_URL`
- `VITE_TMF641_URL`
- `VITE_TMF666_URL`
- `VITE_TMF678_URL`
- `VITE_FHIR_PATIENT_URL`

## Docker Compose

```bash
docker compose up --build -d
```

App runs on port `8080`.

## GKE Deployment Notes

- Build and push the Docker image to your registry.
- Use ConfigMap/Env vars to set runtime `VITE_*` values.
- Expose port `8080` in your Kubernetes Service.
