import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { cn } from '@/lib/utils';
import { AGENT_DESCRIPTIONS, AgentConfig, AgentFormData, AGENT_TYPES, AgentNodeType, Tool } from '@/types/agent';
import { useSettingsStore } from '@/stores/settingsStore';
import { X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

interface AgentCanvasFlowProps {
  formData: AgentFormData;
  updateField: (field: string, value: any) => void;
}

interface FlowNode {
  id: AgentNodeType;
  label: string;
  sublabel: string;
  category: string;
}

const FLOW_NODES: FlowNode[] = [
  { id: 'orchestrator', label: 'BSS Orchestration Brain Agent', sublabel: 'Plans DAG – Delegates – Enforces guardrails\nInteractions for channels', category: 'Central coordinator' },
  { id: 'analyst', label: 'BSS Business Logic Synthesis Analyser', sublabel: 'Core Analysis', category: 'Specialist' },
  { id: 'collector', label: 'BSS Collector & Context Enricher', sublabel: 'TMF-622/629 context gathering', category: 'Specialist' },
  { id: 'refiner', label: 'BSS Refiner', sublabel: 'Assurance & Security', category: 'Specialist' },
  { id: 'validator', label: 'BSS Validator', sublabel: 'Assurance & Security', category: 'Specialist' },
  { id: 'executor', label: 'BSS Executor', sublabel: 'Assurance & Security', category: 'Specialist' },
  { id: 'investigator', label: 'BSS Domain Investigator', sublabel: 'Root cause analysis across BSS', category: 'Specialist' },
  { id: 'recorder', label: 'BSS Recorder', sublabel: 'Audit Logs', category: 'Specialist' },
];

interface PathData {
  d: string;
  hasStartArrow: boolean;
  hasEndArrow: boolean;
}

const AgentCanvasFlow = ({ formData, updateField }: AgentCanvasFlowProps) => {
  const [selectedAgent, setSelectedAgent] = useState<AgentNodeType | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [pathsData, setPathsData] = useState<PathData[]>([]);

  const selectedNode = FLOW_NODES.find(n => n.id === selectedAgent);
  const config = selectedAgent ? formData[selectedAgent] : null;

  const update = (field: string, value: any) => {
    if (!selectedAgent) return;
    updateField(selectedAgent, { ...formData[selectedAgent], [field]: value });
  };

  /**
   * Edit the numbered instructions this stage runs on.
   *
   * A templated stage carries a framework-native `vizual` block, and that block's
   * `tasks` is what actually executes — so write to both, otherwise the panel
   * would show one thing and the agent would run another.
   */
  const updateInstructions = (text: string) => {
    if (!selectedAgent) return;
    const current: AgentConfig = formData[selectedAgent];
    const tasks = text.split('\n').map(line => line.trim()).filter(Boolean);
    updateField(selectedAgent, {
      ...current,
      task: text,
      primaryObjective: text,
      ...(current.vizual ? { vizual: { ...current.vizual, tasks } } : {}),
    });
  };

  const updateGuardRails = (text: string) => {
    if (!selectedAgent) return;
    const current: AgentConfig = formData[selectedAgent];
    // Guard rails arrive as a string in some configs and a policy list in others —
    // write back in whichever shape this stage started with.
    const next = Array.isArray(current.vizual?.guard_rails)
      ? text.split('\n').map(line => line.trim()).filter(Boolean)
      : text;
    updateField(selectedAgent, {
      ...current,
      guardRail: text,
      ...(current.vizual ? { vizual: { ...current.vizual, guard_rails: next } } : {}),
    });
  };

  const handleRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const id = el.getAttribute('data-node-id');
    if (id) nodeRefs.current[id] = el;
  }, []);

  const calcPaths = useCallback(() => {
    if (!containerRef.current) return;
    const containerRect = containerRef.current.getBoundingClientRect();

    const getBox = (id: string) => {
      const el = nodeRefs.current[id];
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        cx: r.left + r.width / 2 - containerRect.left,
        cy: r.top + r.height / 2 - containerRect.top,
        top: r.top - containerRect.top,
        bottom: r.top + r.height - containerRect.top,
        left: r.left - containerRect.left,
        right: r.left + r.width - containerRect.left,
      };
    };

    const newPaths: PathData[] = [];

    // 1. Vertical spine
    const orch = getBox('orchestrator');
    const rec = getBox('recorder');
    if (orch && rec) {
      const x = orch.cx;
      const y1 = orch.bottom + 2;
      const y2 = rec.top - 2;
      const midY = (y1 + y2) / 2;
      newPaths.push({
        d: `M ${x},${y1} C ${x + 12},${midY - 40} ${x - 12},${midY + 40} ${x},${y2}`,
        hasStartArrow: true,
        hasEndArrow: true,
      });
    }

    // 2. Analyst ↔ Collector
    const analyst = getBox('analyst');
    const collector = getBox('collector');
    if (analyst && collector) {
      const y = (analyst.cy + collector.cy) / 2;
      const x1 = analyst.right + 8;
      const x2 = collector.left - 8;
      const midX = (x1 + x2) / 2;
      const curveAmt = 30;
      newPaths.push({
        d: `M ${x1},${y} C ${midX},${y - curveAmt} ${midX},${y - curveAmt} ${x2},${y}`,
        hasStartArrow: true,
        hasEndArrow: true,
      });
    }

    // 3. Refiner ↔ Validator
    const refiner = getBox('refiner');
    const validator = getBox('validator');
    if (refiner && validator) {
      const y = (refiner.cy + validator.cy) / 2;
      const x1 = refiner.right + 8;
      const x2 = validator.left - 8;
      const midX = (x1 + x2) / 2;
      const curveAmt = 30;
      newPaths.push({
        d: `M ${x1},${y} C ${midX},${y - curveAmt} ${midX},${y - curveAmt} ${x2},${y}`,
        hasStartArrow: true,
        hasEndArrow: true,
      });
    }

    // 4. Executor ↔ Investigator
    const executor = getBox('executor');
    const investigator = getBox('investigator');
    if (executor && investigator) {
      const y = (executor.cy + investigator.cy) / 2;
      const x1 = executor.right + 8;
      const x2 = investigator.left - 8;
      const midX = (x1 + x2) / 2;
      const curveAmt = 30;
      newPaths.push({
        d: `M ${x1},${y} C ${midX},${y - curveAmt} ${midX},${y - curveAmt} ${x2},${y}`,
        hasStartArrow: true,
        hasEndArrow: true,
      });
    }

    setPathsData(newPaths);
  }, []);

  useEffect(() => {
    // Initial calculation after a short delay to ensure refs are populated
    const timer = setTimeout(calcPaths, 200);
    
    // Recalculate on resize
    const handleResize = () => calcPaths();
    window.addEventListener('resize', handleResize);
    
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', handleResize);
    };
  }, [calcPaths]); // Only depend on stable calcPaths

  return (
    <div className="flex gap-0 min-h-[700px] -mx-8 -mb-8">
      {/* Canvas Area */}
      <div className={cn(
        "flex-1 relative transition-all duration-300 overflow-auto",
        selectedAgent ? "w-[55%]" : "w-full"
      )}>
        {/* Grid background */}
        <div className="absolute inset-0 opacity-10" style={{
          backgroundImage: `linear-gradient(hsl(var(--border)) 1px, transparent 1px), linear-gradient(90deg, hsl(var(--border)) 1px, transparent 1px)`,
          backgroundSize: '24px 24px'
        }} />

        <div className="relative p-6 pb-10" ref={containerRef}>
          <p className="text-xs text-muted-foreground mb-6 text-center">Click any agent node to configure</p>

          {/* SVG overlay for curved dashed arrows with animation */}
          <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ zIndex: 0, overflow: 'visible' }}>
            <defs>
              <marker id="arr-end" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto" markerUnits="userSpaceOnUse">
                <polygon points="0 0, 8 3, 0 6" fill="hsl(206, 91%, 17%)" opacity="0.55" />
              </marker>
              <marker id="arr-start" markerWidth="8" markerHeight="6" refX="1" refY="3" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
                <polygon points="8 0, 0 3, 8 6" fill="hsl(206, 91%, 17%)" opacity="0.55" />
              </marker>
            </defs>
            {pathsData.map((p, i) => (
              <path
                key={i}
                d={p.d}
                stroke="hsl(206, 91%, 17%)"
                strokeWidth="1.5"
                strokeDasharray="8 5"
                fill="none"
                opacity="0.45"
                markerEnd={p.hasEndArrow ? 'url(#arr-end)' : undefined}
                markerStart={p.hasStartArrow ? 'url(#arr-start)' : undefined}
              >
                <animate
                  attributeName="stroke-dashoffset"
                  from="26"
                  to="0"
                  dur="2s"
                  repeatCount="indefinite"
                />
              </path>
            ))}
          </svg>

          {/* Nodes in flexbox layout */}
          <div className="relative flex flex-col items-center gap-10" style={{ zIndex: 1 }}>
            {/* Row 0: Orchestrator */}
            <div ref={handleRef} data-node-id="orchestrator">
              <AgentNode 
                node={FLOW_NODES[0]} 
                config={formData.orchestrator}
                isSelected={selectedAgent === 'orchestrator'} 
                onClick={() => setSelectedAgent(selectedAgent === 'orchestrator' ? null : 'orchestrator')} 
                variant="orchestrator" 
              />
            </div>

            {/* Row 1: Analyst ↔ Collector */}
            <div className="flex items-start justify-center gap-40 w-full px-4">
              <div ref={handleRef} data-node-id="analyst">
                <AgentNode node={FLOW_NODES[1]} config={formData.analyst} isSelected={selectedAgent === 'analyst'} onClick={() => setSelectedAgent(selectedAgent === 'analyst' ? null : 'analyst')} />
              </div>
              <div ref={handleRef} data-node-id="collector">
                <AgentNode node={FLOW_NODES[2]} config={formData.collector} isSelected={selectedAgent === 'collector'} onClick={() => setSelectedAgent(selectedAgent === 'collector' ? null : 'collector')} />
              </div>
            </div>

            {/* Row 2: Refiner ↔ Validator */}
            <div className="flex items-start justify-center gap-40 w-full px-4">
              <div ref={handleRef} data-node-id="refiner">
                <AgentNode node={FLOW_NODES[3]} config={formData.refiner} isSelected={selectedAgent === 'refiner'} onClick={() => setSelectedAgent(selectedAgent === 'refiner' ? null : 'refiner')} />
              </div>
              <div ref={handleRef} data-node-id="validator">
                <AgentNode node={FLOW_NODES[4]} config={formData.validator} isSelected={selectedAgent === 'validator'} onClick={() => setSelectedAgent(selectedAgent === 'validator' ? null : 'validator')} />
              </div>
            </div>

            {/* Row 3: Executor ↔ Investigator */}
            <div className="flex items-start justify-center gap-40 w-full px-4">
              <div ref={handleRef} data-node-id="executor">
                <AgentNode node={FLOW_NODES[5]} config={formData.executor} isSelected={selectedAgent === 'executor'} onClick={() => setSelectedAgent(selectedAgent === 'executor' ? null : 'executor')} />
              </div>
              <div ref={handleRef} data-node-id="investigator">
                <AgentNode node={FLOW_NODES[6]} config={formData.investigator} isSelected={selectedAgent === 'investigator'} onClick={() => setSelectedAgent(selectedAgent === 'investigator' ? null : 'investigator')} />
              </div>
            </div>

            {/* Row 4: Recorder */}
            <div ref={handleRef} data-node-id="recorder">
              <AgentNode node={FLOW_NODES[7]} config={formData.recorder} isSelected={selectedAgent === 'recorder'} onClick={() => setSelectedAgent(selectedAgent === 'recorder' ? null : 'recorder')} variant="recorder" />
            </div>
          </div>
        </div>
      </div>

      {/* Side Panel */}
      {selectedAgent && selectedNode && config && (
        <SidePanel selectedAgent={selectedAgent} selectedNode={selectedNode} config={config} update={update} updateInstructions={updateInstructions} updateGuardRails={updateGuardRails} onClose={() => setSelectedAgent(null)} toolsRegistry={formData.toolsRegistry} />
      )}
    </div>
  );
};

