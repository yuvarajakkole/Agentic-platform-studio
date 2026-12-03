import { useState } from 'react';
import { cn } from '@/lib/utils';
import { AGENT_DESCRIPTIONS, AgentConfig } from '@/types/agent';
import { ChevronDown, ChevronUp, MessageSquare, Search, Users, Cog, Shield, FileText, Zap, Database } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';

interface AgentFlowDiagramProps {
  formData: {
    analyst: AgentConfig;
    collector: AgentConfig;
    orchestrator: AgentConfig;
    investigator: AgentConfig;
    validator: AgentConfig;
  };
  onUpdateAgent: (agentType: string, data: AgentConfig) => void;
}

type AgentNodeType = 'analyst' | 'collector' | 'orchestrator' | 'investigator' | 'validator';

interface NodeConfig {
  id: AgentNodeType;
  label: string;
  sublabel: string;
  color: string;
  bgColor: string;
  borderColor: string;
  icon: React.ReactNode;
}

const nodeConfigs: NodeConfig[] = [
  {
    id: 'orchestrator',
    label: 'Orchestrator',
    sublabel: 'Receive user message',
    color: 'text-purple-200',
    bgColor: 'bg-purple-800/80',
    borderColor: 'border-purple-400/60',
    icon: <MessageSquare className="w-4 h-4" />
  },
  {
    id: 'analyst',
    label: 'Analyst',
    sublabel: 'Detect use case & create workflow',
    color: 'text-cyan-200',
    bgColor: 'bg-cyan-800/80',
    borderColor: 'border-cyan-400/60',
    icon: <Search className="w-4 h-4" />
  },
  {
    id: 'collector',
    label: 'Collector',
    sublabel: 'Collect missing parameters',
    color: 'text-amber-200',
    bgColor: 'bg-amber-700/80',
    borderColor: 'border-amber-400/60',
    icon: <Users className="w-4 h-4" />
  },
  {
    id: 'investigator',
    label: 'Investigator',
    sublabel: 'Execute tools & retrieve data',
    color: 'text-rose-200',
    bgColor: 'bg-rose-800/80',
    borderColor: 'border-rose-400/60',
    icon: <Zap className="w-4 h-4" />
  },
  {
    id: 'validator',
    label: 'Validator',
    sublabel: 'Security & guardrails check',
    color: 'text-emerald-200',
    bgColor: 'bg-emerald-800/80',
    borderColor: 'border-emerald-400/60',
    icon: <Shield className="w-4 h-4" />
  }
];

