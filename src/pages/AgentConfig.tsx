import { useState, useEffect } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, ChevronRight, ChevronDown, ChevronUp, Plus, Trash2, Save, Bot, Wrench, Users, Sparkles, LayoutGrid, GitBranch, Rocket, Globe, MessageCircle, Mic, Send, Layers, PartyPopper, CreditCard, BookOpen, Activity, Briefcase, Server, Link as LinkIcon, Braces } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Checkbox } from '@/components/ui/checkbox';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import AppLayout from '@/components/AppLayout';
import { useAgentStore } from '@/stores/agentStore';
import { AGENT_DESCRIPTIONS, AgentFormData, AgentConfig as AgentConfigType, AgentNodeType, Tool, TOOL_TYPES, ToolType, DEPLOYMENT_TYPES } from '@/types/agent';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import AgentCanvasFlow from '@/components/AgentCanvasFlow';
import { generateAgentConfigJSON, generateToolsInfoJSON } from '@/utils/agentJsonGenerator';
import { persistAgentDocuments } from '@/lib/persistenceApi';
import { fetchCoreTools } from '@/config/defaultTools';
import { TELCO_MCP_SERVER_URL } from '@/config/runtimeConfig';
import { McpScanner } from '@/components/McpScanner';
import { AGENT_STAGES, DOMAIN_PROMPTS, presetStageToAgentConfig } from '@/config/domainPrompts';
const getCategoryIcon = (category?: string) => {
  switch (category) {
    case 'CRM': return <Users className="w-5 h-5 text-primary" />;
    case 'OCS': return <CreditCard className="w-5 h-5 text-primary" />;
    case 'Knowledge Base': return <BookOpen className="w-5 h-5 text-primary" />;
    case 'Analytics': return <Activity className="w-5 h-5 text-primary" />;
    case 'Case Management': return <Briefcase className="w-5 h-5 text-primary" />;
    case 'EPC': return <Server className="w-5 h-5 text-primary" />;
    default: return <Wrench className="w-5 h-5 text-primary" />;
  }
};

// Deployment channel configs
const DEPLOYMENT_CONFIGS: Record<string, { fields: { label: string; placeholder: string; type?: string }[] }> = {
  web_widget: {
    fields: [
      { label: 'Widget Position', placeholder: 'bottom-right' },
      { label: 'Primary Color (Hex)', placeholder: '#0A2F5C' },
      { label: 'Welcome Message', placeholder: 'Hello! How can I assist you today?' },
      { label: 'Allowed Domains', placeholder: 'https://yoursite.com, https://app.yoursite.com' },
      { label: 'Max Conversation History', placeholder: '50' },
    ],
  },
  whatsapp: {
    fields: [
      { label: 'WhatsApp Business Account ID', placeholder: 'WABA-XXXXXXXXXXXX' },
      { label: 'Phone Number ID', placeholder: '+1 (555) 000-0000' },
      { label: 'Webhook Verify Token', placeholder: 'auto-generated-verify-token' },
      { label: 'Message Template Namespace', placeholder: 'your_namespace' },
      { label: 'Fallback Phone Number', placeholder: '+1 (555) 999-9999' },
    ],
  },
  voice_ai: {
    fields: [
      { label: 'Voice Provider', placeholder: 'Google Cloud TTS / ElevenLabs' },
      { label: 'Voice ID / Model', placeholder: 'en-US-Neural2-F' },
      { label: 'Speech Rate', placeholder: '1.0' },
      { label: 'STT Provider', placeholder: 'OpenAI Whisper' },
      { label: 'Silence Timeout (ms)', placeholder: '3000' },
      { label: 'Barge-in Enabled', placeholder: 'Yes' },
    ],
  },
  telegram: {
    fields: [
      { label: 'Bot Token', placeholder: '7XXXXXXXXX:AAH...' },
      { label: 'Bot Username', placeholder: '@YourAgentBot' },
      { label: 'Webhook URL', placeholder: 'https://api.yourplatform.com/telegram/webhook' },
      { label: 'Allowed Chat Types', placeholder: 'private, group' },
      { label: 'Command Prefix', placeholder: '/' },
    ],
  },
};

const steps = [
  { id: 1, title: 'Team Identity', icon: <Users className="w-4 h-4" /> },
  { id: 2, title: 'Agent Roster', icon: <GitBranch className="w-4 h-4" /> },
  { id: 3, title: 'Live Connections', icon: <Wrench className="w-4 h-4" /> },
  { id: 4, title: 'Launch Team', icon: <Rocket className="w-4 h-4" /> },
];

