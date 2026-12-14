import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUp,
  Bot,
  Check,
  FileText,
  Loader2,
  Mic,
  Paperclip,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import AppLayout from '@/components/AppLayout';
import ReviewWorkbench from '@/components/agent-create/ReviewWorkbench';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { fetchAllTools } from '@/config/defaultTools';
import { DOMAINS, type AgentPlatform, type Tool } from '@/types/agent';
import { draftAgent, refineAgent, type AgentDraft, type RefineSection } from '@/lib/agentDraftApi';
import { buildAgentFormData, readinessIssues } from '@/lib/draftToAgent';
import { generateAgentConfigJSON, generateToolsInfoJSON } from '@/utils/agentJsonGenerator';
import { persistAgentDocuments } from '@/lib/persistenceApi';
import { useAgentStore } from '@/stores/agentStore';
import { useAuthStore } from '@/stores/authStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { cn } from '@/lib/utils';

const DEMO_PROMPT =
  'Build a customer support agent that tracks orders, answers delivery questions, and asks for an order ID and email before looking up an order. It must never reveal another customer’s information.';

const DEMO_DRAFT: AgentDraft = {
  understanding:
    'Helps customers check order status and delivery details, while protecting each customer’s account information.',
  name: 'Order Support Assistant',
  capabilities: [
    {
      label: 'Track an order',
      description: 'Find the current order status and estimated delivery date.',
      tool: null,
    },
    {
      label: 'Answer delivery questions',
      description: 'Explain shipping progress and the next expected delivery step.',
      tool: null,
    },
  ],
  requiredInfo: ['Order ID', 'Email address'],
  guardrails: ['Never reveal another customer’s order or personal information.'],
  responseStyle: 'Friendly',
  droppedTools: [],
};

const MAX_FILE_BYTES = 100_000;
const MAX_TOTAL_FILE_BYTES = 250_000;

interface ReferenceFile {
  name: string;
  content: string;
  size: number;
}

interface SpeechRecognitionResultItem {
  transcript: string;
}

interface SpeechRecognitionResult extends ArrayLike<SpeechRecognitionResultItem> {
  isFinal: boolean;
}

