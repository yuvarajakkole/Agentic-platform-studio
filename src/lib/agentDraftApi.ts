import { PERSISTENCE_API_URL } from '@/config/runtimeConfig';

/**
 * Client for POST /api/agents/draft — turning a sentence into a proposed agent.
 *
 * The base URL is derived from PERSISTENCE_API_URL the same way chatApi derives
 * its own, so all three APIs follow whatever host the deployment is configured
 * with without needing separate settings.
 */

const withAgentsApi = (path: string): string => {
  const base = PERSISTENCE_API_URL.replace(/\/+$/, '').replace(/\/persistence\/?$/, '');
  const clean = path.replace(/^\/+/, '');
  return /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(base)
    ? `${base}/agents/${clean}`
    : `/${base.replace(/^\/+/, '')}/agents/${clean}`;
};

/** A tool as the drafter needs to see it — just enough to reason about. */
export interface DraftToolInput {
  name: string;
  description: string;
}

export interface DraftCapability {
  label: string;
  description: string;
  /** A real tool name from the catalogue, or null when nothing matched. */
  tool: string | null;
}

export interface AgentDraft {
  understanding: string;
  name: string;
  capabilities: DraftCapability[];
  requiredInfo: string[];
  guardrails: string[];
  responseStyle: string;
  /** Tools the model proposed that don't exist; the server already unset them. */
  droppedTools: string[];
  /**
   * True when this draft was rebuilt from a saved agent rather than stored
   * with it. Only one thing actually depends on it: which system serves which
   * capability is not recorded anywhere in a saved agent, so a missing `tool`
   * here means "not recorded", not "nothing can do this". Reporting those as
   * gaps would invent a problem the agent does not have.
   */
  reconstructed?: boolean;
}

export interface DraftAgentRequest {
  description: string;
  domain: string;
  tools: DraftToolInput[];
}

export async function draftAgent(
  body: DraftAgentRequest,
  signal?: AbortSignal
): Promise<AgentDraft> {
  const response = await fetch(withAgentsApi('draft'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    let detail = `Drafting failed with status ${response.status}`;
    try {
      detail = JSON.parse(text).detail || detail;
    } catch {
      detail = text || detail;
    }
    throw new Error(detail);
  }

  return response.json();
}

/** A section of the agent, used to scope a refinement to one part. */
export type RefineSection =
  | 'capabilities'
  | 'requiredInfo'
  | 'tools'
  | 'guardrails'
  | 'voice'
  | 'understanding';

export interface RefineAgentRequest {
  draft: AgentDraft;
  instruction: string;
  domain: string;
  tools: DraftToolInput[];
  /** Narrows the change, so "make them shorter" edits rules and not the name. */
  section?: RefineSection;
  /** Earlier instructions, oldest first, so follow-ups have something to refer to. */
  previousInstructions?: string[];
}

/** Apply a plain-language change to a draft and get the whole thing back. */
export async function refineAgent(
  body: RefineAgentRequest,
  signal?: AbortSignal
): Promise<AgentDraft> {
  const response = await fetch(withAgentsApi('refine'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    let detail = `Refining failed with status ${response.status}`;
    try {
      detail = JSON.parse(text).detail || detail;
    } catch {
      detail = text || detail;
    }
    throw new Error(detail);
  }

  return response.json();
}

/** The voices the drafter may choose from, and what each one means. */
export const RESPONSE_STYLES = [
  { value: 'Professional', hint: 'Precise, neutral, business-first' },
  { value: 'Friendly', hint: 'Warm and conversational' },
  { value: 'Empathetic', hint: 'Acknowledges frustration first' },
  { value: 'Technical', hint: 'Detailed, diagnostic language' },
  { value: 'Consultative', hint: 'Advises and recommends next steps' },
] as const;
