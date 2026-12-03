/**
 * Server-sent events client for POST /api/chat/stream.
 *
 * EventSource is not usable here: it can only issue GET requests, and a turn
 * needs a JSON body. So this reads the response body directly, which is also
 * what lets us pass an AbortSignal and cancel a turn cleanly.
 *
 * The framing is `data: {json}\n\n` per event, terminated by a literal
 * `data: [DONE]`.
 */

import { withChatApi } from './chatApi';

/**
 * The layer whose tokens are the answer being written, as opposed to the work
 * of arriving at it. Mirrors `vizuallib.events.REPLY_AGENT`.
 *
 * A constant rather than an inline string: this single comparison decides
 * whether text lands in the chat pane or the log pane, so if the framework ever
 * renames its final-response layer, the chat pane would silently go blank and
 * the cause would be very hard to find.
 */
export const REPLY_AGENT = 'refiner';

export type StreamEventType =
  | 'status'
  | 'thought'
  | 'plan'
  | 'token'
  | 'tool_call'
  | 'tool_result'
  | 'error'
  | 'complete';

export interface StreamEvent {
  type: StreamEventType;
  agent?: string;
  message?: string;
  content?: string;
  data?: Record<string, unknown> | null;
  ts?: string;
  /** Present on `complete` only. */
  conversationId?: string;
  reply?: string;
  useCase?: string;
  status?: string;
}

export interface ChatStreamRequest {
  agentId: string;
  message: string;
  messageId: string;
  conversationId?: string;
}

export interface ChatStreamHandlers {
  onEvent: (event: StreamEvent) => void;
  onComplete: (event: StreamEvent) => void;
  onError: (message: string) => void;
}

/** One entry in the execution log, live or replayed. */
export interface LogEntry {
  id: string;
  type: Exclude<StreamEventType, 'complete'>;
  agent: string;
  message: string;
  content: string;
  data?: Record<string, unknown> | null;
  ts?: string;
}

let logEntrySeq = 0;
export const nextLogId = () => `log-${++logEntrySeq}`;

export const toLogEntry = (event: StreamEvent): LogEntry => ({
  id: nextLogId(),
  type: (event.type === 'complete' ? 'status' : event.type) as LogEntry['type'],
  agent: event.agent || 'system',
  message: event.message || '',
  content: event.content || '',
  data: event.data ?? null,
  ts: event.ts,
});

/**
 * Fold consecutive token entries from the same agent into one.
 *
 * A turn emits a token per chunk. Rendering each as its own row would produce
 * hundreds of one-word blocks instead of a paragraph. The server folds the same
 * way before storing, so live and replayed logs render identically — which is
 * the point of sharing this function rather than reimplementing it per path.
 */
export const consolidateLogs = (entries: LogEntry[]): LogEntry[] => {
  const out: LogEntry[] = [];
  for (const entry of entries) {
    const last = out[out.length - 1];
    if (last && entry.type === 'token' && last.type === 'token' && last.agent === entry.agent) {
      last.content += entry.content;
      continue;
    }
    out.push({ ...entry });
  }
  return out;
};

/** Stream one turn. Resolves when the stream ends; rejects only on setup failure. */
export async function streamChat(
  request: ChatStreamRequest,
  handlers: ChatStreamHandlers,
  signal?: AbortSignal
): Promise<void> {
  let settled = false;
  const settle = (fn: () => void) => {
    // `complete` and `[DONE]` both mark the end and both normally arrive. Only
    // the first may finish the turn, or a caller would see it twice.
    if (settled) return;
    settled = true;
    fn();
  };

  let response: Response;
  try {
    response = await fetch(withChatApi('stream'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({
        agentId: request.agentId,
        message: request.message,
        messageId: request.messageId,
        conversationId: request.conversationId || '',
      }),
      signal,
    });
  } catch (e) {
    if (signal?.aborted) return;
    settle(() => handlers.onError(e instanceof Error ? e.message : 'Could not reach the agent'));
    return;
  }

  if (!response.ok || !response.body) {
    const text = await response.text().catch(() => '');
    let detail = `Chat failed with status ${response.status}`;
    try {
      detail = JSON.parse(text).detail || detail;
    } catch {
      detail = text || detail;
    }
    settle(() => handlers.onError(detail));
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const handleLine = (line: string) => {
    // Skip SSE framing we don't use: comments, event names, ids.
    if (!line.startsWith('data: ')) return;
    const payload = line.slice(6);
    if (payload === '[DONE]') {
      settle(() => handlers.onComplete({ type: 'complete' }));
      return;
    }
    let event: StreamEvent;
    try {
      event = JSON.parse(payload);
    } catch {
      return; // a malformed frame should not kill the stream
    }
    if (event.type === 'complete') {
      settle(() => handlers.onComplete(event));
      return;
    }
    handlers.onEvent(event);
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      // Tolerate CRLF: a proxy may rewrite line endings.
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) handleLine(line);
    }
    // The final frame may arrive without its trailing newline.
    buffer += decoder.decode();
    if (buffer.trim()) handleLine(buffer.trim());
    settle(() => handlers.onComplete({ type: 'complete' }));
  } catch (e) {
    if (signal?.aborted) return;
    settle(() => handlers.onError(e instanceof Error ? e.message : 'The connection was lost'));
  } finally {
    reader.cancel().catch(() => undefined);
  }
}

/** Replay the execution log recorded for a past turn. */
export async function fetchTurnLogs(
  conversationId: string,
  messageId: string,
  signal?: AbortSignal
): Promise<LogEntry[]> {
  const response = await fetch(withChatApi(`logs/${conversationId}/${messageId}`), { signal });
  if (!response.ok) return [];
  const data = await response.json();
  const raw: StreamEvent[] = data.logs || [];
  return consolidateLogs(raw.map(toLogEntry));
}
