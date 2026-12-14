import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bot, PanelLeft, PanelRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { deleteConversation } from '@/lib/chatApi';
import { useAgentChat } from '@/hooks/useAgentChat';
import {
  NEW_CONVERSATION,
  useActiveConversationId,
  useActiveLogs,
  useActiveMessages,
  useChatStore,
  useIsStreaming,
  useIsThinking,
  useStreamingText,
} from '@/stores/chatStore';
import ChatPane from './ChatPane';
import ConversationRail from './ConversationRail';
import LogPane from './LogPane';

interface AgentChatShellProps {
  agentId: string;
  agentName: string;
  agentDescription: string;
  agentDomain: string;
}

/**
 * Three panes: conversation history, the chat, and the live execution log.
 *
 * Sizing is the fiddly part. This sits inside AppLayout, which supplies the
 * application sidebar and normally pads its content — the chat route opts out
 * of that padding and claims the full viewport height instead. Only the two
 * inner lists scroll; the frame itself never does, so the app sidebar and the
 * composer stay put while a reply streams in.
 */
const AgentChatShell = ({
  agentId,
  agentName,
  agentDescription,
  agentDomain,
}: AgentChatShellProps) => {
  const queryClient = useQueryClient();
  const [railOpen, setRailOpen] = useState(true);
  const [logsCollapsed, setLogsCollapsed] = useState(false);
  const [searchParams] = useSearchParams();

  const {
    conversations,
    loadingConversations,
    refreshConversations,
    send,
    retry,
    selectConversation,
    startNewChat,
  } = useAgentChat(agentId);

  const activeConversationId = useActiveConversationId();
  const messages = useActiveMessages();
  const logs = useActiveLogs();
  const streamingText = useStreamingText();
  const isThinking = useIsThinking();
  const isStreaming = useIsStreaming();
  const routedConversationId = searchParams.get('conversationId');
  const startFresh = searchParams.get('new') === '1';

  useEffect(() => {
    if (routedConversationId) {
      void selectConversation(routedConversationId);
    } else if (startFresh) {
      startNewChat();
    }
  }, [routedConversationId, startFresh, selectConversation, startNewChat]);

  const handleDelete = async (conversationId: string) => {
    try {
      await deleteConversation(conversationId);
      void queryClient.invalidateQueries({ queryKey: ['sidebar-recent-history'] });
    } finally {
      if (conversationId === activeConversationId) startNewChat();
      await refreshConversations();
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-card px-4">
        <Button variant="ghost" size="icon" asChild className="h-8 w-8" aria-label="Back to agents">
          <Link to="/agents">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={() => setRailOpen((v) => !v)}
          aria-label={railOpen ? 'Hide conversations' : 'Show conversations'}
        >
          <PanelLeft className="h-4 w-4" />
        </Button>

        <div className="flex min-w-0 items-center gap-2.5">
          <span className="rounded-lg bg-primary/10 p-1.5 text-primary">
            <Bot className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight text-foreground">
              {agentName}
            </p>
            <p className="truncate text-xs leading-tight text-muted-foreground">
              {agentDomain ? `${agentDomain} • ` : ''}Agent Orchestrator
            </p>
          </div>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <span
            className={cn(
              'flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
              isThinking ? 'bg-warning/15 text-warning' : 'bg-success/15 text-success'
            )}
          >
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full bg-current',
                isThinking && 'animate-pulse'
              )}
            />
            {isThinking ? 'Working' : 'Online'}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => setLogsCollapsed((v) => !v)}
            aria-label={logsCollapsed ? 'Show execution log' : 'Hide execution log'}
          >
            <PanelRight className="h-4 w-4" />
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 gap-3 p-3">
        <div
          className={cn(
            'h-full shrink-0 overflow-hidden transition-all duration-300',
            // The two side panes give ground first on narrower screens: at
            // 1280 the app sidebar plus two fixed panes leave the conversation
            // itself uncomfortably thin.
            railOpen ? 'w-56 xl:w-72' : 'w-0'
          )}
        >
          <ConversationRail
            conversations={conversations}
            activeId={activeConversationId}
            loading={loadingConversations}
            onSelect={selectConversation}
            onNewChat={startNewChat}
            onDelete={handleDelete}
          />
        </div>

        <div className="min-w-0 flex-1">
          <ChatPane
            agentName={agentName}
            agentDescription={agentDescription}
            messages={messages}
            streamingText={streamingText}
            isThinking={isThinking}
            isStreaming={isStreaming}
            onSend={send}
            onRetry={retry}
          />
        </div>

        <div
          className={cn(
            'h-full shrink-0 transition-all duration-300',
            logsCollapsed ? 'w-[60px]' : 'w-[320px] xl:w-[400px]'
          )}
        >
          <LogPane
            logs={logs}
            isThinking={isThinking}
            collapsed={logsCollapsed}
            onToggleCollapse={() => setLogsCollapsed((v) => !v)}
            onClear={() =>
              useChatStore.getState().clearLogs(activeConversationId || NEW_CONVERSATION)
            }
          />
        </div>
      </div>
    </div>
  );
};

export default AgentChatShell;
