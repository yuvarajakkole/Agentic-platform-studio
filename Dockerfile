# ==============================================================================
# Stage 1: Build the Vite React Frontend
# ==============================================================================
FROM node:20-alpine AS build
WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm ci

# Copy source and build
COPY . .
RUN npm run build

# ==============================================================================
# Stage 2: FastAPI Backend + Compiled Frontend
# ==============================================================================
FROM python:3.13-slim
WORKDIR /app

# Set environment variables for Python
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# Install system dependencies (curl for healthcheck)
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc \
    g++ \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Copy backend requirements and packages
COPY server/requirements.prod.txt ./server/requirements.txt
COPY server/packages/ ./server/packages/

# Install Python dependencies
WORKDIR /app/server
RUN pip install --no-cache-dir -r requirements.txt \
    # google-generativeai pulls in google-api-python-client, which bundles a
    # discovery_cache with JSON schema docs for every Google API (BigQuery,
    # Compute, Contact Center Insights, ...). This app only ever calls the
    # Generative Language API directly (not via the discovery-based client),
    # so the cache is dead weight — often 100MB+ of unused JSON.
    && find / -type d -name "discovery_cache" -prune -exec rm -rf {} + \
    && find / -type d -name "__pycache__" -prune -exec rm -rf {} + \
    && find / -type d -name "tests" -path "*/site-packages/*" -prune -exec rm -rf {} +

# Copy the rest of the backend code
COPY server/ /app/server/

# Copy the compiled frontend from Stage 1 to the backend's wwwroot
COPY --from=build /app/dist /app/server/wwwroot

# Copy entrypoint script (generates env.js at runtime from env vars)
COPY docker-entrypoint.sh /app/entrypoint.sh
RUN chmod +x /app/entrypoint.sh

# Expose the unified port
EXPOSE 8000

ENTRYPOINT ["/app/entrypoint.sh"]
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
