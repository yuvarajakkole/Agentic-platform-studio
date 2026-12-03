import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Eraser, Terminal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { LogEntry } from '@/lib/chatStream';
import { formatAgentName, getAgentColor } from './agentColors';
import LogEntryView from './LogEntryView';

interface LogPaneProps {
  logs: LogEntry[];
  isThinking: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onClear: () => void;
}

interface LogGroup {
  agent: string;
  entries: LogEntry[];
}

/** Group consecutive entries by agent, so each layer reads as one block. */
const groupByAgent = (logs: LogEntry[]): LogGroup[] =>
  logs.reduce<LogGroup[]>((groups, entry) => {
    const last = groups[groups.length - 1];
    if (last && last.agent === entry.agent) {
      last.entries.push(entry);
    } else {
      groups.push({ agent: entry.agent, entries: [entry] });
    }
    return groups;
  }, []);

/** How far from the bottom still counts as "following along". */
const STICK_TO_BOTTOM_PX = 50;

/**
 * The third pane: what the agent is doing, while it does it.
 *
 * This is the half of the screen that did not exist before. The chat pane shows
 * the answer; this shows the six layers producing it — the plan and the
 * reasoning behind it, each tool call with its arguments and timing, and the
 * real error when something fails, which the reply itself will only ever
 * apologise for.
 */
const LogPane = ({ logs, isThinking, collapsed, onToggleCollapse, onClear }: LogPaneProps) => {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const groups = useMemo(() => groupByAgent(logs), [logs]);

  // Follow the stream, but stop the moment the user scrolls up to read
  // something — yanking them back to the bottom mid-sentence is worse than
  // letting the log run on without them.
  useEffect(() => {
    const el = bodyRef.current;
    if (!el || !autoScroll) return;
    el.scrollTop = el.scrollHeight;
  }, [logs, autoScroll]);

  const handleScroll = () => {
    const el = bodyRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setAutoScroll(distance < STICK_TO_BOTTOM_PX);
  };

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-label="Show execution log"
        className="flex h-full w-full flex-col items-center rounded-xl border border-border/50 bg-card pt-4 shadow-sm transition-colors hover:bg-secondary/40"
      >
        <span className="rounded-lg bg-primary/10 p-2.5 text-primary">
          <ChevronLeft className="h-5 w-5 rotate-180" />
        </span>
        <span
          className="mb-6 mt-auto rotate-180 bg-gradient-to-r from-accent to-primary bg-clip-text text-xs font-semibold uppercase tracking-widest text-transparent [writing-mode:vertical-lr]"
        >
          Execution Log
        </span>
        {isThinking && <span className="mb-4 h-2 w-2 animate-pulse rounded-full bg-success" />}
      </button>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-border/50 bg-card shadow-sm">
      <button
        type="button"
        onClick={onToggleCollapse}
        className="flex shrink-0 items-center gap-2 border-b border-border bg-secondary/60 px-3 py-2.5 text-left transition-colors hover:bg-secondary"
      >
        <Terminal className="h-4 w-4 text-primary" />
        <span className="bg-gradient-to-r from-accent to-primary bg-clip-text text-sm font-semibold text-transparent">
          Execution Log
        </span>
        <span className="text-xs text-muted-foreground">• Live</span>
        <ChevronLeft className="ml-auto h-4 w-4 text-muted-foreground" />
      </button>

      <div className="flex shrink-0 items-center gap-2 border-b border-border bg-muted/40 px-3 py-1.5 text-xs">
        <span
          className={cn(
            'h-2 w-2 rounded-full',
            isThinking ? 'animate-pulse bg-success' : 'bg-muted-foreground/40'
          )}
        />
        <span className={isThinking ? 'text-success' : 'text-muted-foreground'}>
          {isThinking ? 'Running' : 'Idle'}
        </span>
        <span className="ml-auto text-muted-foreground">
          {logs.length} {logs.length === 1 ? 'entry' : 'entries'}
        </span>
      </div>

      <div
        ref={bodyRef}
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-y-auto px-3 py-3"
      >
        {groups.length === 0 && !isThinking && (
          <p className="mt-8 px-2 text-center text-xs text-muted-foreground">
            Send a message and the agent's reasoning, tool calls and errors will appear here.
          </p>
        )}

        {groups.map((group, i) => (
          <div key={`${group.agent}-${i}`} className="mb-5 last:mb-2">
            <div
              className={cn(
                'mb-2 flex items-center gap-2 text-xs font-bold',
                getAgentColor(group.agent)
              )}
            >
              <span className="h-3 w-1 rounded-full bg-current opacity-50" />
              {formatAgentName(group.agent)}
            </div>
            <div className="space-y-2 border-l-2 border-border/60 pl-3">
              {group.entries.map((entry) => (
                <LogEntryView key={entry.id} entry={entry} />
              ))}
            </div>
          </div>
        ))}

        {isThinking && groups.length === 0 && (
          <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
            <span className="h-2 w-2 animate-ping rounded-full bg-primary" />
            Starting up...
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-border px-3 py-1.5 text-[11px] text-muted-foreground">
        <span>Auto-scroll: {autoScroll ? 'on' : 'paused'}</span>
        <Button
          variant="ghost"
          size="sm"
          onClick={onClear}
          disabled={logs.length === 0}
          className="h-6 gap-1 px-2 text-[11px]"
        >
          <Eraser className="h-3 w-3" />
          Clear
        </Button>
      </div>
    </div>
  );
};

export default LogPane;
