import { PERSISTENCE_API_URL } from '@/config/runtimeConfig';

// ---------------------------------------------------------------------------
// URL helpers
// ---------------------------------------------------------------------------

const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '');
const trimLeadingSlash = (value: string) => value.replace(/^\/+/, '');

const ABSOLUTE_PROTOCOL_REGEX = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i;

/**
 * Derive the chat API base URL from PERSISTENCE_API_URL.
 *
 * PERSISTENCE_API_URL examples:
 *   "/api/persistence"                    (relative — dev proxy or nginx handles it)
 *   "http://localhost:8000/api/persistence" (absolute)
 *
 * We strip the "/persistence" suffix and replace with "/chat".
 * This keeps the same host/port as the persistence API.
 */
const getChatBaseUrl = (): string => {
  const base = trimTrailingSlash(PERSISTENCE_API_URL);
  // Strip trailing "/persistence" segment
  const apiRoot = base.replace(/\/persistence\/?$/, '');
  return `${apiRoot}/chat`;
};

export const withChatApi = (path: string): string => {
  const chatBase = getChatBaseUrl();
  if (!path) return chatBase;

  const cleanedPath = trimLeadingSlash(path);
  // If chatBase is absolute, join normally
  if (ABSOLUTE_PROTOCOL_REGEX.test(chatBase)) {
    return `${chatBase}/${cleanedPath}`;
  }
  // Relative path — keep leading slash
  return `/${trimLeadingSlash(chatBase)}/${cleanedPath}`;
};

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  /**
   * Present only on turns recorded since execution logs existed. It is the key
   * for replaying a turn's log, so its absence means "no log to show" rather
   * than an error.
   */
  messageId?: string;
}

export interface ChatResponse {
  reply: string;
  conversationId: string;
  useCase: string;
  status: string;
}

export interface Conversation {
  conversationId: string;
  agentId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Chat API functions
// ---------------------------------------------------------------------------

/** Send a message to an agent and get a reply via the vizuallib Orchestrator. */
export const sendChatMessage = async (
  agentId: string,
  message: string,
  conversationId: string = ''
): Promise<ChatResponse> => {
  const url = withChatApi('');
  console.debug('[chatApi] POST', url, { agentId, conversationId });

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ agentId, message, conversationId }),
  });

  if (!response.ok) {
    const text = await response.text();
    let detail = `Chat failed with status ${response.status}`;
    try {
      const parsed = JSON.parse(text);
      detail = parsed.detail || detail;
    } catch {
      detail = text || detail;
    }
    throw new Error(detail);
  }

  return response.json();
};

/** List all conversations for an agent. */
export const listConversations = async (agentId: string): Promise<Conversation[]> => {
  const url = withChatApi(`conversations/${agentId}`);
  const response = await fetch(url, { method: 'GET' });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Failed to list conversations: ${response.status} ${text}`);
  }

  const data = await response.json();
  return data.conversations || [];
};

/** Get the message history for a specific conversation. */
export const getChatHistory = async (conversationId: string): Promise<ChatMessage[]> => {
  const url = withChatApi(`history/${conversationId}`);
  const response = await fetch(url, { method: 'GET' });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Failed to get history: ${response.status} ${text}`);
  }

  const data = await response.json();
  return data.messages || [];
};

/** Delete a conversation and all its messages. */
export const deleteConversation = async (conversationId: string): Promise<void> => {
  const url = withChatApi(`conversations/${conversationId}`);
  const response = await fetch(url, { method: 'DELETE' });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Failed to delete conversation: ${response.status} ${text}`);
  }
};
