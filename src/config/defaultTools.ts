import { TELCO_MCP_SERVER_URL, withPersistenceApi } from '@/config/runtimeConfig';
import { Tool } from '@/types/agent';
import { listConnectors, type Connector } from '@/lib/connectorsApi';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const fetchCoreTools = async (): Promise<Tool[]> => {
  const maxRetries = 3;
  const retryInterval = 5000; // 5 seconds

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      console.log(`[MCP] Attempting to fetch core tools (Attempt ${attempt}/${maxRetries})...`);
      let response: Response;
      try {
        response = await fetch(withPersistenceApi('mcp/list-tools'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ serverUrl: TELCO_MCP_SERVER_URL, transportType: 'sse' }),
        });
      } catch (networkError) {
        // The request never reached the Studio backend — that's a different
        // problem from the MCP server being down, so say so.
        throw new Error(
          `Cannot reach the Agentic Studio backend at ${withPersistenceApi('mcp/list-tools')}. ` +
          `Start it with: cd server && uvicorn main:app --reload --port 8000`
        );
      }

      if (!response.ok) {
        // The backend answered, so it was the MCP server that failed. It sends
        // a categorised reason — surface that rather than a bare status code.
        let detail = response.statusText;
        try {
          const body = await response.json();
          detail = body?.detail?.message || body?.detail || body?.message || detail;
        } catch {
          /* non-JSON error body */
        }
        throw new Error(`MCP server ${TELCO_MCP_SERVER_URL} did not respond: ${detail}`);
      }

      const data = await response.json();
      if (!data.tools || !Array.isArray(data.tools)) {
        return [];
      }

      return data.tools.map((t: any) => {
        // Parse category embedded in the description like "[CRM] Get subscriber"
        let category = 'General Operations';
        let description = t.description || '';
        
        const match = description.match(/^\[(.*?)\]\s*(.*)$/);
        if (match) {
          category = match[1];
          description = match[2];
        }

        return {
          name: t.name,
          url: TELCO_MCP_SERVER_URL,
          description: description,
          toolType: 'mcp' as const,
          category: category,
          inputSchema: t.inputSchema,
          transportType: data.transport || 'sse',
        };
      });
    } catch (error) {
      console.warn(`[MCP] Attempt ${attempt}/${maxRetries} failed:`, error);
      if (attempt < maxRetries) {
        console.log(`[MCP] Retrying in ${retryInterval / 1000} seconds...`);
        await delay(retryInterval);
      } else {
        console.error('[MCP] All attempts to fetch core tools have failed.');
        throw error;
      }
    }
  }

  return [];
};

/**
 * Every tool this account can reach: the built-in catalogue plus each saved
 * connector's.
 *
 * Built-in failure is fatal here because it is the bulk of the catalogue and a
 * silent empty list would look like "you have no tools". A single connector
 * being down is not — it is reported and skipped, so one unreachable server
 * cannot stop an agent being built on the rest.
 */
export const fetchAllTools = async (): Promise<{ tools: Tool[]; connectors: Connector[]; connectorErrors: string[] }> => {
  const [core, connectors] = await Promise.all([
    fetchCoreTools(),
    listConnectors().catch(() => [] as Connector[]),
  ]);

  const connectorErrors: string[] = [];
  const results = await Promise.all(
    connectors.map(async (c) => {
      try {
        const response = await fetch(withPersistenceApi('mcp/list-tools'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ serverUrl: c.url, transportType: c.transportType || 'sse' }),
        });
        if (!response.ok) throw new Error(String(response.status));
        const data = await response.json();
        return (data.tools ?? []).map((t: { name: string; description?: string; inputSchema?: unknown }) => ({
          name: t.name,
          url: c.url,
          description: t.description || '',
          toolType: 'mcp' as const,
          category: c.name,
          inputSchema: t.inputSchema,
          transportType: data.transport || c.transportType || 'sse',
        })) as Tool[];
      } catch {
        connectorErrors.push(c.name);
        return [] as Tool[];
      }
    })
  );

  // Dedupe by tool name. Two servers can expose the same tool -- most easily
  // by someone connecting the platform's own server as a connector -- and a
  // duplicate is not cosmetic: `selectedTools` is a set of names, so every
  // count computed by filtering the catalogue against it silently doubles, and
  // the agent would be handed the same tool twice. Built-in wins, since it is
  // the copy the platform guarantees.
  const byName = new Map<string, Tool>();
  for (const tool of [...core, ...results.flat()]) {
    if (!byName.has(tool.name)) byName.set(tool.name, tool);
  }

  return { tools: [...byName.values()], connectors, connectorErrors };
};