interface SpeechRecognitionEvent {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResult>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechWindow extends Window {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
}

interface OntologyPanelProps {
  draft: AgentDraft | null;
}

const OntologyPanel = ({ draft }: OntologyPanelProps) => {
  const nodes = draft
    ? [
        draft.name || 'New workforce',
        draft.capabilities[0]?.label || 'Capabilities',
        draft.requiredInfo[0] || 'Inputs',
        draft.capabilities[1]?.label || 'Tools & data',
      ]
    : ['New workforce', 'Capabilities', 'Inputs', 'Tools & data'];

  return (
    <aside className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-foreground">Ontology</h2>
          <p className="mt-1 text-xs text-muted-foreground">Agent concept map</p>
        </div>
        <span className="rounded-full bg-secondary px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          Preview
        </span>
      </div>

      <div className="relative mt-5 flex min-h-56 items-center justify-center overflow-hidden rounded-xl border border-dashed border-border bg-background/70 p-4">
        <svg
          aria-hidden="true"
          className="absolute inset-0 h-full w-full text-primary/30"
          viewBox="0 0 300 210"
          preserveAspectRatio="none"
        >
          <line x1="150" y1="52" x2="70" y2="145" stroke="currentColor" strokeWidth="2" />
          <line x1="150" y1="52" x2="230" y2="145" stroke="currentColor" strokeWidth="2" />
          <line x1="70" y1="145" x2="230" y2="145" stroke="currentColor" strokeWidth="2" />
        </svg>
        <div className="relative grid w-full grid-cols-2 gap-x-4 gap-y-12">
          {nodes.map((node, index) => (
            <div
              key={`${index}-${node}`}
              className={cn(
                'mx-auto flex min-h-11 max-w-full items-center gap-2 rounded-xl border px-3 py-2 text-xs shadow-sm',
                index === 0
                  ? 'col-span-2 border-primary/30 bg-primary/10 font-semibold text-primary'
                  : 'border-border bg-card text-foreground'
              )}
            >
              <span
                className={cn(
                  'h-2 w-2 shrink-0 rounded-full',
                  index === 0 ? 'bg-primary' : 'bg-muted-foreground/50'
                )}
              />
              <span className="max-w-40 truncate">{node}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-4 flex gap-2 rounded-lg bg-secondary/60 p-3">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p className="text-xs leading-relaxed text-muted-foreground">
          {draft
            ? 'A visual preview from the current draft. Ontology data services are not connected yet.'
            : 'Reserved for the future ontology service. This preview is generated from UI data only.'}
        </p>
      </div>
    </aside>
  );
};

const Workspace = () => {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const addAgent = useAgentStore((state) => state.addAgent);
  const setAgentStatus = useAgentStore((state) => state.setAgentStatus);
  const providers = useSettingsStore((state) => state.providers);
  const activeModels = useMemo(
    () =>
      providers.flatMap((provider) =>
        provider.isActive
          ? provider.models.filter((model) => model.isActive).map((model) => model.name)
          : []
      ),
    [providers]
  );
  const [modelPreference, setModelPreference] = useState(() => {
    if (typeof window === 'undefined') return 'Gemini 2.5 Flash';
    return localStorage.getItem('agent-workspace-model') || 'Gemini 2.5 Flash';
  });
  const [prompt, setPrompt] = useState('');
  const [domain, setDomain] = useState<string>('Telecom');
  const [referenceFiles, setReferenceFiles] = useState<ReferenceFile[]>([]);
  const [draft, setDraft] = useState<AgentDraft | null>(null);
  const [selectedTools, setSelectedTools] = useState<Set<string>>(new Set());
  const [tools, setTools] = useState<Tool[]>([]);
  const [toolsLoading, setToolsLoading] = useState(true);
  const [toolsError, setToolsError] = useState<string | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [refining, setRefining] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sampleMode, setSampleMode] = useState(false);
  const [requestText, setRequestText] = useState('');
  const [pendingAgent, setPendingAgent] = useState<AgentPlatform | null>(null);
  const [savedAgentId, setSavedAgentId] = useState<string | null>(null);
  const [instructions, setInstructions] = useState<string[]>([]);
  const [listening, setListening] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const toolPayload = useMemo(
    () => tools.map((tool) => ({ name: tool.name, description: tool.description || '' })),
    [tools]
  );
  const chosenTools = useMemo(
    () => tools.filter((tool) => selectedTools.has(tool.name)),
    [tools, selectedTools]
  );
  const issues = useMemo(() => readinessIssues(draft, chosenTools), [draft, chosenTools]);
  const blockers = issues.filter((issue) => issue.level === 'block');
  const visibleModels = activeModels.length ? activeModels : ['Gemini 2.5 Flash'];

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 180)}px`;
  }, [prompt]);

  const loadTools = useCallback(async () => {
    if (!isAuthenticated) return;
    setToolsLoading(true);
    setToolsError(null);
    try {
      const result = await fetchAllTools();
      setTools(result.tools);
      if (result.connectorErrors.length) {
        setToolsError(`Some connectors could not be reached: ${result.connectorErrors.join(', ')}`);
      }
    } catch (error) {
      setTools([]);
      setToolsError(
        error instanceof Error ? error.message : 'The live tool catalogue could not be loaded.'
      );
    } finally {
      setToolsLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      return () => recognitionRef.current?.stop();
    }
    void loadTools();
    return () => {
      recognitionRef.current?.stop();
    };
  }, [isAuthenticated, loadTools]);

  const loadExample = () => {
    setDomain('Retail');
    setPrompt(DEMO_PROMPT);
    setRequestText(DEMO_PROMPT);
    setDraft(DEMO_DRAFT);
    setSelectedTools(new Set());
    setReferenceFiles([]);
    setInstructions([]);
    setSampleMode(true);
    setPendingAgent(null);
    setSavedAgentId(null);
    textareaRef.current?.focus();
  };

  const startNewRequest = () => {
    setPrompt('');
    setRequestText('');
    setDraft(null);
    setReferenceFiles([]);
    setInstructions([]);
    setSampleMode(false);
    setPendingAgent(null);
    setSavedAgentId(null);
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const selected = Array.from(files);
    const availableCount = Math.max(0, 3 - referenceFiles.length);
    if (selected.length > availableCount) {
      toast.error('Attach up to three text files per request.');
      return;
    }

    try {
      const additions: ReferenceFile[] = [];
      let totalBytes = referenceFiles.reduce((sum, file) => sum + file.size, 0);
      for (const file of selected) {
        if (!/\.(txt|md|csv|json)$/i.test(file.name)) {
          throw new Error(`${file.name}: attach TXT, Markdown, CSV, or JSON files only.`);
        }
        if (file.size > MAX_FILE_BYTES || totalBytes + file.size > MAX_TOTAL_FILE_BYTES) {
          throw new Error('Reference files must be under 100 KB each and 250 KB total.');
        }
        additions.push({ name: file.name, content: await file.text(), size: file.size });
        totalBytes += file.size;
      }
      setReferenceFiles((current) => [...current, ...additions]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not read the selected file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleMic = () => {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    const speechWindow = window as SpeechWindow;
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      toast.error('Voice input is not supported in this browser.');
      return;
    }

    const recognition = new Recognition();
    recognition.lang = navigator.language || 'en-US';
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .slice(event.resultIndex)
        .map((result) => result[0]?.transcript || '')
        .join('');
      if (transcript) {
        setPrompt((current) => `${current}${current.trim() ? ' ' : ''}${transcript}`);
      }
    };
    recognition.onerror = () => {
      setListening(false);
      toast.error('Voice input could not be captured. Check microphone permissions.');
    };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  };

  const handleDraft = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const trimmed = prompt.trim();
    if (trimmed.length < 10) {
      toast.error('Describe the agent in a little more detail before sending.');
      textareaRef.current?.focus();
      return;
    }

    const fileContext = referenceFiles
      .map((file) => `Reference file: ${file.name}\n${file.content}`)
      .join('\n\n');
    const description = fileContext ? `${trimmed}\n\n${fileContext}` : trimmed;

    setDrafting(true);
    setDraft(null);
    setRequestText(trimmed);
    setSampleMode(false);
    setSavedAgentId(null);
    setPendingAgent(null);
    setInstructions([]);
    try {
      const result = await draftAgent({ description, domain, tools: toolPayload });
      setDraft(result);
      setSelectedTools(
        new Set(result.capabilities.map((capability) => capability.tool).filter(
          (tool): tool is string => Boolean(tool)
        ))
      );
      setPrompt('');
      setReferenceFiles([]);
      if (result.droppedTools.length) {
        toast.warning(`Ignored ${result.droppedTools.length} unavailable tool suggestion(s).`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create the agent draft.');
    } finally {
      setDrafting(false);
    }
  };

  const handleRefine = async (instruction: string, section?: RefineSection) => {
    if (!draft || sampleMode) {
      toast.info('Send a request to generate a live draft before refining the example.');
      return;
    }
    setRefining(true);
    try {
      const updated = await refineAgent({
        draft,
        instruction,
        domain,
        tools: toolPayload,
        section,
        previousInstructions: instructions,
      });
      setDraft(updated);
      setInstructions((current) => [...current, instruction]);
      setSelectedTools((current) => {
        const next = new Set(current);
        updated.capabilities.forEach((capability) => {
          if (capability.tool) next.add(capability.tool);
        });
        return next;
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not refine the draft.');
    } finally {
      setRefining(false);
    }
  };

  const toggleTool = (name: string) => {
    setSelectedTools((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const saveAgent = async () => {
    if (!draft || sampleMode || blockers.length || saving) return;
    setSaving(true);
    try {
      let agent = pendingAgent;
      if (!agent) {
        const formData = buildAgentFormData({ draft, domain, tools: chosenTools });
        const created = addAgent(formData);
        setAgentStatus(created.id, 'active');
        agent = useAgentStore.getState().getAgent(created.id) || {
          ...created,
          status: 'active',
        };
        setPendingAgent(agent);
      }

      await persistAgentDocuments({
        agentId: agent.id,
        agentName: agent.name,
        domain: agent.domain,
        agenticJson: generateAgentConfigJSON(agent),
        toolsJson: generateToolsInfoJSON(agent.toolsRegistry),
        platformJson: agent,
      });
      setSavedAgentId(agent.id);
      setPendingAgent(null);
      toast.success(`${agent.name} was saved to your AI Workforce.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save this workforce.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppLayout contentClassName="p-4 sm:p-6">
      <div className="mx-auto flex min-h-full w-full max-w-[1500px] flex-col">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="mb-2 inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              <Sparkles className="h-3.5 w-3.5" />
              Agent workspace
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              What should we build today?
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              Describe the workforce you need. Review its capabilities, tools, and guardrails here
              before saving it.
            </p>
          </div>
          <Button type="button" variant="outline" onClick={startNewRequest} className="gap-2">
            <Plus className="h-4 w-4" />
            New request
          </Button>
        </div>

        <div className="grid flex-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0">
            {!requestText && !draft && !drafting && (
              <div className="mb-6 rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
                <div className="mx-auto max-w-2xl text-center">
                  <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <Bot className="h-7 w-7" />
                  </div>
                  <h2 className="text-lg font-semibold text-foreground">
                    Start with a conversation
                  </h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Explain the task, who the agent helps, and any rules it must follow.
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setPrompt('Create an agent that helps customers understand their bill and answer questions about charges.')
                      }
                      className="rounded-full border border-border bg-background px-3 py-2 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                    >
                      Billing support agent
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPrompt('Create an agent that qualifies sales leads, captures their needs, and recommends the right product.')
                      }
                      className="rounded-full border border-border bg-background px-3 py-2 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                    >
                      Sales qualification agent
                    </button>
                    <button
                      type="button"
                      onClick={loadExample}
                      className="rounded-full border border-primary/30 bg-primary/5 px-3 py-2 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
                    >
                      Show example input & output
                    </button>
                  </div>
                </div>
              </div>
            )}

            {requestText && (
              <section className="mb-5 rounded-2xl border border-border bg-card p-5 shadow-sm">
                <div className="flex items-start gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-foreground">
                    You
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-foreground">Your request</p>
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] text-muted-foreground">
                        {domain}
                      </span>
                      {sampleMode && (
                        <span className="rounded-full bg-warning/10 px-2 py-0.5 text-[10px] font-semibold text-warning">
                          Example preview · not generated or saved
                        </span>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                      {requestText}
                    </p>
                  </div>
                </div>
              </section>
            )}

            {drafting && (
              <div className="mb-5 flex items-center gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-5 text-sm text-foreground">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                Designing a workforce from your request…
              </div>
            )}

            {draft && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-primary" />
                      <h2 className="font-semibold text-foreground">Workforce design</h2>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Review each section below. Changes are not saved until you choose Create workforce.
                    </p>
                  </div>
                  {sampleMode && (
                    <span className="rounded-full border border-warning/30 bg-warning/10 px-3 py-1 text-xs font-medium text-warning">
                      Sample data
                    </span>
                  )}
                </div>

                <ReviewWorkbench
                  draft={draft}
                  onChange={setDraft}
                  domain={domain}
                  tools={tools}
                  selectedTools={selectedTools}
                  onToggleTool={toggleTool}
                  toolsLoading={toolsLoading}
                  toolsError={toolsError}
                  onRetryTools={() => void loadTools()}
                  onRefine={handleRefine}
                  refining={refining}
                />

                {issues.length > 0 && (
                  <div className="rounded-xl border border-warning/30 bg-warning/5 p-4">
                    {issues.map((issue) => (
                      <p
                        key={issue.message}
                        className={cn(
                          'flex items-start gap-2 text-xs leading-relaxed',
                          issue.level === 'block' ? 'text-destructive' : 'text-warning'
                        )}
                      >
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        {issue.message}
                      </p>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    {savedAgentId ? (
                      <>
                        <Check className="h-4 w-4 text-success" />
                        Saved and ready to test
                      </>
                    ) : sampleMode ? (
                      'Example preview only — send a real request to create an agent.'
                    ) : (
                      'Nothing is saved until you create the workforce.'
                    )}
                  </div>
                  {savedAgentId ? (
                    <Button asChild className="gap-2">
                      <Link to={`/agents/${savedAgentId}/chat?new=1`}>
                        Start test conversation
                        <ArrowUp className="h-4 w-4 rotate-45" />
                      </Link>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      onClick={() => void saveAgent()}
                      disabled={saving || sampleMode || blockers.length > 0}
                      className="gap-2"
                    >
                      {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                      {saving ? 'Saving workforce…' : pendingAgent ? 'Retry save' : 'Create workforce'}
                    </Button>
                  )}
                </div>
              </section>
            )}

            {!requestText && !draft && !drafting && toolsError && (
              <div className="mb-5 flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/5 p-3 text-xs text-warning">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                Live tools are unavailable right now. You can still describe a workforce; connect the
                API and MCP services to discover available tools.
              </div>
            )}

            <div className={cn('sticky bottom-3 z-20 mt-5', !draft && !requestText && 'mt-0')}>
              <form
                onSubmit={(event) => void handleDraft(event)}
                className="rounded-2xl border border-border bg-card p-3 shadow-lg shadow-foreground/5"
              >
                {referenceFiles.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-2">
                    {referenceFiles.map((file) => (
                      <span
                        key={file.name}
                        className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-secondary px-2.5 py-1.5 text-xs text-foreground"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0 text-primary" />
                        <span className="max-w-48 truncate">{file.name}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${file.name}`}
                          onClick={() =>
                            setReferenceFiles((current) => current.filter((entry) => entry !== file))
                          }
                          className="rounded-full p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <Textarea
                  ref={textareaRef}
                  rows={1}
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      void handleDraft();
                    }
                  }}
                  placeholder="Describe the AI workforce you want to create…"
                  aria-label="Describe an AI workforce"
                  disabled={drafting}
                  className="max-h-44 min-h-12 resize-none border-0 bg-transparent px-2 py-3 text-sm shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
                />

                <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".txt,.md,.csv,.json,text/plain,text/markdown,text/csv,application/json"
                    multiple
                    className="hidden"
                    onChange={(event) => void handleFiles(event.target.files)}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="gap-1.5 text-muted-foreground"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={drafting || referenceFiles.length >= 3}
                  >
                    <Paperclip className="h-4 w-4" />
                    Attach files
                  </Button>
                  <label className="sr-only" htmlFor="workspace-domain">
                    Industry
                  </label>
                  <select
                    id="workspace-domain"
                    value={domain}
                    onChange={(event) => setDomain(event.target.value)}
                    disabled={drafting}
                    className="h-9 max-w-36 rounded-md border border-input bg-background px-2 text-xs text-foreground outline-none focus:ring-2 focus:ring-ring"
                  >
                    {DOMAINS.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>

                  <label className="sr-only" htmlFor="workspace-model">
                    Model preference
                  </label>
                  <select
                    id="workspace-model"
                    value={visibleModels.includes(modelPreference) ? modelPreference : visibleModels[0]}
                    onChange={(event) => {
                      setModelPreference(event.target.value);
                      localStorage.setItem('agent-workspace-model', event.target.value);
                    }}
                    title="Visual preference only. The existing backend uses the model configured in Settings."
                    className="h-9 max-w-48 rounded-md border border-input bg-background px-2 text-xs text-foreground outline-none focus:ring-2 focus:ring-ring"
                  >
                    {visibleModels.map((model) => (
                      <option key={model} value={model}>
                        {model}
                      </option>
                    ))}
                  </select>

                  <span className="text-[10px] text-muted-foreground">
                    Model preference only · managed by backend Settings
                  </span>
                  <div className="ml-auto flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={handleMic}
                      aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                      title={listening ? 'Stop voice input' : 'Voice input'}
                      className={cn('h-9 w-9 rounded-full', listening && 'border-destructive text-destructive')}
                    >
                      <Mic className="h-4 w-4" />
                    </Button>
                    <Button
                      type="submit"
                      size="icon"
                      disabled={drafting || prompt.trim().length < 10}
                      aria-label="Send request"
                      title="Send request"
                      className="h-9 w-9 rounded-full"
                    >
                      {drafting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ArrowUp className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>
                <p className="mt-2 px-2 text-[10px] text-muted-foreground">
                  Text files only (TXT, MD, CSV, JSON), up to 100 KB each. File content is included in
                  the existing agent-draft request; no backend contract changes.
                </p>
              </form>
            </div>
          </div>

          <div className="space-y-4 xl:sticky xl:top-20">
            <OntologyPanel draft={draft} />
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs font-semibold text-foreground">Connected tools</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {toolsLoading ? 'Checking available tools…' : `${tools.length} available`}
              </p>
              {toolsError && (
                <p className="mt-2 text-xs leading-relaxed text-warning">
                  Tools require the Studio API and MCP service. You can still prepare a draft without
                  them.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
};

export default Workspace;