const AgentFlowDiagram = ({ formData, onUpdateAgent }: AgentFlowDiagramProps) => {
  const [expandedNode, setExpandedNode] = useState<AgentNodeType | null>(null);

  const toggleNode = (nodeId: AgentNodeType) => {
    setExpandedNode(expandedNode === nodeId ? null : nodeId);
  };

  const renderNodeDetails = (nodeId: AgentNodeType) => {
    const config = formData[nodeId];
    
    return (
      <div className="mt-4 space-y-4 animate-fade-in">
        <div className="p-3 rounded-lg bg-background/50 border border-border/50">
          <p className="text-xs text-muted-foreground mb-2">{AGENT_DESCRIPTIONS[nodeId]}</p>
        </div>
        
        <div className="space-y-2">
          <label className="text-xs font-medium text-muted-foreground">Task Description</label>
          <Textarea
            value={config.task}
            onChange={(e) => onUpdateAgent(nodeId, { ...config, task: e.target.value })}
            placeholder={`Define ${nodeId} task...`}
            className="min-h-[80px] bg-background/50 border-border/50 text-sm resize-none"
          />
        </div>

        {nodeId === 'analyst' && (
          <>
            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground">Guidelines</label>
              <Textarea
                value={config.guidelines || ''}
                onChange={(e) => onUpdateAgent(nodeId, { ...config, guidelines: e.target.value })}
                placeholder="Step-by-step instructions..."
                className="min-h-[60px] bg-background/50 border-border/50 text-sm resize-none"
              />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground">Expected Output</label>
              <Textarea
                value={config.outputExpected || ''}
                onChange={(e) => onUpdateAgent(nodeId, { ...config, outputExpected: e.target.value })}
                placeholder='{"workflow": "...", "use_case": "..."}'
                className="min-h-[60px] bg-background/50 border-border/50 text-sm font-mono resize-none"
              />
            </div>
          </>
        )}

        {nodeId === 'validator' && (
          <div className="space-y-2">
            <label className="text-xs font-medium text-muted-foreground">Max Reruns</label>
            <Input
              type="number"
              min={1}
              max={10}
              value={config.maxReruns || 3}
              onChange={(e) => onUpdateAgent(nodeId, { ...config, maxReruns: parseInt(e.target.value) })}
              className="w-24 bg-background/50 border-border/50 text-sm"
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="relative p-6">
      {/* Flow Diagram Container */}
      <div className="relative bg-gradient-to-br from-secondary/30 to-background rounded-xl border border-border/50 p-8">
        {/* Title */}
        <div className="text-center mb-8">
          <h3 className="text-lg font-semibold text-foreground">Agent Workflow Pipeline</h3>
          <p className="text-sm text-muted-foreground">Click on any agent to configure</p>
        </div>

        {/* Main Flow */}
        <div className="flex flex-col items-center gap-4">
          {/* User Input Arrow */}
          <div className="flex items-center gap-2 text-muted-foreground">
            <div className="px-3 py-1 rounded-full bg-muted/30 text-xs">User Message</div>
            <div className="w-8 h-0.5 bg-gradient-to-r from-muted-foreground/50 to-transparent" />
          </div>

          {/* Orchestrator Node */}
          {renderFlowNode(nodeConfigs[0], expandedNode, toggleNode, renderNodeDetails)}

          {/* Arrow Down */}
          <FlowArrow />

          {/* Analyst Node */}
          {renderFlowNode(nodeConfigs[1], expandedNode, toggleNode, renderNodeDetails)}

          {/* Decision Diamond */}
          <div className="relative my-2">
            <div className="w-24 h-24 rotate-45 bg-gradient-to-br from-cyan-900/40 to-cyan-950/60 border border-cyan-500/30 rounded-lg flex items-center justify-center">
              <span className="-rotate-45 text-xs text-cyan-300 text-center px-2">Missing Params?</span>
            </div>
            {/* Yes/No labels */}
            <div className="absolute -left-16 top-1/2 -translate-y-1/2 text-xs text-amber-400">Yes →</div>
            <div className="absolute -right-12 top-1/2 -translate-y-1/2 text-xs text-emerald-400">← No</div>
          </div>

          {/* Collector and Investigator Row */}
          <div className="flex items-start gap-8 w-full justify-center">
            {/* Collector Branch */}
            <div className="flex flex-col items-center">
              {renderFlowNode(nodeConfigs[2], expandedNode, toggleNode, renderNodeDetails)}
            </div>

            {/* Investigator Branch */}
            <div className="flex flex-col items-center">
              {/* Tools Box */}
              <div className="mb-4 px-4 py-2 rounded-lg bg-slate-800/60 border border-slate-600/50 flex items-center gap-2">
                <Database className="w-4 h-4 text-slate-400" />
                <span className="text-xs text-slate-300">Tools</span>
              </div>
              <FlowArrow />
              {renderFlowNode(nodeConfigs[3], expandedNode, toggleNode, renderNodeDetails)}
            </div>
          </div>

          {/* Arrow Down */}
          <FlowArrow />

          {/* Validator Node */}
          {renderFlowNode(nodeConfigs[4], expandedNode, toggleNode, renderNodeDetails)}

          {/* Response Output */}
          <FlowArrow />
          <div className="flex items-center gap-2 text-muted-foreground">
            <div className="w-8 h-0.5 bg-gradient-to-l from-muted-foreground/50 to-transparent" />
            <div className="px-3 py-1 rounded-full bg-emerald-900/30 border border-emerald-500/30 text-xs text-emerald-300">
              Response to User
            </div>
          </div>
        </div>

        {/* Side Elements */}
        <div className="absolute right-4 top-1/2 -translate-y-1/2 flex flex-col items-center gap-2">
          <div className="px-3 py-2 rounded-lg bg-orange-900/30 border border-orange-500/30">
            <FileText className="w-4 h-4 text-orange-400 mb-1" />
            <span className="text-[10px] text-orange-300">Recorder</span>
          </div>
          <div className="text-[10px] text-muted-foreground">Logs & Events</div>
        </div>
      </div>
    </div>
  );
};

const FlowArrow = () => (
  <div className="flex flex-col items-center">
    <div className="w-0.5 h-4 bg-gradient-to-b from-primary/50 to-primary/20" />
    <div className="w-0 h-0 border-l-4 border-r-4 border-t-4 border-l-transparent border-r-transparent border-t-primary/50" />
  </div>
);

const renderFlowNode = (
  node: NodeConfig,
  expandedNode: AgentNodeType | null,
  toggleNode: (id: AgentNodeType) => void,
  renderNodeDetails: (id: AgentNodeType) => React.ReactNode
) => {
  const isExpanded = expandedNode === node.id;
  
  return (
    <div className={cn("w-full max-w-md transition-all duration-300", isExpanded && "z-10")}>
      <button
        onClick={() => toggleNode(node.id)}
        className={cn(
          "w-full group relative px-6 py-4 rounded-xl border-2 transition-all duration-300",
          node.bgColor,
          node.borderColor,
          "hover:scale-[1.02] hover:shadow-lg",
          isExpanded && "ring-2 ring-primary/50"
        )}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={cn("p-2 rounded-lg bg-background/20", node.color)}>
              {node.icon}
            </div>
            <div className="text-left">
              <h4 className={cn("font-semibold", node.color)}>{node.label}</h4>
              <p className={cn("text-xs opacity-80", node.color)}>{node.sublabel}</p>
            </div>
          </div>
          <div className={cn("transition-transform", node.color)}>
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </div>
      </button>
      
      {isExpanded && (
        <div className={cn(
          "mt-2 p-4 rounded-xl border",
          node.bgColor,
          node.borderColor,
          "animate-fade-in"
        )}>
          {renderNodeDetails(node.id)}
        </div>
      )}
    </div>
  );
};

export default AgentFlowDiagram;
