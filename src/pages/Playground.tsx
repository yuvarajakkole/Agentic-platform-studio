import { useState, useRef, useEffect } from 'react';
import { ArrowLeft, Send, Bot, User, Mic, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import AppLayout from '@/components/AppLayout';
import { useAgentStore } from '@/stores/agentStore';
import { sendChatMessage } from '@/lib/chatApi';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { toast } from 'sonner';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

const Playground = () => {
  const { agents, fetchAgentsFromDB } = useAgentStore();
  const [selectedAgent, setSelectedAgent] = useState<string>('');
  const [input, setInput] = useState('');
  const [conversationId, setConversationId] = useState('');
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      role: 'assistant',
      content: 'Select an agent above and ask a question to start the conversation.',
      timestamp: new Date(),
    },
  ]);
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    fetchAgentsFromDB();
  }, [fetchAgentsFromDB]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Reset conversation when agent changes
  const handleAgentChange = (agentId: string) => {
    setSelectedAgent(agentId);
    setConversationId('');
    setMessages([
      {
        id: '1',
        role: 'assistant',
        content: 'Ask your agent a question to start the conversation.',
        timestamp: new Date(),
      },
    ]);
  };

  const handleSend = async () => {
    if (!input.trim() || !selectedAgent || isLoading) return;

    const userMsg = input.trim();
    setInput('');

    // Optimistic: show user message immediately
    setMessages(prev => [...prev, {
      id: Date.now().toString(),
      role: 'user',
      content: userMsg,
      timestamp: new Date(),
    }]);
    setIsLoading(true);

    try {
      // Call the real vizuallib Orchestrator backend
      const response = await sendChatMessage(selectedAgent, userMsg, conversationId);

      // Track conversation ID for multi-turn context
      if (response.conversationId) {
        setConversationId(response.conversationId);
      }

      setMessages(prev => [...prev, {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: response.reply,
        timestamp: new Date(),
      }]);
    } catch (err: any) {
      const errorMsg = err?.message || 'Failed to reach the agent. Make sure the backend is running.';
      setMessages(prev => [...prev, {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: `⚠️ ${errorMsg}`,
        timestamp: new Date(),
      }]);
      toast.error('Chat Error', { description: errorMsg });
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <AppLayout>
      <div className="h-[calc(100vh-8rem)] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-4">
            <Link to="/agents">
              <button className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
                <ArrowLeft className="w-4 h-4" />
                Back to Agents
              </button>
            </Link>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-muted-foreground">Agent</span>
            <Select value={selectedAgent} onValueChange={handleAgentChange}>
              <SelectTrigger className="w-64 bg-card border-border">
                <SelectValue placeholder="Select an agent" />
              </SelectTrigger>
              <SelectContent className="bg-card border-border">
                {agents.map((agent) => (
                  <SelectItem key={agent.id} value={agent.id}>
                    {agent.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="mb-4">
          <h1 className="text-2xl font-bold text-foreground">Agent Chat</h1>
          <p className="text-muted-foreground">
            Chat with your agent in real time and review the full conversation history.
          </p>
        </div>

        {/* Chat Container */}
        <div className="flex-1 bg-card rounded-xl border border-border/50 flex flex-col overflow-hidden">
          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {messages.map((message) => (
              <div
                key={message.id}
                className={cn(
                  "flex gap-4 animate-slide-up",
                  message.role === 'user' && "flex-row-reverse"
                )}
              >
                <div className={cn(
                  "w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0",
                  message.role === 'assistant'
                    ? "bg-primary/10"
                    : "bg-secondary"
                )}>
                  {message.role === 'assistant' ? (
                    <Bot className="w-5 h-5 text-primary" />
                  ) : (
                    <User className="w-5 h-5 text-muted-foreground" />
                  )}
                </div>
                <div className={cn(
                  "max-w-[70%] space-y-1",
                  message.role === 'user' && "text-right"
                )}>
                  <div className={cn(
                    "inline-block p-4 rounded-2xl",
                    message.role === 'assistant'
                      ? "bg-secondary/50 text-foreground"
                      : "bg-primary text-primary-foreground"
                  )}>
                    <p className="text-sm whitespace-pre-wrap">{message.content}</p>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {format(message.timestamp, 'HH:mm')}
                  </p>
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex gap-4 animate-slide-up">
                <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                  <Bot className="w-5 h-5 text-primary" />
                </div>
                <div className="bg-secondary/50 rounded-2xl p-4 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-primary/70" />
                  <span className="text-sm text-muted-foreground">Thinking...</span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div className="p-4 border-t border-border">
            <div className="relative">
              <Textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={selectedAgent ? "Message your agent..." : "Select an agent first..."}
                disabled={!selectedAgent || isLoading}
                className="min-h-[80px] pr-24 bg-secondary/30 border-border focus:border-primary resize-none"
              />
              <div className="absolute bottom-3 right-3 flex items-center gap-2">
                <Button
                  onClick={handleSend}
                  disabled={!input.trim() || !selectedAgent || isLoading}
                  size="icon"
                  className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-full w-10 h-10"
                >
                  <Send className="w-4 h-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground hover:text-foreground"
                  disabled={!selectedAgent}
                >
                  <Mic className="w-4 h-4 mr-1" />
                  Voice mode
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Press Enter to send, Shift + Enter to add a new line, or open voice mode for a live conversation.
            </p>
          </div>
        </div>
      </div>
    </AppLayout>
  );
};

export default Playground;
