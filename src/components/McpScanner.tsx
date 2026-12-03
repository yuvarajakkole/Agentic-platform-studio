import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Server, Shield, Wrench, Loader2, Plus, Search, X, Settings2, ChevronDown, ChevronUp, Code2 } from 'lucide-react';
import { toast } from 'sonner';
import { Tool } from '@/types/agent';
import { withPersistenceApi } from '@/config/runtimeConfig';

interface DiscoveredTool {
  name: string;
  description?: string;
  sourceUrl: string;
  inputSchema?: any;
  transportType: 'sse' | 'streamable-http';
  headers?: Record<string, string>;
}

interface McpScannerProps {
  onToolsAdded: (tools: Tool[]) => void;
  existingTools: string[];
}

export const McpScanner = ({ onToolsAdded, existingTools }: McpScannerProps) => {
  const [serverUrl, setServerUrl] = useState('');
  const [transportType, setTransportType] = useState<'sse' | 'streamable-http'>('sse');
  const [customHeaders, setCustomHeaders] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<{ type: string; details: string; hint: string } | null>(null);

  // Accumulated tools from ALL scanned servers
  const [discoveredTools, setDiscoveredTools] = useState<DiscoveredTool[]>([]);
  const [selectedToolNames, setSelectedToolNames] = useState<string[]>([]);
  // Track which servers have been scanned
  const [scannedServers, setScannedServers] = useState<string[]>([]);
  // Track which tools have their schema expanded
  const [expandedTools, setExpandedTools] = useState<Set<string>>(new Set());

  const handleScan = async () => {
    if (!serverUrl) {
      toast.error('Please enter an MCP server URL');
      return;
    }

    setIsScanning(true);
    setError(null);

    
    // Parse headers if any
    const headers: Record<string, string> = {};
    if (customHeaders.trim()) {
      customHeaders.split('\n').forEach(line => {
        const [key, ...valueParts] = line.split(':');
        if (key && valueParts.length > 0) {
          headers[key.trim()] = valueParts.join(':').trim();
        }
      });
    }

    try {
      const response = await fetch(withPersistenceApi('mcp/list-tools'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serverUrl, transportType, headers }),
      });

      if (!response.ok) {
        const contentType = response.headers.get('content-type');
        if (contentType && contentType.includes('application/json')) {
          const errData = await response.json();
          throw errData.detail || { error: 'Failed to scan MCP server' };
        } else {
          const text = await response.text();
          throw { details: text || `Server responded with ${response.status}` };
        }
      }

      const contentType = response.headers.get('content-type');
      if (!contentType || !contentType.includes('application/json')) {
        throw new Error('Server did not return JSON');
      }

      const data = await response.json();

      if (data.tools && Array.isArray(data.tools)) {
        // Use the actual URL/transport that worked (backend may have adapted them)
        const actualUrl: string = data.url || serverUrl;
        const actualTransport: 'sse' | 'streamable-http' = data.transport || transportType;

        // Tag new tools with the WORKING source URL and transport type
        const newTools: DiscoveredTool[] = data.tools.map((t: any) => ({
          name: t.name,
          description: t.description,
          sourceUrl: actualUrl,
          inputSchema: t.inputSchema,
          transportType: actualTransport,
          headers: Object.keys(headers).length > 0 ? headers : undefined,
        }));

        // Accumulate: remove old tools from THIS server, then add the fresh list
        setDiscoveredTools(prev => [
          ...prev.filter(t => t.sourceUrl !== actualUrl && t.sourceUrl !== serverUrl),
          ...newTools,
        ]);

        // Track this server
        if (!scannedServers.includes(actualUrl)) {
          setScannedServers(prev => [...prev, actualUrl]);
        }

        // Update the input to show the actual working URL
        if (actualUrl !== serverUrl) {
          setServerUrl(actualUrl);
          setTransportType(actualTransport);
          toast.success(`Discovered ${data.tools.length} tools (auto-adapted to ${actualTransport} at ${new URL(actualUrl).pathname})`);
        } else {
          toast.success(`Discovered ${data.tools.length} tools from ${new URL(actualUrl).hostname}`);
        }
      } else {
        toast.info('No tools found on this server');
      }
    } catch (err: any) {
      console.error('Scan error:', err);
      if (err.errorType) {
        setError({
          type: err.errorType,
          details: err.details || err.error || 'Unknown error',
          hint: err.hint || 'Check URL and try again.'
        });
      } else {
        setError({
          type: 'unknown',
          details: err.details || err.message || 'Failed to connect to MCP server',
          hint: 'Verify the server URL is correct and the server is running.'
        });
      }
      toast.error('Scan failed');
    } finally {
      setIsScanning(false);
    }
  };

  const toggleTool = (name: string) => {
    setSelectedToolNames(prev =>
      prev.includes(name) ? prev.filter(t => t !== name) : [...prev, name]
    );
  };

  const toggleExpanded = (toolKey: string) => {
    setExpandedTools(prev => {
      const next = new Set(prev);
      if (next.has(toolKey)) next.delete(toolKey);
      else next.add(toolKey);
      return next;
    });
  };

  const handleAddTools = () => {
    // NOW we pass inputSchema and transportType through to the Tool object
    const toolsToAdd: Tool[] = discoveredTools
      .filter(t => selectedToolNames.includes(t.name))
      .map(t => ({
        name: t.name,
        description: t.description || `MCP tool from ${t.sourceUrl}`,
        url: t.sourceUrl,
        toolType: 'mcp' as const,
        inputSchema: t.inputSchema,
        transportType: t.transportType,
        headers: t.headers,
      }));

    onToolsAdded(toolsToAdd);

    // Remove added tools from discovered list (they're now in the roster)
    const addedNames = new Set(toolsToAdd.map(t => t.name));
    setDiscoveredTools(prev => prev.filter(t => !addedNames.has(t.name)));
    setSelectedToolNames([]);
    // Don't clear serverUrl – user may want to scan more
  };

  const clearServer = (url: string) => {
    setDiscoveredTools(prev => prev.filter(t => t.sourceUrl !== url));
    setScannedServers(prev => prev.filter(s => s !== url));
    setSelectedToolNames(prev => 
      prev.filter(name => !discoveredTools.some(t => t.sourceUrl === url && t.name === name))
    );
  };

  /** Extract parameter summary from inputSchema */
  const getParamSummary = (schema?: any): { count: number; required: number; params: {name: string; type: string; desc: string; required: boolean}[] } => {
    if (!schema || !schema.properties) return { count: 0, required: 0, params: [] };
    const props = schema.properties;
    const reqSet = new Set<string>(schema.required || []);
    const params = Object.entries(props).map(([name, def]: [string, any]) => ({
      name,
      type: def?.type || 'any',
      desc: def?.description || '',
      required: reqSet.has(name),
    }));
    return { count: params.length, required: reqSet.size, params };
  };

  // Group discovered tools by source server
  const toolsByServer = discoveredTools.reduce<Record<string, DiscoveredTool[]>>((acc, tool) => {
    if (!acc[tool.sourceUrl]) acc[tool.sourceUrl] = [];
    acc[tool.sourceUrl].push(tool);
    return acc;
  }, {});

  return (
    <div className="space-y-6 bg-secondary/10 p-6 rounded-xl border border-border/50">
      <div className="flex items-center gap-2 mb-2">
        <Server className="w-5 h-5 text-primary" />
        <h3 className="text-lg font-semibold">MCP Server Connector</h3>
      </div>
      
      <div className="space-y-4">
        <div className="flex items-center gap-4 text-sm font-medium">
          <label className="text-muted-foreground">Transport Type:</label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input 
              type="radio" 
              name="transportType" 
              checked={transportType === 'sse'} 
              onChange={() => setTransportType('sse')}
              className="w-4 h-4 accent-primary"
            />
            SSE (Default)
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input 
              type="radio" 
              name="transportType" 
              checked={transportType === 'streamable-http'} 
              onChange={() => setTransportType('streamable-http')}
              className="w-4 h-4 accent-primary"
            />
            Streamable HTTP (LangGraph)
          </label>
        </div>

        <div className="flex gap-3">
          <div className="relative flex-1">
            <Input
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder={transportType === 'sse' ? "e.g., https://mcp-server.example.com/sse" : "e.g., http://localhost:2024/mcp"}
              className="bg-card border-border pr-10 shadow-sm"
            />
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          </div>
          <Button 
            onClick={handleScan} 
            disabled={isScanning}
            className="bg-primary hover:bg-primary/90 min-w-[100px] shadow-glow"
          >
            {isScanning ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Shield className="w-4 h-4 mr-2" />}
            {isScanning ? 'Scanning...' : 'Scan Server'}
          </Button>
        </div>

        {/* Advanced Headers */}
        <div className="space-y-2">
          <button 
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-primary transition-colors"
          >
            {showAdvanced ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            <Settings2 className="w-3 h-3" />
            Advanced: Custom Headers
          </button>
          
          {showAdvanced && (
            <div className="space-y-2 p-3 bg-secondary/20 rounded-lg border border-border/50 animate-in fade-in slide-in-from-top-1 duration-200">
              <p className="text-[10px] text-muted-foreground leading-relaxed uppercase tracking-wider font-semibold">
                Custom Connection Headers (one per line, e.g. Authorization: Bearer ...)
              </p>
              <textarea
                value={customHeaders}
                onChange={(e) => setCustomHeaders(e.target.value)}
                placeholder={"Authorization: Bearer your-token-here\nX-Custom-Header: value"}
                className="w-full min-h-[80px] bg-card border border-border rounded-md p-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary/50"
              />
            </div>
          )}
        </div>

        {/* Error Display */}
        {error && (
          <div className={cn(
            "p-4 rounded-lg border animate-in fade-in slide-in-from-top-2 duration-300",
            error.type === 'auth_required' ? "bg-warning/10 border-warning/30 text-warning-foreground" : "bg-destructive/10 border-destructive/30 text-destructive-foreground"
          )}>
            <div className="flex items-start gap-3">
              <Shield className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="space-y-1 flex-1">
                <h4 className="text-sm font-bold uppercase tracking-wider">
                  {error.type.replace('_', ' ')}
                </h4>
                <p className="text-xs opacity-90 leading-relaxed font-mono bg-black/10 p-1.5 rounded">
                  {error.details}
                </p>
                <div className="flex items-center justify-between gap-4 mt-2">
                  <p className="text-xs font-semibold italic">
                    💡 {error.hint}
                  </p>
                  {error.type === 'auth_required' && !showAdvanced && (
                    <Button 
                      size="sm" 
                      variant="outline" 
                      onClick={() => setShowAdvanced(true)}
                      className="h-7 text-[10px] border-warning/50 hover:bg-warning/20"
                    >
                      Open Headers
                    </Button>
                  )}
                </div>
              </div>
              <button onClick={() => setError(null)} className="opacity-50 hover:opacity-100 transition-opacity">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {discoveredTools.length > 0 && (
        <div className="space-y-4 animate-fade-in border-t border-border/30 pt-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-medium text-muted-foreground">Discovered Tools</h4>
            <span className="text-xs text-muted-foreground">
              {discoveredTools.length} tools from {Object.keys(toolsByServer).length} server(s)
            </span>
          </div>
          
          <div className="space-y-4 max-h-[500px] overflow-y-auto pr-2">
            {Object.entries(toolsByServer).map(([url, tools]) => (
              <div key={url} className="space-y-2">
                {/* Server header */}
                <div className="flex items-center justify-between bg-secondary/30 rounded-md px-3 py-1.5">
                  <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground overflow-hidden">
                    <Server className="w-3 h-3 text-primary shrink-0" />
                    <span className="truncate">{url}</span>
                    <span className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 rounded shrink-0">
                      {tools.length} tools
                    </span>
                    <span className="text-[10px] bg-secondary px-1.5 py-0.5 rounded shrink-0 uppercase">
                      {tools[0]?.transportType || 'sse'}
                    </span>
                  </div>
                  <button
                    onClick={() => clearServer(url)}
                    className="text-muted-foreground hover:text-destructive transition-colors shrink-0 ml-2"
                    title="Remove server tools"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Tools from this server */}
                <div className="grid grid-cols-1 gap-2 pl-2">
                  {tools.map((tool) => {
                    const isAlreadyAdded = existingTools.includes(tool.name);
                    const isSelected = selectedToolNames.includes(tool.name);
                    const toolKey = `${tool.sourceUrl}:${tool.name}`;
                    const isExpanded = expandedTools.has(toolKey);
                    const paramInfo = getParamSummary(tool.inputSchema);
                    
                    return (
                      <div 
                        key={toolKey}
                        className={`rounded-lg border transition-all ${
                          isAlreadyAdded ? 'bg-muted/50 opacity-60' : 
                          isSelected ? 'bg-primary/5 border-primary/50' : 'bg-card border-border hover:border-primary/30'
                        }`}
                      >
                        <div
                          onClick={() => !isAlreadyAdded && toggleTool(tool.name)}
                          className={`flex items-start gap-4 p-3 cursor-pointer ${isAlreadyAdded ? 'cursor-default' : ''}`}
                        >
                          <Checkbox
                            checked={isSelected || isAlreadyAdded}
                            disabled={isAlreadyAdded}
                            onCheckedChange={() => toggleTool(tool.name)}
                            className="mt-1"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Wrench className="w-3 h-3 text-primary shrink-0" />
                              <span className="text-sm font-medium">{tool.name}</span>
                              {paramInfo.count > 0 && (
                                <button
                                  onClick={(e) => { e.stopPropagation(); toggleExpanded(toolKey); }}
                                  className="flex items-center gap-1 text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 rounded hover:bg-primary/20 transition-colors"
                                  title="View parameters"
                                >
                                  <Code2 className="w-2.5 h-2.5" />
                                  {paramInfo.count} param{paramInfo.count !== 1 ? 's' : ''}
                                  {paramInfo.required > 0 && ` (${paramInfo.required} req)`}
                                </button>
                              )}
                              {isAlreadyAdded && (
                                <span className="text-[10px] bg-success/10 text-success px-1.5 py-0.5 rounded ml-auto">Already Added</span>
                              )}
                            </div>
                            {tool.description && (
                              <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{tool.description}</p>
                            )}
                          </div>
                        </div>

                        {/* Expanded parameter details */}
                        {isExpanded && paramInfo.params.length > 0 && (
                          <div className="px-4 pb-3 pt-0 border-t border-border/30 mx-3 mb-1">
                            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mt-2 mb-1.5">
                              Input Parameters
                            </p>
                            <div className="space-y-1">
                              {paramInfo.params.map((p) => (
                                <div key={p.name} className="flex items-center gap-2 text-xs">
                                  <code className="bg-secondary/50 px-1.5 py-0.5 rounded text-[11px] font-mono text-primary">
                                    {p.name}
                                  </code>
                                  <span className="text-[10px] text-muted-foreground bg-secondary/30 px-1 py-0.5 rounded">{p.type}</span>
                                  {p.required && (
                                    <span className="text-[9px] text-destructive font-semibold">REQUIRED</span>
                                  )}
                                  {p.desc && (
                                    <span className="text-[11px] text-muted-foreground truncate flex-1">{p.desc}</span>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <Button 
            onClick={handleAddTools} 
            disabled={selectedToolNames.length === 0}
            className="w-full bg-success hover:bg-success/90 text-success-foreground shadow-glow"
          >
            <Plus className="w-4 h-4 mr-2" />
            Add {selectedToolNames.length} Selected Tools to Roster
          </Button>
        </div>
      )}
    </div>
  );
};
