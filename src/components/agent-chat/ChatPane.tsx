import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { AlertCircle, Check, Copy, RotateCw, Send, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { ChatTurn } from '@/stores/chatStore';
import Markdown from './Markdown';

interface ChatPaneProps {
  agentName: string;
  agentDescription: string;
  messages: ChatTurn[];
  streamingText: string;
  isThinking: boolean;
  isStreaming: boolean;
  onSend: (text: string) => void;
  onRetry: (turnId: string) => void;
}

const SUGGESTIONS = ['Hello!', 'What can you do?', 'Tell me about your capabilities'];

const CopyButton = ({ text }: { text: string }) => {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-6 gap-1 px-2 text-[11px] text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
      onClick={() => {
        void navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      {copied ? 'Copied' : 'Copy'}
    </Button>
  );
};

const ThinkingDots = () => (
  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary/60" />
    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary/60 [animation-delay:150ms]" />
    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary/60 [animation-delay:300ms]" />
    <span className="ml-1">Thinking</span>
  </div>
);

/** The middle pane: the conversation itself. */
const ChatPane = ({
  agentName,
  agentDescription,
  messages,
  streamingText,
  isThinking,
  isStreaming,
  onSend,
  onRetry,
}: ChatPaneProps) => {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  // Scroll the container itself, not scrollIntoView — that walks up the tree
  // and would scroll the whole app layout instead of just this pane.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, streamingText, isThinking]);

  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [draft]);

  const submit = () => {
    const text = draft.trim();
    if (!text || isStreaming) return;
    setDraft('');
    onSend(text);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const isEmpty = messages.length === 0 && !streamingText && !isThinking;

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-border/50 bg-card shadow-sm">
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-6">
        {isEmpty ? (
          <div className="mx-auto flex h-full max-w-lg flex-col items-center justify-center text-center">
            <div className="mb-4 rounded-2xl bg-primary/10 p-4">
              <Sparkles className="h-7 w-7 text-primary" />
            </div>
            <h2 className="mb-1.5 text-xl font-semibold text-foreground">Chat with {agentName}</h2>
            {agentDescription && (
              <p className="mb-5 text-sm text-muted-foreground">{agentDescription}</p>
            )}
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <Button key={s} variant="secondary" size="sm" onClick={() => onSend(s)}>
                  {s}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-4">
            {messages.map((turn) =>
              turn.role === 'user' ? (
                <div key={turn.id} className="flex justify-end">
                  <div className="max-w-[75%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm text-primary-foreground">
                    {turn.content}
                  </div>
                </div>
              ) : turn.error ? (
                <div
                  key={turn.id}
                  className="flex max-w-[85%] items-start gap-2 rounded-2xl rounded-bl-md border border-destructive/20 bg-destructive/10 px-4 py-3"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm text-destructive">{turn.content}</p>
                    {turn.retryMessage && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-2 h-7 gap-1.5 text-xs"
                        onClick={() => onRetry(turn.id)}
                      >
                        <RotateCw className="h-3 w-3" />
                        Retry
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div key={turn.id} className="group flex flex-col items-start">
                  <div className="max-w-[85%] rounded-2xl rounded-bl-md bg-secondary/50 px-4 py-2.5">
                    <Markdown>{turn.content}</Markdown>
                  </div>
                  <CopyButton text={turn.content} />
                </div>
              )
            )}

            {streamingText && (
              <div className="flex flex-col items-start">
                <div className="max-w-[85%] rounded-2xl rounded-bl-md bg-secondary/50 px-4 py-2.5">
                  <Markdown>{streamingText}</Markdown>
                </div>
              </div>
            )}

            {isThinking && !streamingText && (
              <div className="rounded-2xl rounded-bl-md bg-secondary/50 px-4 py-3">
                <ThinkingDots />
              </div>
            )}
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-border px-4 py-3">
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <Textarea
            ref={composerRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
            placeholder={`Message ${agentName}...`}
            disabled={isStreaming}
            className="max-h-[200px] min-h-[42px] flex-1 resize-none"
          />
          <Button
            size="icon"
            onClick={submit}
            disabled={!draft.trim() || isStreaming}
            aria-label="Send message"
            className={cn('h-[42px] w-[42px] shrink-0')}
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
        <p className="mt-1.5 text-center text-[11px] text-muted-foreground">
          Enter to send, Shift+Enter for a new line
        </p>
      </div>
    </div>
  );
};

export default ChatPane;