/* ── Side Panel with dynamic title based on Agent Type ── */
const SidePanel = ({ selectedAgent, selectedNode, config, update, updateInstructions, updateGuardRails, onClose, toolsRegistry }: {
  selectedAgent: AgentNodeType; selectedNode: FlowNode; config: AgentConfig;
  update: (field: string, value: any) => void;
  updateInstructions: (text: string) => void;
  updateGuardRails: (text: string) => void;
  onClose: () => void;
  toolsRegistry: Tool[];
}) => {
  // OPTION 2: Title shows the selected Agent Type if set, else falls back to node label
  const displayTitle = config.agentType || selectedNode.label;
  const providers = useSettingsStore((s) => s.providers);
  const activeModels = useMemo(() => {
    const models: string[] = [];
    for (const provider of providers) {
      if (!provider.isActive) continue;
      for (const model of provider.models) {
        if (model.isActive) models.push(model.name);
      }
    }
    return models.length > 0 ? models : ['Gemini 2.0 Flash'];
  }, [providers]);

  // Templated stages keep their instructions in the native block; hand-built ones
  // only have the free-text task field.
  const instructionsText = config.vizual?.tasks?.length
    ? config.vizual.tasks.join('\n')
    : (config.task || '');
  const instructionCount = config.vizual?.tasks?.length || 0;
  const hasOutputContract = Boolean(config.vizual?.output_expected);

  return (
    <div className="w-[380px] border-l border-border bg-background animate-fade-in overflow-y-auto">
      <div className="px-5 py-4 border-b border-border flex items-center justify-between" style={{ background: 'hsl(206, 91%, 17%)' }}>
        <div>
          <p className="text-[10px] uppercase tracking-widest text-primary font-semibold">{selectedNode.category}</p>
          <h3 className="font-bold text-white text-sm">{displayTitle}</h3>
        </div>
        <button onClick={onClose} className="p-1 rounded hover:bg-white/10 transition-colors">
          <X className="w-4 h-4 text-white/70" />
        </button>
      </div>
      <div className="p-5 space-y-5">
        <p className="text-xs text-muted-foreground bg-muted/30 p-3 rounded-lg border border-border/50">{AGENT_DESCRIPTIONS[selectedAgent]}</p>
        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-primary">Agent Type</label>
          <Select value={config.agentType || ''} onValueChange={(v) => update('agentType', v)}>
            <SelectTrigger className="bg-secondary/50 border-border text-sm"><SelectValue placeholder="Select type" /></SelectTrigger>
            <SelectContent className="bg-card border-border">{AGENT_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Agent Role</label>
          <Input value={config.agentRole || ''} onChange={(e) => update('agentRole', e.target.value)} placeholder="e.g., BSS Orchestration Brain Agent" className="bg-secondary/50 border-border text-sm" />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Instructions {instructionCount > 0 && <span className="text-primary normal-case">({instructionCount} steps)</span>}
          </label>
          <Textarea
            value={instructionsText}
            onChange={(e) => updateInstructions(e.target.value)}
            placeholder="1. Analyze the user message and determine intent..."
            className="min-h-[220px] bg-secondary/50 border-border text-xs font-mono leading-relaxed"
          />
          <p className="text-[10px] text-muted-foreground">One numbered instruction per line. This is the prompt this stage runs on.</p>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Guardrails</label>
          <Textarea
            value={config.guardRail || ''}
            onChange={(e) => updateGuardRails(e.target.value)}
            placeholder="What this agent must never do..."
            className="min-h-[100px] bg-secondary/50 border-border text-xs font-mono leading-relaxed"
          />
        </div>

        {hasOutputContract && (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Output Contract</label>
            <pre className="max-h-[200px] overflow-auto rounded-lg border border-border/50 bg-secondary/30 p-3 text-[10px] leading-relaxed text-muted-foreground">
{JSON.stringify(config.vizual?.output_expected, null, 2)}
            </pre>
            <p className="text-[10px] text-muted-foreground">The JSON shape this stage must emit. Ported from the source agent config.</p>
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">AI Model</label>
          <Select value={config.aiModel || ''} onValueChange={(v) => update('aiModel', v)}>
            <SelectTrigger className="bg-secondary/50 border-border text-sm"><SelectValue placeholder="Select model" /></SelectTrigger>
            <SelectContent className="bg-card border-border">{activeModels.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
          </Select>
        </div>

        {toolsRegistry && toolsRegistry.length > 0 && (
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Assigned Tools</label>
            <div className="p-3 bg-secondary/30 rounded-lg border border-border/50 max-h-[160px] overflow-y-auto space-y-2">
              {toolsRegistry.map((tool) => {
                const currentTools = config.toolsAvailable || [];
                const isChecked = currentTools.includes(tool.name);
                return (
                  <label key={tool.name} className="flex items-center gap-2 text-sm text-foreground cursor-pointer hover:text-primary transition-colors">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => {
                        const nextTools = isChecked
                          ? currentTools.filter(t => t !== tool.name)
                          : [...currentTools, tool.name];
                        update('toolsAvailable', nextTools);
                      }}
                      className="rounded border-border bg-secondary text-primary focus:ring-0 focus:ring-offset-0 w-4 h-4 cursor-pointer"
                    />
                    <span className="truncate">{tool.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {selectedAgent === 'validator' && (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Max Reruns</label>
            <Input type="number" min={1} max={10} value={config.maxReruns || 3} onChange={(e) => update('maxReruns', parseInt(e.target.value))} className="w-24 bg-secondary/50 border-border text-sm" />
          </div>
        )}
        <Button onClick={() => { toast.success(`${displayTitle} configuration saved`); onClose(); }} className="w-full bg-primary hover:bg-primary/90 text-primary-foreground mt-4">
          Save Agent Config
        </Button>
      </div>
    </div>
  );
};

/* ── Agent Node ── */
const AgentNode = ({ node, config, isSelected, onClick, variant }: {
  node: FlowNode; config: AgentConfig; isSelected: boolean; onClick: () => void; variant?: 'orchestrator' | 'recorder';
}) => {
  const isOrchestrator = variant === 'orchestrator';
  const displayLabel = config.agentRole || node.label;
  const displayCategory = config.agentType || node.category;
  
  return (
    <button
      onClick={onClick}
      className={cn(
        "relative text-left transition-all duration-200 group rounded-xl overflow-hidden",
        isOrchestrator ? "w-[280px]" : "w-[220px]",
        "hover:shadow-lg hover:scale-[1.02]",
        isSelected && "ring-2 ring-primary ring-offset-2 ring-offset-background shadow-glow scale-[1.02]"
      )}
      style={{ border: '2px solid hsl(206, 91%, 17%)' }}
    >
      {isOrchestrator ? (
        <>
          <div className="px-4 py-2" style={{ background: 'linear-gradient(135deg, hsl(206, 91%, 17%), hsl(206, 70%, 25%))' }}>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">{displayCategory}</span>
          </div>
          <div className="px-5 py-4" style={{ background: 'linear-gradient(180deg, hsl(206, 91%, 17% / 0.08), transparent)' }}>
            <h4 className="text-base font-extrabold text-foreground leading-tight">{displayLabel}</h4>
            <p className="text-[11px] text-muted-foreground mt-1.5 whitespace-pre-line leading-relaxed">{node.sublabel}</p>
          </div>
        </>
      ) : (
        <>
          <div className="px-3 py-1.5" style={{ background: 'hsl(206, 91%, 17%)' }}>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">{displayCategory}</span>
          </div>
          <div className="px-4 py-3 bg-card">
            <h4 className="text-sm font-bold text-foreground leading-tight">{displayLabel}</h4>
            <p className="text-[11px] text-muted-foreground mt-0.5">{node.sublabel}</p>
          </div>
        </>
      )}
    </button>
  );
};

export default AgentCanvasFlow;
