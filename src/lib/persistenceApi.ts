import { withPersistenceApi } from '@/config/runtimeConfig';

type PersistPayload = {
  agentId: string;
  agentName: string;
  domain: string;
  agenticJson: Record<string, any>;
  toolsJson: Record<string, any>;
  platformJson: Record<string, any>;
};

export const persistAgentDocuments = async (payload: PersistPayload) => {
  const response = await fetch(withPersistenceApi('agent-documents'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Persistence failed with status ${response.status}`);
  }

  return response.json();
};

export const listAgentDocuments = async () => {
  const response = await fetch(withPersistenceApi('agent-documents'), {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Failed to list agents with status ${response.status}`);
  }

  return response.json();
};

export const getAgentDocuments = async (agentId: string) => {
  const response = await fetch(withPersistenceApi(`agent-documents/${agentId}`), {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Failed to get agent documents with status ${response.status}`);
  }

  return response.json();
};

/**
 * Delete an agent and everything keyed to it.
 *
 * The store used to drop the agent from its own array and stop there, so the
 * next sync read it back out of Mongo and it reappeared. Deletion has to
 * happen on the server or it has not happened.
 */
export const deleteAgentDocuments = async (agentId: string) => {
  const response = await fetch(withPersistenceApi(`agent-documents/${agentId}`), {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Failed to delete agent with status ${response.status}`);
  }

  return response.json();
};

export interface PlatformStats {
  agents: number;
  conversations: number;
  messages: number;
  connectors: number;
}

/** Counts for the dashboard. Only things that can be counted are returned. */
export const fetchPlatformStats = async (): Promise<PlatformStats> => {
  const response = await fetch(withPersistenceApi('stats'));
  if (!response.ok) throw new Error(`Failed to load stats (${response.status})`);
  return response.json();
};

export interface HealthReport {
  status: string;
  vizuallib: boolean;
  mongodb: boolean;
}

/** The backend's own health, rather than four hardcoded green ticks. */
export const fetchHealth = async (): Promise<HealthReport> => {
  const response = await fetch('/health');
  if (!response.ok) throw new Error(`Health check failed (${response.status})`);
  return response.json();
};

/**
 * Every agent, in one request.
 *
 * Replaces list-then-fetch-each: that was 1 + N HTTP calls in a sequential
 * loop, and with the database ~0.3s away it cost seconds before the list
 * could render, growing with every agent added.
 */
export const listAgentsFull = async () => {
  const response = await fetch(withPersistenceApi('agents'));
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Failed to list agents with status ${response.status}`);
  }
  return response.json() as Promise<{ agents: Record<string, unknown>[] }>;
};
