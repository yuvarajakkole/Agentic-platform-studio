import { useMemo, useState } from 'react';
import { AlertCircle, Check, Loader2, RefreshCw, Search, Wrench } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { TELCO_MCP_SERVER_URL } from '@/config/runtimeConfig';
import type { Tool } from '@/types/agent';
import ConnectServerForm from './ConnectServerForm';

interface ToolPickerProps {
  tools: Tool[];
  selected: Set<string>;
  onToggle: (name: string) => void;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  /** Tools the drafter matched to a capability — worth pointing out. */
  matched: Set<string>;
}

/**
 * The live tool catalogue, ticked according to what the draft matched.
 *
 * Everything here comes from the user's own MCP connections. The reference
 * design we were given shows a hardcoded demo list (Web Search, Calculator,
 * Translator); rendering anything like that would let someone build an agent
 * around a tool that does not exist in their estate.
 *
 * A catalogue that fails to load is shown inline and does not block creation —
 * the agent can be created with no tools and have them added later, which is a
 * better outcome than a dead end on the way to a working agent.
 */
const ToolPicker = ({
  tools,
  selected,
  onToggle,
  loading,
  error,
  onRetry,
  matched,
}: ToolPickerProps) => {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'core' | 'connectors'>('core');

  // Same split as the Live Connections page: anything served by the built-in
  // MCP server, versus servers this account added itself.
  const isCore = (t: Tool) => t.url === TELCO_MCP_SERVER_URL;
  const coreCount = tools.filter(isCore).length;
  const connectorCount = tools.length - coreCount;

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const inTab = tools.filter((t) => (tab === 'core' ? isCore(t) : !isCore(t)));
    const list = needle
      ? inTab.filter(
          (t) =>
            t.name.toLowerCase().includes(needle) ||
            (t.description || '').toLowerCase().includes(needle)
        )
      : inTab;
    // Matched tools first, then selected, then the rest — so the ones the draft
    // relies on are visible without scrolling.
    return [...list].sort((a, b) => {
      const rank = (t: Tool) => (matched.has(t.name) ? 0 : selected.has(t.name) ? 1 : 2);
      return rank(a) - rank(b) || a.name.localeCompare(b.name);
    });
  }, [tools, query, matched, selected, tab]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading your connected tools…
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-warning/30 bg-warning/5 p-3">
        <div className="flex items-start gap-2">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-foreground">Couldn't load your tools</p>
            <p className="mt-0.5 break-words text-xs text-muted-foreground">{error}</p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              You can still create the agent and connect tools afterwards.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={onRetry} className="h-7 shrink-0 gap-1.5 text-xs">
            <RefreshCw className="h-3 w-3" />
            Retry
          </Button>
        </div>
      </div>
    );
  }

  if (!tools.length) {
    return (
      <p className="rounded-lg border border-border bg-card px-3 py-6 text-center text-xs text-muted-foreground">
        No tools are connected yet. Add them in the Tools repository, then come back.
      </p>
    );
  }

  const TabButton = ({ id, label, count }: { id: 'core' | 'connectors'; label: string; count: number }) => (
    <button
      type="button"
      onClick={() => setTab(id)}
      className={cn(
        'border-b-2 px-3 py-1.5 text-xs font-medium transition-colors',
        tab === id
          ? 'border-primary text-primary'
          : 'border-transparent text-muted-foreground hover:text-foreground'
      )}
    >
      {label}
      <span className="ml-1.5 text-[11px] text-muted-foreground">{count}</span>
    </button>
  );

  return (
    <div className="space-y-2">
      <div className="flex border-b border-border">
        <TabButton id="core" label="Built-in tools" count={coreCount} />
        <TabButton id="connectors" label="Your connectors" count={connectorCount} />
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${tools.length} connected tools`}
          className="h-8 pl-8 text-xs"
        />
      </div>

      <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
        {visible.map((tool) => {
          const isSelected = selected.has(tool.name);
          const isMatched = matched.has(tool.name);
          return (
            <button
              key={tool.name}
              type="button"
              onClick={() => onToggle(tool.name)}
              className={cn(
                'flex w-full items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors',
                isSelected
                  ? 'border-primary/40 bg-primary/5'
                  : 'border-border bg-card hover:bg-secondary/60'
              )}
            >
              <span
                className={cn(
                  'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                  isSelected ? 'border-primary bg-primary text-primary-foreground' : 'border-border'
                )}
              >
                {isSelected && <Check className="h-3 w-3" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-xs font-medium text-foreground">{tool.name}</span>
                  {isMatched && (
                    <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                      used by a capability
                    </span>
                  )}
                </span>
                {tool.description && (
                  <span className="mt-0.5 block line-clamp-2 text-xs text-muted-foreground">
                    {tool.description}
                  </span>
                )}
              </span>
              <Wrench className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground/50" />
            </button>
          );
        })}
        {visible.length === 0 && (
          <p className="px-2 py-5 text-center text-xs text-muted-foreground">
            {query
              ? `No tools match “${query}”.`
              : tab === 'connectors'
                ? 'No connectors of your own yet.'
                : 'No built-in tools are available.'}
          </p>
        )}
      </div>

      {/* Offered where the gap is, so adding a server never costs you a
          half-designed workforce. */}
      {tab === 'connectors' && (
        <ConnectServerForm compact onConnected={onRetry} />
      )}
    </div>
  );
};

export default ToolPicker;