const AgentConfig = () => {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { addAgent, updateAgent, getAgent, setAgentStatus, drafts, setDraft, clearDraft } = useAgentStore();
  
  const existingAgent = id && id !== 'new' ? getAgent(id) : null;
  const isEditing = !!existingAgent;
  const domainFromUrl = searchParams.get('domain') || 'Telecom Ontology';

  const [currentStep, setCurrentStep] = useState(1);
  const [showCongrats, setShowCongrats] = useState(false);
  const [activeToolsTab, setActiveToolsTab] = useState<'core' | 'connectors'>('core');
  const [activeCategory, setActiveCategory] = useState<string>('All Tools');
  
  const [globalTools, setGlobalTools] = useState<Tool[]>([]);
  const [isLoadingTools, setIsLoadingTools] = useState(true);
  const [toolsError, setToolsError] = useState<string>('');

  const loadTools = async () => {
    try {
      setIsLoadingTools(true);
      setToolsError('');
      const fetchedTools = await fetchCoreTools();
      setGlobalTools(fetchedTools);
    } catch (err) {
      console.error('Failed to load core tools:', err);
      setToolsError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoadingTools(false);
    }
  };

  useEffect(() => {
    loadTools();
  }, []);

  const [formData, setFormData] = useState<AgentFormData>(() => {
    const defaultDomain = existingAgent?.domain || (domainFromUrl === 'telecom' ? 'Telecom Ontology' : domainFromUrl) || 'Telecom Ontology';
    const preset = DOMAIN_PROMPTS[defaultDomain] || DOMAIN_PROMPTS['Telecom Ontology'];

    const stageDefaults = Object.fromEntries(
      AGENT_STAGES.map(stage => [
        stage,
        existingAgent?.agents[stage] || presetStageToAgentConfig(stage, preset),
      ])
    ) as Record<AgentNodeType, AgentConfigType>;

    const defaultData = {
      domain: defaultDomain,
      name: existingAgent?.name || preset.name || '',
      persona: existingAgent?.persona || preset.persona || '',
      capabilities: existingAgent?.capabilities || preset.capabilities || [''],
      toolsRegistry: existingAgent?.toolsRegistry || [],
      ...stageDefaults,
      teamPurpose: existingAgent?.teamPurpose || '',
      entryChannels: existingAgent?.entryChannels || [],
      deploymentType: existingAgent?.deploymentType || '',
      selectedTools: existingAgent?.toolsRegistry.map(t => t.name) || [],
    };

    const draft = drafts[id || 'new'];
    if (draft) {
      return { ...defaultData, ...draft } as AgentFormData;
    }

    return defaultData;
  });

  // Save draft whenever formData changes
  useEffect(() => {
    setDraft(id || 'new', formData);
  }, [formData, id, setDraft]);

  // Multi-select deployment channels
  const [selectedChannels, setSelectedChannels] = useState<string[]>(() => {
    const draft = drafts[id || 'new'];
    if (draft && draft.deploymentType) {
      return draft.deploymentType.split(',').filter(Boolean);
    }
    return existingAgent?.deploymentType ? existingAgent.deploymentType.split(',').filter(Boolean) : [];
  });

  const updateField = (field: string, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  /**
   * Load a template: replace persona, intents and all eight stage prompts, and
   * tick the tools that template expects on the Live Connections step.
   *
   * The tool registry is resolved separately (see below) because the MCP server's
   * tool list arrives asynchronously and may not have landed yet.
   */
  const handleDomainChange = (domain: string) => {
    const preset = DOMAIN_PROMPTS[domain];
    if (!preset) return;

    setFormData(prev => {
      const stages = Object.fromEntries(
        AGENT_STAGES.map(stage => [stage, presetStageToAgentConfig(stage, preset)])
      ) as Record<AgentNodeType, AgentConfigType>;

      // Only keep a name the user actually typed — not one carried over from
      // whichever template was loaded before this one.
      const isPresetName = Object.values(DOMAIN_PROMPTS).some(p => p.name === prev.name);
      const name = !prev.name || isPresetName ? preset.name : prev.name;

      return {
        ...prev,
        domain,
        name,
        persona: preset.persona,
        capabilities: preset.capabilities,
        ...stages,
        selectedTools: preset.defaultTools || prev.selectedTools || [],
        // Rebuilt from the live catalogue by the effect below. Clearing it here
        // drops entries left over from an earlier session that may point at a
        // server URL this environment can't reach.
        toolsRegistry: [],
      };
    });

    toast.success(`Loaded the ${domain} template`);
  };

  /**
   * Keep toolsRegistry in step with selectedTools as the MCP tool list loads.
   * A template names the tools it wants; they only become real registry entries
   * once the server has been scanned.
   */
  useEffect(() => {
    if (isLoadingTools) return;

    setFormData(prev => {
      const wanted = prev.selectedTools || [];
      if (wanted.length === 0) return prev;

      const available = [...globalTools, ...(prev.toolsRegistry || [])];
      const resolved = wanted
        .map(name => available.find(t => t.name === name))
        .filter((t): t is Tool => Boolean(t));

      const unchanged =
        resolved.length === (prev.toolsRegistry || []).length &&
        resolved.every((t, i) => prev.toolsRegistry[i]?.name === t.name);
      if (unchanged) return prev;

      const missing = wanted.filter(name => !resolved.some(t => t.name === name));
      if (missing.length > 0) {
        toast.warning(`Not available on the connected MCP server: ${missing.join(', ')}`);
      }

      return { ...prev, toolsRegistry: resolved };
    });
  }, [globalTools, isLoadingTools, formData.selectedTools]);

  const addCapability = () => {
    setFormData(prev => ({ ...prev, capabilities: [...prev.capabilities, ''] }));
  };

  const removeCapability = (index: number) => {
    setFormData(prev => ({ ...prev, capabilities: prev.capabilities.filter((_, i) => i !== index) }));
  };

  const updateCapability = (index: number, value: string) => {
    setFormData(prev => ({ ...prev, capabilities: prev.capabilities.map((cap, i) => i === index ? value : cap) }));
  };

  const toggleTool = (toolName: string) => {
    setFormData(prev => {
      const selected = prev.selectedTools || [];
      const isRemoving = selected.includes(toolName);
      const newSelected = isRemoving
        ? selected.filter(t => t !== toolName)
        : [...selected, toolName];
      
      // Rebuild the registry based on newSelected to keep perfect synchronization.
      // We look up the tool definition from globalTools first, then fallback to prev.toolsRegistry
      // This ensures we drop tools that are unchecked.
      const allAvailableTools = [...globalTools, ...(prev.toolsRegistry || [])];
      const newToolsRegistry: Tool[] = [];
      const seen = new Set();
      
      newSelected.forEach(name => {
        if (!seen.has(name)) {
          const toolDef = allAvailableTools.find(t => t.name === name);
          if (toolDef) {
            newToolsRegistry.push(toolDef);
            seen.add(name);
          }
        }
      });
      
      return { ...prev, selectedTools: newSelected, toolsRegistry: newToolsRegistry };
    });
  };


  const toggleChannel = (channel: string) => {
    setFormData(prev => {
      const channels = prev.entryChannels || [];
      const newChannels = channels.includes(channel)
        ? channels.filter(c => c !== channel)
        : [...channels, channel];
      return { ...prev, entryChannels: newChannels };
    });
  };

  const toggleDeploymentChannel = (channelId: string) => {
    setSelectedChannels(prev => {
      const newChannels = prev.includes(channelId) ? prev.filter(c => c !== channelId) : [...prev, channelId];
      updateField('deploymentType', newChannels.join(','));
      return newChannels;
    });
  };

  const addMcpTools = (newTools: Tool[]) => {
    setFormData(prev => {
      const existingRegistry = [...prev.toolsRegistry];
      const addedToolNames: string[] = [];
      
      newTools.forEach(tool => {
        if (!existingRegistry.find(t => t.name === tool.name)) {
          existingRegistry.push(tool);
          addedToolNames.push(tool.name);
        }
      });

      return {
        ...prev,
        toolsRegistry: existingRegistry,
        selectedTools: [...(prev.selectedTools || []), ...addedToolNames]
      };
    });
  };

  const handleDownloadJSON = (type: 'agent' | 'tools') => {
    const agent = isEditing && id ? getAgent(id) : null;
    if (!agent) {
      toast.error('Please save the agent first to download JSON');
      return;
    }

    const json = type === 'agent' 
      ? generateAgentConfigJSON(agent) 
      : generateToolsInfoJSON(agent.toolsRegistry);
    
    const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${agent.name.toLowerCase().replace(/\s+/g, '_')}_${type}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(`${type === 'agent' ? 'Agent' : 'Tools'} JSON downloaded`);
  };

  const handleSave = async () => {

    if (!formData.name) {
      toast.error('Please fill in the team name');
      return;
    }

    // A tool is only real once it has a registry entry with a URL and schema.
    // Selected-but-unresolved names mean the catalogue never loaded, and saving
    // now would produce an agent that looks configured but has no tools at
    // runtime — the kind of thing you only discover mid-demo.
    const unresolved = (formData.selectedTools || []).filter(
      name => !formData.toolsRegistry.some(t => t.name === name)
    );
    if (unresolved.length > 0) {
      toast.error(
        `${unresolved.length} selected tool${unresolved.length > 1 ? 's are' : ' is'} not connected: ` +
        `${unresolved.slice(0, 4).join(', ')}${unresolved.length > 4 ? '…' : ''}. ` +
        `Load the tool catalogue on the Live Connections step before launching.`,
        { duration: 8000 }
      );
      setCurrentStep(3);
      return;
    }

    const cleanedData = {
      ...formData,
      capabilities: formData.capabilities.filter(c => c.trim()),
      toolsRegistry: formData.toolsRegistry,
      deploymentType: selectedChannels.join(','),
    };

    let savedAgent;
    if (isEditing && id) {
      updateAgent(id, cleanedData);
      savedAgent = getAgent(id);
    } else {
      savedAgent = addAgent(cleanedData);
    }

    // Deploy = activate: always set status to 'active' on save/deploy
    if (savedAgent) {
      setAgentStatus(savedAgent.id, 'active');
      // Use a fresh copy with status guaranteed to be 'active' for persistence
      savedAgent = { ...savedAgent, status: 'active' as const };
    }

    // Generate JSONs and persist as two Mongo documents
    if (savedAgent) {
      clearDraft(id || 'new');
      const agentJSON = generateAgentConfigJSON(savedAgent);
      const toolsJSON = generateToolsInfoJSON(savedAgent.toolsRegistry);
      (window as any).__agentConfigJSON = agentJSON;
      (window as any).__toolsInfoJSON = toolsJSON;
      console.log(`[AgentJSON] ${savedAgent.name}:`, agentJSON);
      console.log(`[ToolsJSON] ${savedAgent.name}:`, toolsJSON);

      void persistAgentDocuments({
        agentId: savedAgent.id,
        agentName: savedAgent.name,
        domain: savedAgent.domain,
        agenticJson: agentJSON,
        toolsJson: toolsJSON,
        platformJson: savedAgent, // status is 'active' here
      }).then(() => {
        toast.success('Agent configurations persisted to database');
      }).catch((error) => {
        console.warn('Mongo persistence failed:', error);
        toast.error('Failed to persist to database');
      });
    }
    
    setShowCongrats(true);
  };


  const canProceed = () => {
    if (currentStep === 1) return !!formData.name;
    return true;
  };

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Congratulations Dialog */}
        {showCongrats && (
          <div className="fixed inset-0 z-50 flex items-center justify-center">
            <div className="absolute inset-0 bg-foreground/50 backdrop-blur-sm" onClick={() => { setShowCongrats(false); navigate('/agents'); }} />
            <div className="relative bg-card border border-border rounded-2xl shadow-2xl max-w-md w-full mx-4 p-8 animate-scale-in text-center">
              <div className="w-16 h-16 rounded-full bg-success/10 flex items-center justify-center mx-auto mb-4">
                <PartyPopper className="w-8 h-8 text-success" />
              </div>
              <h2 className="text-2xl font-bold text-foreground mb-2">
                {isEditing ? 'AI Workforce Updated!' : 'AI Workforce Created!'}
              </h2>
              <p className="text-muted-foreground mb-2">
                Congratulations! Your AI workforce <span className="font-semibold text-foreground">"{formData.name}"</span> has been {isEditing ? 'updated' : 'created'} successfully.
              </p>
              <p className="text-sm text-muted-foreground mb-6">
                Your multi-agent system is now ready for deployment. The configured agents will collaborate seamlessly to handle complex workflows across your selected channels.
              </p>
              <div className="flex flex-col gap-3">
                <div className="flex gap-3 justify-center">
                  <Button onClick={() => { setShowCongrats(false); navigate('/agents'); }} className="bg-primary hover:bg-primary/90 text-primary-foreground flex-1">
                    Go to AI Workforce
                  </Button>
                  <Button variant="outline" onClick={() => { setShowCongrats(false); navigate('/playground'); }} className="flex-1">
                    Test in Playground
                  </Button>
                </div>
                <div className="flex gap-3 justify-center">
                  <Button variant="secondary" onClick={() => handleDownloadJSON('agent')} className="flex-1 text-xs">
                    <Bot className="w-3 h-3 mr-1" /> Download Agent JSON
                  </Button>
                  <Button variant="secondary" onClick={() => handleDownloadJSON('tools')} className="flex-1 text-xs">
                    <Wrench className="w-3 h-3 mr-1" /> Download Tools JSON
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}


        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button onClick={() => navigate('/agents')} className="p-2 rounded-lg hover:bg-secondary transition-colors">
              <ArrowLeft className="w-5 h-5 text-muted-foreground" />
            </button>
            <div>
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                <span>New AI Workforce</span>
                <span>·</span>
                <span className="text-primary font-medium">Telecom Ontology</span>
              </div>
              <h1 className="text-2xl font-bold text-foreground">
                {isEditing ? formData.name || 'Edit AI Workforce' : formData.name || 'Create AI Workforce'}
              </h1>
            </div>
          </div>
          <Button onClick={handleSave} className="bg-primary hover:bg-primary/90 text-primary-foreground shadow-glow">
            <Save className="w-5 h-5 mr-2" />
            {isEditing ? 'Update Team' : 'Save & Deploy'}
          </Button>
        </div>

        {/* Step Indicator */}
        <div className="flex items-center justify-center gap-2">
          {steps.map((step, index) => (
            <div key={step.id} className="flex items-center">
              <button onClick={() => setCurrentStep(step.id)} className="flex items-center gap-2 group">
                <div className={cn(
                  "w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold transition-all duration-300",
                  currentStep === step.id && "bg-primary text-primary-foreground shadow-glow",
                  currentStep > step.id && "bg-success text-success-foreground",
                  currentStep < step.id && "bg-muted text-muted-foreground"
                )}>
                  {currentStep > step.id ? <Check className="w-4 h-4" /> : step.id}
                </div>
                <span className={cn(
                  "text-sm font-medium hidden sm:inline",
                  currentStep === step.id ? "text-primary" : "text-muted-foreground"
                )}>
                  {step.title}
                </span>
              </button>
              {index < steps.length - 1 && (
                <div className={cn("w-12 h-0.5 mx-2", currentStep > step.id ? "bg-success" : "bg-border")} />
              )}
            </div>
          ))}
        </div>

        {/* Step Content */}
        <div className="bg-card rounded-xl border border-border/50 p-6 animate-fade-in mt-6">
          
          {/* Step 1: Team Identity */}
          {currentStep === 1 && (
            <div className="space-y-6">
              <div className="flex items-center gap-3 pb-3 border-b border-border">
                <Users className="w-5 h-5 text-primary" />
                <div>
                  <h2 className="text-lg font-semibold">Name Your AI Workforce</h2>
                  <p className="text-sm text-muted-foreground">Select an Ontology domain to pre-load high-fidelity presets for BSS and specialist agents, or configure from scratch.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="input-label">Team Name *</label>
                  <Input
                    value={formData.name}
                    onChange={(e) => updateField('name', e.target.value)}
                    placeholder="e.g., BSS Agent Orchestra"
                    className="bg-secondary/50 border-border focus:border-primary"
                  />
                </div>
                <div className="space-y-2">
                  <label className="input-label">Start from Template</label>
                  <Select value={formData.domain} onValueChange={handleDomainChange}>
                    <SelectTrigger className="bg-secondary/50 border-border focus:border-primary">
                      <SelectValue placeholder="Choose a template" />
                    </SelectTrigger>
                    <SelectContent className="bg-card border-border">
                      {Object.keys(DOMAIN_PROMPTS).map(key => (
                        <SelectItem key={key} value={key}>{key}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Pre-loads the persona, all eight stage prompts, and the tools this template needs.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <label className="input-label">Team Purpose *</label>
                <Textarea
                  value={formData.teamPurpose || ''}
                  onChange={(e) => updateField('teamPurpose', e.target.value)}
                  placeholder="e.g., End-to-end BSS workflow automation — from subscriber query intake through context collection, investigation, validation, execution, and audit recording."
                  className="min-h-[100px] bg-secondary/50 border-border focus:border-primary resize-none"
                />
              </div>

              <div className="space-y-2">
                <label className="input-label">Persona</label>
                <Textarea
                  value={formData.persona}
                  onChange={(e) => updateField('persona', e.target.value)}
                  placeholder="Describe how the AI workforce should behave..."
                  className="min-h-[100px] bg-secondary/50 border-border focus:border-primary resize-none"
                />
              </div>

              {/* Capabilities */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <label className="input-label">Intents</label>
                  <Button type="button" variant="outline" size="sm" onClick={addCapability} className="border-primary text-primary hover:bg-primary hover:text-primary-foreground">
                    <Plus className="w-4 h-4 mr-1" /> Add
                  </Button>
                </div>
                <div className="space-y-3">
                  {formData.capabilities.map((cap, index) => (
                    <div key={index} className="flex gap-3">
                      <Input value={cap} onChange={(e) => updateCapability(index, e.target.value)} placeholder="e.g., Customer inquiry handling" className="flex-1 bg-secondary/50 border-border focus:border-primary" />
                      {formData.capabilities.length > 1 && (
                        <Button type="button" variant="ghost" size="icon" onClick={() => removeCapability(index)} className="text-destructive hover:text-destructive hover:bg-destructive/10">
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Step 2: Agent Roster */}
          {currentStep === 2 && (
            <div className="-m-8">
              <AgentCanvasFlow formData={formData} updateField={updateField} />
            </div>
          )}

          {/* Step 3: Live Connections (Tools) */}
          {currentStep === 3 && (
            <div className="space-y-6">
              <div className="flex items-center gap-3 pb-3 border-b border-border">
                <Wrench className="w-5 h-5 text-primary" />
                <div>
                  <h2 className="text-lg font-semibold">Live Connections</h2>
                  <p className="text-sm text-muted-foreground">Select tools and APIs from the global repository for this AI workforce.</p>
                </div>
              </div>

              {/* Custom Tabs */}
              <div className="flex border-b border-border/50 overflow-x-auto hide-scrollbar">
                <button
                  onClick={() => setActiveToolsTab('core')}
                  className={cn(
                    "px-4 py-2 font-medium text-sm whitespace-nowrap border-b-2 transition-colors duration-200",
                    activeToolsTab === 'core'
                      ? "border-primary text-primary"
                      : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"
                  )}
                >
                  Core Tools
                </button>
                <button
                  onClick={() => setActiveToolsTab('connectors')}
                  className={cn(
                    "px-4 py-2 font-medium text-sm whitespace-nowrap border-b-2 transition-colors duration-200",
                    activeToolsTab === 'connectors'
                      ? "border-primary text-primary"
                      : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"
                  )}
                >
                  MCP Connectors
                </button>
              </div>

              <div className="mt-6">
                {activeToolsTab === 'core' && (
                  <div className="space-y-8 animate-fade-in">
                    {isLoadingTools ? (
                      <div className="flex flex-col items-center justify-center py-12">
                        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mb-4" />
                        <p className="text-muted-foreground text-sm font-medium">Fetching Core Tools from Telco Ecosystem...</p>
                      </div>
                    ) : globalTools.length === 0 ? (
                      <div className="py-10 bg-destructive/5 rounded-xl border border-destructive/20 px-6 text-center">
                        <div className="bg-destructive/10 p-3 rounded-full mb-3 inline-block">
                          <Server className="w-6 h-6 text-destructive" />
                        </div>
                        <h3 className="text-sm font-semibold text-destructive mb-2">Couldn't load the tool catalogue</h3>
                        <p className="text-xs text-muted-foreground max-w-xl mx-auto break-words">
                          {toolsError || 'No tools were returned by the Telco Ecosystem MCP server.'}
                        </p>
                        <p className="text-[11px] text-muted-foreground/80 mt-3">
                          MCP server: <code className="font-mono">{TELCO_MCP_SERVER_URL}</code>
                        </p>
                        <Button
                          variant="outline" size="sm" onClick={loadTools}
                          className="mt-4 border-destructive/40 text-destructive hover:bg-destructive hover:text-destructive-foreground"
                        >
                          Retry
                        </Button>
                      </div>
                    ) : (
                      (() => {
                        const coreTools = globalTools.filter(t => t.url === TELCO_MCP_SERVER_URL);
                        const coreGroups = coreTools.reduce((acc, tool) => {
                          const cat = tool.category || 'Uncategorized';
                          if (!acc[cat]) acc[cat] = [];
                          acc[cat].push(tool);
                          return acc;
                        }, {} as Record<string, Tool[]>);

                        const categories = ['All Tools', ...Object.keys(coreGroups).sort()];
                        
                        const displayedTools = activeCategory === 'All Tools' 
                          ? coreTools 
                          : coreGroups[activeCategory] || [];

                        return (
                          <div className="flex flex-col md:flex-row gap-5 items-start">
                            {/* Sidebar */}
                            <div className="w-full md:w-48 shrink-0 space-y-0.5">
                              {categories.map(cat => {
                                const count = cat === 'All Tools' ? coreTools.length : (coreGroups[cat]?.length || 0);
                                const isSelected = activeCategory === cat;
                                return (
                                  <button
                                    key={cat}
                                    onClick={() => setActiveCategory(cat)}
                                    className={cn(
                                      "w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors border",
                                      isSelected 
                                        ? "bg-primary/10 border-primary/30 text-primary" 
                                        : "bg-transparent border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground"
                                    )}
                                  >
                                    <div className="flex items-center gap-2">
                                      {cat !== 'All Tools' ? getCategoryIcon(cat) : <LayoutGrid className={cn("w-3.5 h-3.5", isSelected ? "text-primary" : "text-muted-foreground")} />}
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
                            <div className="flex-1 min-w-0 w-full max-h-[500px] overflow-y-auto pr-2 custom-scrollbar">
                              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                {displayedTools.map(tool => {
                                  const isSelected = formData.selectedTools?.includes(tool.name);
                                  const hasSchema = tool.inputSchema?.properties && Object.keys(tool.inputSchema.properties).length > 0;
                                  
                                  return (
                                    <div 
                                      key={tool.name}
                                      onClick={() => toggleTool(tool.name)}
                                      className={cn(
                                        "flex flex-col p-2 rounded-xl border cursor-pointer transition-all relative group h-[76px]",
                                        isSelected
                                          ? "border-primary bg-primary/5 shadow-[0_0_10px_rgba(var(--primary),0.1)]"
                                          : "border-border/50 bg-card hover:border-primary/40 hover:shadow-sm"
                                      )}
                                    >
                                      <div className="flex items-start gap-2 mb-1">
                                        <div className={cn(
                                          "w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition-colors",
                                          isSelected ? "bg-primary/20" : "bg-secondary group-hover:bg-primary/10"
                                        )}>
                                          <Wrench className={cn("w-2.5 h-2.5", isSelected ? "text-primary" : "text-muted-foreground group-hover:text-primary")} />
                                        </div>
                                        <div className="flex-1 min-w-0 flex items-center justify-between gap-1">
                                          <div className="flex items-center gap-1.5 min-w-0">
                                            <p className={cn(
                                              "font-semibold text-xs truncate",
                                              isSelected ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
                                            )}>
                                              {tool.name}
                                            </p>
                                            {hasSchema && (
                                              <HoverCard openDelay={200} closeDelay={0}>
                                                <HoverCardTrigger asChild>
                                                  <div 
                                                    className="flex items-center gap-0.5 bg-secondary/80 hover:bg-primary/20 text-muted-foreground hover:text-primary px-1 py-0.5 rounded text-[9px] font-medium transition-colors cursor-help shrink-0"
                                                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
                                                  >
                                                    <span>{Object.keys(tool.inputSchema.properties).length}</span>
                                                    <span className="opacity-70 uppercase tracking-widest text-[7px] font-semibold scale-90 origin-left">params</span>
                                                  </div>
                                                </HoverCardTrigger>
                                                <HoverCardContent 
                                                  side="right" 
                                                  align="start" 
                                                  sideOffset={12}
                                                  className="w-80 p-0 overflow-hidden shadow-2xl border-primary/20 z-[60]"
                                                  onClick={(e) => e.stopPropagation()}
                                                >
                                                  <div className="bg-primary/5 border-b border-primary/10 px-4 py-2.5">
                                                    <h4 className="font-semibold text-sm text-foreground flex items-center gap-2">
                                                      <Wrench className="w-4 h-4 text-primary" />
                                                      {tool.name}
                                                    </h4>
                                                  </div>
                                                  <div className="p-4 bg-card max-h-[300px] overflow-y-auto custom-scrollbar">
                                                    <p className="text-[10px] font-semibold text-muted-foreground mb-3 uppercase tracking-wider">Arguments Schema</p>
                                                    <div className="space-y-2.5">
                                                      {Object.entries(tool.inputSchema.properties).map(([key, prop]: [string, any]) => (
                                                        <div key={key} className="bg-secondary/30 border border-border/50 rounded-lg p-2.5 text-xs flex flex-col gap-1.5">
                                                          <div className="flex items-center gap-2">
                                                            <span className="font-mono text-primary font-medium">{key}</span>
                                                            <span className="text-[9px] bg-secondary px-1.5 py-0.5 rounded text-muted-foreground">{prop.type}</span>
                                                            {tool.inputSchema?.required?.includes(key) && (
                                                              <span className="text-[8px] text-destructive font-bold tracking-widest ml-auto uppercase bg-destructive/10 px-1.5 py-0.5 rounded-sm">Required</span>
                                                            )}
                                                          </div>
                                                          {prop.description && (
                                                            <span className="text-muted-foreground leading-relaxed">{prop.description}</span>
                                                          )}
                                                        </div>
                                                      ))}
                                                    </div>
                                                  </div>
                                                </HoverCardContent>
                                              </HoverCard>
                                            )}
                                          </div>
                                          {isSelected && (
                                            <div className="bg-primary text-primary-foreground rounded-full p-0.5 shrink-0">
                                              <Check className="w-2.5 h-2.5" />
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                      <p className="text-[9px] text-muted-foreground/80 line-clamp-2 leading-relaxed mt-auto">
                                        {tool.description}
                                      </p>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        );
                      })())}
                  </div>
                )}

                {activeToolsTab === 'connectors' && (
                  <div className="space-y-6 animate-fade-in">
                    {/* Connected MCP Servers Section */}
                    {(() => {
                      // Filter for MCP tools in the registry that aren't the built-in core tools
                      const globalToolNames = globalTools.map(t => t.name);
                      const connectedMcpTools = (formData.toolsRegistry || []).filter(
                        t => t.toolType === 'mcp' && t.url !== TELCO_MCP_SERVER_URL && !globalToolNames.includes(t.name)
                      );
                      
                      // Group by URL
                      const servers: Record<string, Tool[]> = {};
                      connectedMcpTools.forEach(t => {
                        if (!servers[t.url]) servers[t.url] = [];
                        servers[t.url].push(t);
                      });

                      const serverUrls = Object.keys(servers);

                      if (serverUrls.length === 0) {
                        return (
                          <div className="text-center py-12 bg-secondary/10 rounded-xl border border-dashed border-border flex flex-col items-center">
                            <div className="bg-primary/5 p-3 rounded-full mb-3">
                              <Globe className="w-6 h-6 text-primary/40" />
                            </div>
                            <h3 className="text-sm font-medium text-foreground mb-1">No custom connectors connected</h3>
                            <p className="text-xs text-muted-foreground max-w-[240px]">
                              Add your first external MCP server using the scanner below.
                            </p>
                          </div>
                        );
                      }

                      return (
                        <div className="space-y-4">
                          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-widest flex items-center gap-2">
                            <LinkIcon className="w-3 h-3" />
                            Connected External Servers
                          </h4>
                          <div className="grid grid-cols-1 gap-4">
                            {serverUrls.map(url => (
                              <div key={url} className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
                                <div className="px-4 py-2.5 bg-secondary/20 border-b border-border flex items-center justify-between">
                                  <div className="flex items-center gap-2 overflow-hidden">
                                    <div className="w-2 h-2 rounded-full bg-success animate-pulse shrink-0" />
                                    <span className="text-xs font-mono font-medium truncate text-muted-foreground">
                                      {url}
                                    </span>
                                    <span className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 rounded uppercase font-bold shrink-0">
                                      {servers[url][0].transportType || 'sse'}
                                    </span>
                                  </div>
                                  <Button 
                                    variant="ghost" 
                                    size="sm" 
                                    className="h-7 text-[10px] text-destructive hover:text-destructive hover:bg-destructive/10"
                                    onClick={() => {
                                      const toolsToRemove = servers[url].map(t => t.name);
                                      const newRegistry = formData.toolsRegistry.filter(t => !toolsToRemove.includes(t.name));
                                      const newSelected = (formData.selectedTools || []).filter(name => !toolsToRemove.includes(name));
                                      updateField('toolsRegistry', newRegistry);
                                      updateField('selectedTools', newSelected);
                                      toast.info(`Disconnected server: ${url}`);
                                    }}
                                  >
                                    Disconnect
                                  </Button>
                                </div>
                                  <div className="p-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                                    {servers[url].map(tool => {
                                      const isSelected = formData.selectedTools?.includes(tool.name);
                                      const hasSchema = tool.inputSchema?.properties && Object.keys(tool.inputSchema.properties).length > 0;
                                      
                                      return (
                                        <div 
                                          key={tool.name}
                                          onClick={() => toggleTool(tool.name)}
                                          className={cn(
                                            "flex flex-col p-2.5 rounded-xl border cursor-pointer transition-all relative group h-[85px]",
                                            isSelected
                                              ? "border-primary bg-primary/5 shadow-[0_0_10px_rgba(var(--primary),0.1)]"
                                              : "border-border/50 bg-secondary/20 hover:border-primary/40 hover:shadow-sm"
                                          )}
                                        >
                                          <div className="flex items-start gap-2.5 mb-1">
                                            <div className={cn(
                                              "w-6 h-6 rounded-md flex items-center justify-center shrink-0 transition-colors",
                                              isSelected ? "bg-primary/20" : "bg-secondary group-hover:bg-primary/10"
                                            )}>
                                              <Globe className={cn("w-3 h-3", isSelected ? "text-primary" : "text-muted-foreground group-hover:text-primary")} />
                                            </div>
                                            <div className="flex-1 min-w-0 pt-0.5 flex items-center justify-between gap-2">
                                              <div className="flex items-center gap-1.5 min-w-0">
                                                <p className={cn(
                                                  "font-semibold text-xs truncate",
                                                  isSelected ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
                                                )}>
                                                  {tool.name}
                                                </p>
                                                {hasSchema && (
                                                  <HoverCard openDelay={200} closeDelay={0}>
                                                    <HoverCardTrigger asChild>
                                                      <div 
                                                        className="flex items-center gap-1 bg-secondary/80 hover:bg-primary/20 text-muted-foreground hover:text-primary px-1.5 py-0.5 rounded text-[9px] font-medium transition-colors cursor-help shrink-0"
                                                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
                                                      >
                                                        <span>{Object.keys(tool.inputSchema.properties).length}</span>
                                                        <span className="opacity-70 uppercase tracking-widest text-[8px]">params</span>
                                                      </div>
                                                    </HoverCardTrigger>
                                                    <HoverCardContent 
                                                      side="right" 
                                                      align="start" 
                                                      sideOffset={12}
                                                      className="w-80 p-0 overflow-hidden shadow-2xl border-primary/20 z-[60]"
                                                      onClick={(e) => e.stopPropagation()}
                                                    >
                                                <div className="bg-primary/5 border-b border-primary/10 px-4 py-2.5">
                                                  <h4 className="font-semibold text-sm text-foreground flex items-center gap-2">
                                                    <Globe className="w-4 h-4 text-primary" />
                                                    {tool.name}
                                                  </h4>
                                                </div>
                                                <div className="p-4 bg-card max-h-[300px] overflow-y-auto custom-scrollbar">
                                                  <p className="text-[10px] font-semibold text-muted-foreground mb-3 uppercase tracking-wider">Arguments Schema</p>
                                                  <div className="space-y-2.5">
                                                    {Object.entries(tool.inputSchema.properties).map(([key, prop]: [string, any]) => (
                                                      <div key={key} className="bg-secondary/30 border border-border/50 rounded-lg p-2.5 text-xs flex flex-col gap-1.5">
                                                        <div className="flex items-center gap-2">
                                                          <span className="font-mono text-primary font-medium">{key}</span>
                                                          <span className="text-[9px] bg-secondary px-1.5 py-0.5 rounded text-muted-foreground">{prop.type}</span>
                                                          {tool.inputSchema?.required?.includes(key) && (
                                                            <span className="text-[8px] text-destructive font-bold tracking-widest ml-auto uppercase bg-destructive/10 px-1.5 py-0.5 rounded-sm">Required</span>
                                                          )}
                                                        </div>
                                                        {prop.description && (
                                                          <span className="text-muted-foreground leading-relaxed">{prop.description}</span>
                                                        )}
                                                      </div>
                                                    ))}
                                                  </div>
                                                </div>
                                              </HoverCardContent>
                                            </HoverCard>
                                          )}
                                        </div>
                                        {isSelected && (
                                          <div className="bg-primary text-primary-foreground rounded-full p-0.5 shrink-0">
                                            <Check className="w-2.5 h-2.5" />
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                    <p className="text-[9px] text-muted-foreground/80 line-clamp-2 leading-relaxed mt-auto">
                                      {tool.description}
                                    </p>
                                  </div>
                                      );
                                    })}
                                  </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    <div className="pt-4 border-t border-border/30">
                      <McpScanner 
                        onToolsAdded={addMcpTools} 
                        existingTools={(formData.toolsRegistry || []).map(t => t.name)} 
                      />
                    </div>
                  </div>
                )}
              </div>


              {/* Selected Tools Roster - consolidated view of ALL selected tools */}
              {formData.toolsRegistry && formData.toolsRegistry.length > 0 && (
                <div className="space-y-4 p-6 rounded-xl border border-primary/20 bg-primary/5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Layers className="w-5 h-5 text-primary" />
                      <h3 className="text-lg font-semibold">Selected Tools Roster</h3>
                    </div>
                    <span className="text-xs font-medium bg-primary/10 text-primary px-2.5 py-1 rounded-full">
                      {formData.toolsRegistry.length} tool{formData.toolsRegistry.length !== 1 ? 's' : ''} selected
                    </span>
                  </div>

                  {/* Group tools by type */}
                  {(() => {
                    const grouped: Record<string, Tool[]> = {};
                    const strictlySelectedTools = formData.toolsRegistry.filter(t => formData.selectedTools?.includes(t.name));
                    strictlySelectedTools.forEach((tool: Tool) => {
                      let group = '';
                      if (tool.toolType === 'mcp') {
                        if (tool.url === TELCO_MCP_SERVER_URL) {
                          group = `Core Tools: ${tool.category || 'General'}`;
                        } else {
                          group = `MCP Connector: ${tool.url || 'Unknown Server'}`;
                        }
                      } else if (tool.toolType === 'tmf_api') {
                        group = 'TMF APIs';
                      } else {
                        group = 'Standard Tools';
                      }
                      
                      if (!grouped[group]) grouped[group] = [];
                      grouped[group].push(tool);
                    });

                    return Object.entries(grouped).map(([groupName, tools]) => {
                      const isCore = groupName.startsWith('Core Tools');
                      const icon = isCore ? <Wrench className="w-3 h-3 text-primary" /> : <Globe className="w-3 h-3" />;
                      
                      return (
                      <div key={groupName} className="space-y-2 mt-4 first:mt-0">
                        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                          {icon}
                          <span className={isCore ? "text-primary/90 font-semibold" : ""}>{groupName.replace('Core Tools: ', '')}</span>
                          <span className="text-[10px] bg-secondary px-1.5 py-0.5 rounded">
                            {tools.length}
                          </span>
                          {isCore && (
                            <span className="ml-2 text-[9px] uppercase tracking-widest bg-primary/10 text-primary px-1.5 py-0.5 rounded-sm">
                              Built-In
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pl-4">
                          {tools.map((tool: Tool) => {
                            const paramCount = tool.inputSchema?.properties
                              ? Object.keys(tool.inputSchema.properties).length
                              : 0;
                            return (
                            <div
                              key={tool.name}
                              className="flex items-center gap-3 p-2.5 rounded-lg bg-card border border-border/50 group hover:border-primary/30 transition-colors"
                            >
                              <Wrench className="w-3.5 h-3.5 text-primary shrink-0" />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="text-sm font-medium truncate">{tool.name}</p>
                                  {paramCount > 0 && (
                                    <span className="text-[8px] bg-primary/10 text-primary px-1 py-0.2 rounded shrink-0 font-medium scale-95 origin-left">
                                      {paramCount} params
                                    </span>
                                  )}
                                  {tool.transportType && (
                                    <span className="text-[9px] bg-secondary text-muted-foreground px-1 py-0.5 rounded shrink-0 uppercase">
                                      {tool.transportType === 'sse' ? 'SSE' : 'HTTP'}
                                    </span>
                                  )}
                                </div>
                                {tool.description && (
                                  <p className="text-[11px] text-muted-foreground truncate">{tool.description}</p>
                                )}
                              </div>
                              <button
                                onClick={() => toggleTool(tool.name)}
                                className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive shrink-0"
                                title="Remove tool"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            );
                          })}
                        </div>
                      </div>
                      );
                    });
                  })()}
                </div>
              )}

              <div className="p-4 rounded-lg bg-muted/30 border border-border/50 text-center">

                <p className="text-sm text-muted-foreground">
                  Need a tool that's not listed? Add it in the <button onClick={() => navigate('/tools')} className="text-primary hover:underline font-medium">Tools Repository</button>.
                </p>
              </div>
            </div>
          )}

          {/* Step 4: Launch Team (Deployment) */}
          {currentStep === 4 && (
            <div className="space-y-8">
              <div className="flex items-center gap-3 pb-4 border-b border-border">
                <Rocket className="w-6 h-6 text-primary" />
                <div>
                  <h2 className="text-xl font-semibold">Launch Team</h2>
                  <p className="text-sm text-muted-foreground">Choose how to deploy your AI workforce.</p>
                </div>
              </div>

              {/* Summary */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg bg-secondary/30 border border-border/50">
                  <p className="text-xs text-muted-foreground mb-1">Team Name</p>
                  <p className="font-semibold text-foreground">{formData.name || '—'}</p>
                </div>
                <div className="p-4 rounded-lg bg-secondary/30 border border-border/50">
                  <p className="text-xs text-muted-foreground mb-1">Domain</p>
                  <p className="font-semibold text-foreground">{formData.domain || 'Telecom Ontology'}</p>
                </div>
                <div className="p-4 rounded-lg bg-secondary/30 border border-border/50">
                  <p className="text-xs text-muted-foreground mb-1">Agents</p>
                  <p className="font-semibold text-foreground">8 agents configured</p>
                </div>
                <div className="p-4 rounded-lg bg-secondary/30 border border-border/50">
                  <p className="text-xs text-muted-foreground mb-1">Connected Tools</p>
                  <p className="font-semibold text-foreground">{formData.selectedTools?.length || 0} tools</p>
                </div>
              </div>

              {/* Deployment Channels — Multi-select */}
              <div>
                <label className="input-label mb-4">Select Deployment Channels</label>
                <p className="text-xs text-muted-foreground mb-4">Choose one or more channels to deploy your AI workforce.</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {DEPLOYMENT_TYPES.map((type) => {
                    const isSelected = selectedChannels.includes(type.id);
                    return (
                      <button
                        key={type.id}
                        onClick={() => toggleDeploymentChannel(type.id)}
                        className={cn(
                          "p-6 rounded-xl border-2 text-left transition-all",
                          isSelected
                            ? "border-primary bg-primary/5 shadow-lg shadow-primary/10"
                            : "border-border hover:border-primary/30 bg-card"
                        )}
                      >
                        <div className="flex items-center gap-3 mb-2">
                          <span className="text-2xl">{type.icon}</span>
                          <h3 className="font-semibold text-foreground">{type.label}</h3>
                          {isSelected && <Check className="w-5 h-5 text-primary ml-auto" />}
                        </div>
                        <p className="text-sm text-muted-foreground">{type.description}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Channel Configuration Details */}
              {selectedChannels.length > 0 && (
                <div className="space-y-6">
                  {selectedChannels.map((channelId) => {
                    const channel = DEPLOYMENT_TYPES.find(d => d.id === channelId);
                    const config = DEPLOYMENT_CONFIGS[channelId];
                    if (!channel || !config) return null;
                    return (
                      <div key={channelId} className="bg-secondary/20 rounded-xl border border-border/50 p-6 space-y-4">
                        <div className="flex items-center gap-2 pb-3 border-b border-border/50">
                          <span className="text-lg">{channel.icon}</span>
                          <h3 className="font-semibold text-foreground">{channel.label} Configuration</h3>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {config.fields.map((field, idx) => (
                            <div key={idx} className="space-y-1.5">
                              <label className="text-xs font-medium text-muted-foreground">{field.label}</label>
                              <Input
                                placeholder={field.placeholder}
                                type={field.type || 'text'}
                                className="bg-card border-border focus:border-primary text-sm"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Navigation */}
          <div className="flex justify-between pt-8 mt-8 border-t border-border">
            <Button type="button" variant="outline" onClick={() => setCurrentStep(prev => Math.max(1, prev - 1))} disabled={currentStep === 1} className="border-border">
              <ArrowLeft className="w-4 h-4 mr-2" /> Back
            </Button>
            {currentStep < 4 ? (
              <Button type="button" onClick={() => setCurrentStep(prev => Math.min(4, prev + 1))} disabled={!canProceed()} className="bg-primary hover:bg-primary/90 text-primary-foreground">
                Next: {steps[currentStep]?.title} <ChevronRight className="w-4 h-4 ml-2" />
              </Button>
            ) : (
              <Button type="button" onClick={handleSave} className="bg-primary hover:bg-primary/90 text-primary-foreground shadow-glow">
                <Rocket className="w-4 h-4 mr-2" />
                {isEditing ? 'Update & Deploy' : 'Create & Deploy'}
              </Button>
            )}
          </div>
        </div>
      </div>
    </AppLayout>
  );
};

export default AgentConfig;
