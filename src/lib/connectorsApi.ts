import { withPersistenceApi } from '@/config/runtimeConfig';
import type { Tool } from '@/types/agent';

/**
 * Saved MCP connectors.
 *
 * The server connects before it stores, so anything returned here is a server
 * that answered at least once. That is the whole point of the store: the
 * previous "Add Connector" kept a hand-typed row in React state, which meant
 * an agent could be built around a tool nobody had ever reached.
 */
export interface Connector {
  id: string;
  name: string;
  url: string;
  transportType: string;
  description: string;
  toolCount: number;
  createdAt?: string;
}

const readError = async (response: Response, fallback: string): Promise<string> => {
  try {
    const body = await response.json();
    const detail = body?.detail;
    if (typeof detail === 'string') return detail;
    // The MCP router returns a categorised object; its hint is the useful part.
    if (detail?.details) return [detail.details, detail.hint].filter(Boolean).join(' ');
    return body?.message || fallback;
  } catch {
    return fallback;
  }
};

export const listConnectors = async (): Promise<Connector[]> => {
  const response = await fetch(withPersistenceApi('mcp/connectors'));
  if (!response.ok) throw new Error(await readError(response, 'Could not load your connectors.'));
  const data = await response.json();
  return data.connectors ?? [];
};

export interface ConnectResult {
  connector: Connector;
  tools: Tool[];
}

/** Connect to a server and keep it. Rejects if the handshake fails. */
export const saveConnector = async (input: {
  name: string;
  url: string;
  transportType?: string;
  description?: string;
}): Promise<ConnectResult> => {
  const response = await fetch(withPersistenceApi('mcp/connectors'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: input.name,
      url: input.url,
      transportType: input.transportType || 'sse',
      description: input.description || '',
    }),
  });
  if (!response.ok) throw new Error(await readError(response, 'Could not reach that server.'));

  const data = await response.json();
  const connector: Connector = data.connector;
  // Stamp each tool with its origin so the catalogue can tell built-in tools
  // from this connector's without a second lookup.
  const tools: Tool[] = (data.tools ?? []).map((t: Tool) => ({
    ...t,
    url: connector.url,
    toolType: 'mcp' as const,
    category: connector.name,
  }));
  return { connector, tools };
};

export const deleteConnector = async (id: string): Promise<void> => {
  const response = await fetch(withPersistenceApi(`mcp/connectors/${id}`), { method: 'DELETE' });
  if (!response.ok) throw new Error(await readError(response, 'Could not remove that connector.'));
};
