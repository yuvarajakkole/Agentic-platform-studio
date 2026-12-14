import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  REPLY_AGENT,
  fetchTurnLogs,
  streamChat,
  toLogEntry,
  type StreamEvent,
} from '@/lib/chatStream';
import { getChatHistory, listConversations, type Conversation } from '@/lib/chatApi';
import { NEW_CONVERSATION, useChatStore, type ChatTurn } from '@/stores/chatStore';

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;

/**
 * Owns one agent's console: sending, streaming, history and log replay.
 *
 * The single rule that makes this a three-pane view rather than a chat window
 * with a debug drawer: tokens from the reply agent are the answer and belong in
 * the chat pane; everything else describes how the answer was reached and
 * belongs in the log pane.
 *
 * That split is applied once, here, at ingest. The app this was modelled on
 * pushed reply tokens into both stores and filtered them out again at render
 * time, which made the log's entry count wrong and left two places that had to
 * agree about what "the reply" meant.
 */
export function useAgentChat(agentId: string) {
  const queryClient = useQueryClient();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(false);

  const inFlight = useRef(false);
  const streamAbort = useRef<AbortController | null>(null);
  const replayAbort = useRef<AbortController | null>(null);

  const store = useChatStore;

  const refreshConversations = useCallback(async () => {
    if (!agentId) return;
    setLoadingConversations(true);
    try {
      setConversations(await listConversations(agentId));
    } catch {
      // A rail that fails to load is a degraded view, not a broken screen —
      // the conversation on screen keeps working.
      setConversations([]);
    } finally {
      setLoadingConversations(false);
    }
  }, [agentId]);

  useEffect(() => {
    void refreshConversations();
  }, [refreshConversations]);

  // Abort anything still running when the screen goes away.
  useEffect(
    () => () => {
      streamAbort.current?.abort();
      replayAbort.current?.abort();
    },
    []
  );

  const routeEvent = useCallback((cid: string, event: StreamEvent) => {
    const s = store.getState();
    const agent = (event.agent || 'system').toLowerCase();

    if (event.type === 'token') {
      if (agent.includes(REPLY_AGENT)) {
        s.appendStreaming(cid, event.content || '');
        return;
      }
      // Fold a run of tokens from one agent into a single log entry, so the
      // pane shows a paragraph rather than one row per chunk.
      const entries = s.logs[cid] || [];
      const last = entries[entries.length - 1];
      if (last && last.type === 'token' && last.agent === (event.agent || 'system')) {
        s.appendToLastLog(cid, event.content || '');
        return;
      }
    }

    s.addLog(cid, toLogEntry(event));
  }, [store]);

  const runTurn = useCallback(
    async (cid: string, text: string, userTurnId: string) => {
      const messageId = userTurnId;
      const controller = new AbortController();
      streamAbort.current = controller;

      // A replay resolving into a conversation that has just started streaming
      // would overwrite the live log; the store guards against it, but stopping
      // the request is cheaper than discarding its result.
      replayAbort.current?.abort();

      store.getState().beginStream(cid, messageId);

      await streamChat(
        { agentId, message: text, messageId, conversationId: cid === NEW_CONVERSATION ? '' : cid },
        {
          onEvent: (event) => routeEvent(cid, event),
          onComplete: (event) => {
            const s = store.getState();
            s.finishStreaming(cid);
            s.setThinking(cid, false);

            // A new conversation only gets its real id here, so move everything
            // under that key before anything else reads it.
            const assigned = event.conversationId;
            if (assigned && cid === NEW_CONVERSATION) {
              s.adoptConversationId(NEW_CONVERSATION, assigned);
            }
            s.endStream();
            inFlight.current = false;
            void refreshConversations();
            void queryClient.invalidateQueries({ queryKey: ['sidebar-recent-history'] });
          },
          onError: (message) => {
            const s = store.getState();
            s.finishStreaming(cid);
            s.setThinking(cid, false);
            s.addTurn(cid, {
              id: newId(),
              role: 'assistant',
              content: message,
              ts: new Date().toISOString(),
              error: true,
              retryMessage: text,
            });
            s.endStream();
            inFlight.current = false;
          },
        },
        controller.signal
      );
    },
    [agentId, queryClient, refreshConversations, routeEvent, store]
  );

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      // Guards a double submit and, in development, React's deliberate
      // double-invocation of effects.
      if (!trimmed || inFlight.current) return;
      inFlight.current = true;

      const s = store.getState();
      const cid = s.activeConversationId;
      const userTurnId = newId();

      s.addTurn(cid, { id: userTurnId, role: 'user', content: trimmed, ts: new Date().toISOString() });
      await runTurn(cid, trimmed, userTurnId);
    },
    [runTurn, store]
  );

  const retry = useCallback(
    async (turnId: string) => {
      const s = store.getState();
      const cid = s.activeConversationId;
      const turns = s.messages[cid] || [];
      const failed = turns.find((t) => t.id === turnId);
      if (!failed?.retryMessage || inFlight.current) return;
      inFlight.current = true;

      // Drop the failed bubble; the retry replaces it rather than stacking.
      s.setTurns(cid, turns.filter((t) => t.id !== turnId));
      const userTurnId = newId();
      await runTurn(cid, failed.retryMessage, userTurnId);
    },
    [runTurn, store]
  );

  const selectConversation = useCallback(
    async (conversationId: string) => {
      const s = store.getState();
      if (s.activeConversationId === conversationId) return;

      replayAbort.current?.abort();
      const controller = new AbortController();
      replayAbort.current = controller;

      s.setActiveConversation(conversationId);

      try {
        const history = await getChatHistory(conversationId);
        // The user may have moved on again while this was in flight.
        if (store.getState().activeConversationId !== conversationId) return;

        const turns: ChatTurn[] = history.map((m, i) => ({
          id: m.messageId || `history-${conversationId}-${i}`,
          role: m.role,
          content: m.content,
          ts: '',
        }));
        s.setTurns(conversationId, turns);

        // Replay the log for the most recent turn — the one the reply on screen
        // came from. Older turns keep their logs server-side but there is
        // nowhere in this layout to show more than one at a time.
        const lastUser = [...history].reverse().find((m) => m.role === 'user' && m.messageId);
        if (!lastUser?.messageId) {
          s.replaceLogs(conversationId, []);
          return;
        }
        const logs = await fetchTurnLogs(conversationId, lastUser.messageId, controller.signal);
        s.replaceLogs(conversationId, logs);
      } catch {
        // An aborted or failed replay leaves the panes as they are.
      }
    },
    [store]
  );

  const startNewChat = useCallback(() => {
    replayAbort.current?.abort();
    const s = store.getState();
    s.setActiveConversation(NEW_CONVERSATION);
    s.resetConversation(NEW_CONVERSATION);
  }, [store]);

  return {
    conversations,
    loadingConversations,
    refreshConversations,
    send,
    retry,
    selectConversation,
    startNewChat,
  };
}
