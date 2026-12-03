import { create } from 'zustand';
import type { LogEntry } from '@/lib/chatStream';

/**
 * Transient state for the agent console.
 *
 * Deliberately not persisted, unlike agentStore: a half-streamed reply restored
 * from localStorage on the next page load would be a message that never
 * finished and can never finish.
 *
 * Everything is keyed by conversation id so switching threads is just a key
 * change — no clearing, no cross-talk between conversations, and a stream that
 * finishes after you have navigated away still lands in the right place.
 */

/** Key for a conversation that has not been assigned a server id yet. */
export const NEW_CONVERSATION = '__new__';

export interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  ts: string;
  /** Set when the turn failed, which turns the bubble into a retry affordance. */
  error?: boolean;
  /** The text to resend, kept so Retry does not depend on the input box. */
  retryMessage?: string;
}

interface ChatState {
  activeConversationId: string;
  messages: Record<string, ChatTurn[]>;
  logs: Record<string, LogEntry[]>;
  /** The assistant reply currently being written, per conversation. */
  streaming: Record<string, string>;
  thinking: Record<string, boolean>;
  /** Last user turn per conversation — the key for replaying its log. */
  lastUserMessageId: Record<string, string>;
  /**
   * The conversation currently streaming, or null.
   *
   * This is the replay guard. A log replay that resolves while a turn is in
   * flight must be discarded rather than overwrite what the stream has
   * produced — see replaceLogs.
   */
  streamingConversationId: string | null;

  setActiveConversation: (id: string) => void;
  addTurn: (cid: string, turn: ChatTurn) => void;
  setTurns: (cid: string, turns: ChatTurn[]) => void;
  markTurnFailed: (cid: string, turnId: string, message: string) => void;

  appendStreaming: (cid: string, chunk: string) => void;
  finishStreaming: (cid: string) => void;
  setThinking: (cid: string, value: boolean) => void;

  addLog: (cid: string, entry: LogEntry) => void;
  appendToLastLog: (cid: string, chunk: string) => void;
  replaceLogs: (cid: string, entries: LogEntry[]) => void;
  clearLogs: (cid: string) => void;

  beginStream: (cid: string, userMessageId: string) => void;
  endStream: () => void;
  adoptConversationId: (from: string, to: string) => void;
  resetConversation: (cid: string) => void;
}

/** Move every per-conversation slice from one key to another. */
const rekey = <T,>(map: Record<string, T>, from: string, to: string): Record<string, T> => {
  if (!(from in map)) return map;
  const { [from]: value, ...rest } = map;
  return { ...rest, [to]: value };
};

export const useChatStore = create<ChatState>((set, get) => ({
  activeConversationId: NEW_CONVERSATION,
  messages: {},
  logs: {},
  streaming: {},
  thinking: {},
  lastUserMessageId: {},
  streamingConversationId: null,

  setActiveConversation: (id) => set({ activeConversationId: id }),

  addTurn: (cid, turn) =>
    set((s) => ({ messages: { ...s.messages, [cid]: [...(s.messages[cid] || []), turn] } })),

  setTurns: (cid, turns) => set((s) => ({ messages: { ...s.messages, [cid]: turns } })),

  markTurnFailed: (cid, turnId, message) =>
    set((s) => ({
      messages: {
        ...s.messages,
        [cid]: (s.messages[cid] || []).map((t) =>
          t.id === turnId ? { ...t, error: true, content: message } : t
        ),
      },
    })),

  appendStreaming: (cid, chunk) =>
    set((s) => ({ streaming: { ...s.streaming, [cid]: (s.streaming[cid] || '') + chunk } })),

  finishStreaming: (cid) =>
    set((s) => {
      const text = s.streaming[cid] || '';
      const { [cid]: _dropped, ...restStreaming } = s.streaming;
      if (!text.trim()) return { streaming: restStreaming };
      return {
        streaming: restStreaming,
        messages: {
          ...s.messages,
          [cid]: [
            ...(s.messages[cid] || []),
            {
              id: `assistant-${Date.now()}`,
              role: 'assistant' as const,
              content: text,
              ts: new Date().toISOString(),
            },
          ],
        },
      };
    }),

  setThinking: (cid, value) => set((s) => ({ thinking: { ...s.thinking, [cid]: value } })),

  addLog: (cid, entry) =>
    set((s) => ({ logs: { ...s.logs, [cid]: [...(s.logs[cid] || []), entry] } })),

  appendToLastLog: (cid, chunk) =>
    set((s) => {
      const entries = s.logs[cid] || [];
      if (!entries.length) return s;
      const updated = entries.slice(0, -1);
      const last = entries[entries.length - 1];
      updated.push({ ...last, content: last.content + chunk });
      return { logs: { ...s.logs, [cid]: updated } };
    }),

  replaceLogs: (cid, entries) =>
    set((s) => {
      // A replay is a snapshot of a finished turn, so it must never overwrite a
      // turn that is still producing events — that race is what made the log
      // pane in the app this was modelled on go blank mid-stream.
      if (s.streamingConversationId === cid) return s;
      // And it must not land in a conversation the user has already left.
      if (s.activeConversationId !== cid) return s;
      return { logs: { ...s.logs, [cid]: entries } };
    }),

  clearLogs: (cid) => set((s) => ({ logs: { ...s.logs, [cid]: [] } })),

  beginStream: (cid, userMessageId) =>
    set((s) => ({
      streamingConversationId: cid,
      thinking: { ...s.thinking, [cid]: true },
      logs: { ...s.logs, [cid]: [] },
      lastUserMessageId: { ...s.lastUserMessageId, [cid]: userMessageId },
    })),

  endStream: () => set({ streamingConversationId: null }),

  adoptConversationId: (from, to) =>
    set((s) => ({
      messages: rekey(s.messages, from, to),
      logs: rekey(s.logs, from, to),
      streaming: rekey(s.streaming, from, to),
      thinking: rekey(s.thinking, from, to),
      lastUserMessageId: rekey(s.lastUserMessageId, from, to),
      activeConversationId: s.activeConversationId === from ? to : s.activeConversationId,
      streamingConversationId:
        s.streamingConversationId === from ? to : s.streamingConversationId,
    })),

  resetConversation: (cid) =>
    set((s) => ({
      messages: { ...s.messages, [cid]: [] },
      logs: { ...s.logs, [cid]: [] },
      streaming: { ...s.streaming, [cid]: '' },
      thinking: { ...s.thinking, [cid]: false },
    })),
}));

// Selector hooks. Subscribing to a slice rather than destructuring the whole
// store keeps a token arriving every few milliseconds from re-rendering the
// conversation rail.
const EMPTY_TURNS: ChatTurn[] = [];
const EMPTY_LOGS: LogEntry[] = [];

export const useActiveConversationId = () => useChatStore((s) => s.activeConversationId);
export const useActiveMessages = () =>
  useChatStore((s) => s.messages[s.activeConversationId] || EMPTY_TURNS);
export const useActiveLogs = () =>
  useChatStore((s) => s.logs[s.activeConversationId] || EMPTY_LOGS);
export const useStreamingText = () =>
  useChatStore((s) => s.streaming[s.activeConversationId] || '');
export const useIsThinking = () =>
  useChatStore((s) => Boolean(s.thinking[s.activeConversationId]));
export const useIsStreaming = () => useChatStore((s) => s.streamingConversationId !== null);
