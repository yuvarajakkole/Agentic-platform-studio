import { useState, useEffect, useCallback, useRef } from 'react';
import { Plus, Search, Wrench, Trash2, Users, CreditCard, BookOpen, Activity, Briefcase, Server, Globe, Loader2, AlertCircle, LayoutGrid, ChevronDown, ChevronUp, Code2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AppLayout from '@/components/AppLayout';
import { cn } from '@/lib/utils';
import { Tool } from '@/types/agent';
import { toast } from 'sonner';
import { fetchAllTools } from '@/config/defaultTools';
import { TELCO_MCP_SERVER_URL } from '@/config/runtimeConfig';
import { deleteConnector, type Connector } from '@/lib/connectorsApi';
import ConnectServerForm from '@/components/agent-create/ConnectServerForm';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const getCategoryIcon = (category?: string, className = 'w-[18px] h-[18px] text-primary') => {
  switch (category) {
    case 'CRM': return <Users className={className} />;
    case 'OCS': return <CreditCard className={className} />;
    case 'Knowledge Base': return <BookOpen className={className} />;
    case 'Analytics': return <Activity className={className} />;
    case 'Case Management': return <Briefcase className={className} />;
    case 'EPC': return <Server className={className} />;
    default: return <Wrench className={className} />;
  }
};

const Tools = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [tools, setTools] = useState<Tool[]>([]);
  const [activeTab, setActiveTab] = useState<'core' | 'connectors'>('core');
  const [activeCategory, setActiveCategory] = useState<string>('All Tools');
  const [expandedTools, setExpandedTools] = useState<Set<number>>(new Set());
  const [showAdd, setShowAdd] = useState(false);
  const [connectors, setConnectors] = useState<Connector[]>([]);
  const [disconnecting, setDisconnecting] = useState<Connector | null>(null);
  // Radix keeps the dialog mounted while it animates out, so reading the name
  // straight from `disconnecting` flashed "Disconnect ?" with a blank name on
  // the way closed. Hold the last target so the text stays put until it goes.
  const lastTarget = useRef<Connector | null>(null);
  if (disconnecting) lastTarget.current = disconnecting;
  const confirmTarget = disconnecting ?? lastTarget.current;
  const [isLoadingCore, setIsLoadingCore] = useState(true);
  const [coreError, setCoreError] = useState<string | null>(null);

  const loadEverything = useCallback(async () => {
    try {
      setIsLoadingCore(true);
      setCoreError(null);
      // fetchAllTools has to load the connectors to fetch their tools, so it
      // hands them back rather than this page asking for the same list again.
      const { tools: all, connectors: saved, connectorErrors } = await fetchAllTools();
      setTools(all);
      setConnectors(saved);
      if (connectorErrors.length) {
        toast.warning(`Couldn't reach ${connectorErrors.join(', ')}.`);
      }
    } catch {
      setCoreError('Telco Ecosystem MCP server or built-in tools are currently unavailable.');
    } finally {
      setIsLoadingCore(false);
    }
  }, []);

  useEffect(() => {
    void loadEverything();
  }, [loadEverything]);

  const filteredTools = tools.filter(t =>
    t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    t.description.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const coreTools = filteredTools.filter(t => t.url === TELCO_MCP_SERVER_URL);
  const connectorTools = filteredTools.filter(t => t.url !== TELCO_MCP_SERVER_URL);

  const coreGroups = coreTools.reduce((acc, tool) => {
    const cat = tool.category || 'Uncategorized';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(tool);
    return acc;
  }, {} as Record<string, Tool[]>);

  /**
   * Disconnect a whole server.
   *
   * Confirmed first, because it takes away every tool that server provides and
   * any agent already using one of them loses it. The dialog names the server
   * and the count so the size of the action is visible before it happens.
   */
  const disconnect = async (connector: Connector) => {
    setDisconnecting(null);
    try {
      await deleteConnector(connector.id);
      toast.success(`${connector.name} disconnected.`);
      await loadEverything();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not disconnect that server.');
    }
  };

  const toggleExpanded = (index: number) => {
    setExpandedTools(prev => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const renderToolCard = (tool: Tool, showUrl: boolean) => {
    const realIdx = tools.indexOf(tool);
    const isExpanded = expandedTools.has(realIdx);
    const hasSchema = tool.inputSchema?.properties && Object.keys(tool.inputSchema.properties).length > 0;
    const requiredArgs: string[] = tool.inputSchema?.required ?? [];
    // Core tools are in this list because the MCP handshake succeeded, so they
    // are genuinely live. A connector someone typed in has never been reached,
    // and saying "connected" about it would be a claim the page cannot back.
    const isVerifiedLive = !showUrl;

    return (
      <div key={realIdx} className="bg-card rounded-lg border border-border overflow-hidden hover:border-primary/40 transition-colors">
        <div className="p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-md bg-secondary flex items-center justify-center flex-shrink-0">
                {showUrl ? <Globe className="w-[18px] h-[18px] text-primary" /> : getCategoryIcon(tool.category)}
              </div>
              <div className="min-w-0">
                <h3 className="font-mono text-sm font-medium text-foreground break-words">{tool.name}</h3>
                <div className="mt-1 flex items-center gap-2 flex-wrap">
                  {isVerifiedLive ? (
                    <span className="flex items-center gap-1.5 text-[11px] text-success">
                      <span className="w-1.5 h-1.5 rounded-full bg-success" />
                      Connected
                    </span>
                  ) : (
                    <span className="text-[10px] font-medium tracking-wide uppercase bg-secondary text-muted-foreground px-1.5 py-0.5 rounded">
                      {tool.toolType}
                    </span>
                  )}
                  {tool.category && !showUrl && (
                    <span className="text-[11px] text-muted-foreground">{tool.category}</span>
                  )}
                  {showUrl && tool.url && (
                    <span className="font-mono text-[11px] text-muted-foreground break-words">{tool.url}</span>
                  )}
                </div>
              </div>
            </div>

          </div>

          {/* Not clamped. The description is the only thing on the card that
              says what the tool actually does. */}
          {tool.description && (
            <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground max-w-[120ch]">
              {tool.description}
            </p>
          )}

          {hasSchema && (
            <div className="mt-3 pt-3 border-t border-border flex items-center justify-between gap-3 flex-wrap">
              <p className="text-[11px] text-muted-foreground">
                {requiredArgs.length > 0 ? (
                  <>Needs <span className="font-mono text-foreground">{requiredArgs.join(', ')}</span></>
                ) : (
                  'No required arguments'
                )}
              </p>
              <button
                onClick={() => toggleExpanded(realIdx)}
                className="flex items-center gap-1.5 text-[11px] font-medium text-foreground border border-border rounded-md px-2.5 py-1 hover:bg-secondary transition-colors"
              >
                <Code2 className="w-3 h-3" />
                {isExpanded ? 'Hide parameters' : 'View parameters'}
                {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            </div>
          )}
        </div>

        {/* Collapsible Schema Section */}
        {isExpanded && hasSchema && (
          <div className="bg-secondary/40 border-t border-border p-4 animate-in slide-in-from-top-2 duration-200">
            <p className="text-[11px] font-semibold text-muted-foreground mb-2.5 uppercase tracking-wider">Parameters</p>
            <div className="flex flex-col gap-2">
              {Object.entries(tool.inputSchema.properties).map(([key, prop]: [string, any]) => (
                <div key={key} className="bg-card border border-border rounded-md px-3 py-2.5 flex flex-col gap-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[12px] font-medium text-foreground">{key}</span>
                    <span className="text-[10px] bg-secondary px-1.5 py-0.5 rounded text-muted-foreground">{prop.type}</span>
                    {tool.inputSchema?.required?.includes(key) && (
                      <span className="text-[10px] font-medium text-warning">required</span>
                    )}
                  </div>
                  {prop.description && (
                    <span className="text-[12px] leading-relaxed text-muted-foreground">{prop.description}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <AppLayout>
      <div className="space-y-6 animate-fade-in">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="page-header">Live Connections</h1>
            <p className="page-subtitle">
              The systems your agents can actually reach. Everything here is a real
              connection &mdash; agents can only be given tools from this list.
            </p>
          </div>
          <Button onClick={() => setShowAdd(true)} className="shrink-0">
            <Plus className="w-4 h-4 mr-2" />
            Add connector
          </Button>
        </div>

        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search by name or description..." value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 bg-card" />
        </div>

        {/* Custom Tabs */}
        <div className="flex border-b border-border overflow-x-auto hide-scrollbar">
          <button
            onClick={() => setActiveTab('core')}
            className={cn(
              "px-4 py-2 font-medium text-sm whitespace-nowrap border-b-2 transition-colors duration-200",
              activeTab === 'core'
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"
            )}
          >
            Built-in tools
            <span className="ml-2 text-[11px] text-muted-foreground">{coreTools.length}</span>
          </button>
          <button
            onClick={() => setActiveTab('connectors')}
            className={cn(
              "px-4 py-2 font-medium text-sm whitespace-nowrap border-b-2 transition-colors duration-200",
              activeTab === 'connectors'
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"
            )}
          >
            Your connectors
            <span className="ml-2 text-[11px] text-muted-foreground">{connectors.length}</span>
          </button>
        </div>

        {showAdd && (
          <div className="animate-slide-up">
            <ConnectServerForm
              onConnected={() => {
                setShowAdd(false);
                void loadEverything();
              }}
            />
          </div>
        )}

        <div className="mt-6">
          {activeTab === 'core' && (
            <div className="space-y-6 animate-fade-in">
              {isLoadingCore ? (
                <div className="flex flex-col items-center justify-center py-16 bg-card rounded-lg border border-border">
                  <Loader2 className="w-6 h-6 text-primary animate-spin mb-3" />
                  <p className="text-sm text-muted-foreground">Connecting to the Telco Ecosystem MCP server&hellip;</p>
                </div>
              ) : coreError ? (
                <div className="flex flex-col items-center justify-center py-16 bg-card rounded-lg border border-destructive/30 text-center px-4">
                  <AlertCircle className="w-6 h-6 text-destructive mb-3" />
                  <h3 className="text-base font-semibold text-foreground mb-1.5">Couldn&rsquo;t reach the tool server</h3>
                  <p className="text-sm text-muted-foreground max-w-md">{coreError}</p>
                  <p className="text-xs text-muted-foreground mt-2">
                    Until it responds, agents can&rsquo;t be given any built-in tools.
                  </p>
                  <Button variant="outline" onClick={() => window.location.reload()} className="mt-5">
                    Try again
                  </Button>
                </div>
              ) : (
                (() => {
                  const categories = ['All Tools', ...Object.keys(coreGroups).sort()];
                  const displayedTools = activeCategory === 'All Tools' 
                    ? coreTools 
                    : coreGroups[activeCategory] || [];

                  return (
                    <div className="flex flex-col md:flex-row gap-5 items-start">
                      {/* Sidebar */}
                      <div className="w-full md:w-52 shrink-0 space-y-0.5">
                        {categories.map(cat => {
                          const count = cat === 'All Tools' ? coreTools.length : (coreGroups[cat]?.length || 0);
                          const isSelected = activeCategory === cat;
                          return (
                            <button
                              key={cat}
                              onClick={() => setActiveCategory(cat)}
                              className={cn(
                                "w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md text-[13px] font-medium transition-colors",
                                isSelected
                                  ? "bg-primary/10 text-primary"
                                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                              )}
                            >
                              <div className="flex items-center gap-2">
                                {cat !== 'All Tools'
                                  ? getCategoryIcon(cat, cn('w-4 h-4', isSelected ? 'text-primary' : 'text-muted-foreground'))
                                  : <LayoutGrid className={cn('w-4 h-4', isSelected ? 'text-primary' : 'text-muted-foreground')} />}
                                <span>{cat}</span>
                              </div>
                              <span className={cn(
                                "text-[10px] px-1.5 py-0.5 rounded-full",
                                isSelected ? "bg-primary/20 text-primary" : "bg-secondary text-muted-foreground"
                              )}>
                                {count}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Main Content Area */}
                      <div className="flex-1 min-w-0 w-full">
                        <div className="flex flex-col gap-2.5">
                          {displayedTools.map(t => renderToolCard(t, false))}
                        </div>
                        {displayedTools.length === 0 && (
                          <div className="text-center py-16 bg-card rounded-lg border border-dashed border-border">
                            <Wrench className="w-7 h-7 text-muted-foreground mx-auto mb-3 opacity-40" />
                            <p className="text-sm text-muted-foreground">No tools matched your search.</p>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()
              )}
            </div>
          )}

          {activeTab === 'connectors' && (
            <div className="space-y-4 animate-fade-in">
              {connectors.length > 0 && (
                <div className="flex flex-col gap-2">
                  {connectors.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3"
                    >
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-success" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground">{c.name}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-muted-foreground break-words">
                          {c.url}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {c.toolCount} tools
                      </span>
                      {/* The only removal control on this page, on the only
                          thing that can actually be removed. */}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setDisconnecting(c)}
                        className="shrink-0 gap-1.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Disconnect
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {connectors.length > 0 ? (
                <div className="flex flex-col gap-2.5">
                  {connectorTools.map(t => renderToolCard(t, true))}
                </div>
              ) : (
                <div className="text-center py-16 bg-card rounded-lg border border-dashed border-border flex flex-col items-center">
                  <Globe className="w-7 h-7 text-primary mb-3" />
                  <h3 className="text-base font-semibold text-foreground mb-1.5">No connectors of your own yet</h3>
                  <p className="text-sm text-muted-foreground max-w-sm mb-5">
                    Point the Studio at any MCP server and its tools become available
                    to every agent you build, alongside the built-in ones.
                  </p>
                  <Button onClick={() => setShowAdd(true)}>
                    <Plus className="w-4 h-4 mr-2" />
                    Add connector
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <AlertDialog open={disconnecting !== null} onOpenChange={(open) => !open && setDisconnecting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect {confirmTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes all {confirmTarget?.toolCount} tools it provides. Any agent using one of
              them will lose it. You can connect the server again afterwards.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => disconnecting && disconnect(disconnecting)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
};

export default Tools;
