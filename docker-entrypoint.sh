#!/bin/bash
set -e

# Generate env.js with runtime config for the SPA
# This runs at container startup so docker-compose env vars are available
cat > /app/server/wwwroot/env.js << ENVEOF
window.__APP_CONFIG__ = {
  VITE_API_BASE_URL: "${VITE_API_BASE_URL:-}",
  VITE_PERSISTENCE_API_URL: "${VITE_PERSISTENCE_API_URL:-/api/persistence}",
  VITE_TELCO_MCP_SERVER_URL: "${VITE_TELCO_MCP_SERVER_URL:-http://localhost:8002/sse}"
};
ENVEOF

echo "✅ Generated env.js:"
cat /app/server/wwwroot/env.js

exec "$@"
