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

import Ontology from '@/ontology-agent/Ontology';
import { scenarios, type Scenario } from '@/ontology-agent/example';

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
  const [example, setExample] = useState<Scenario>();
  const sampleMode = !!example;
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

  const thread = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const latest = thread.current?.querySelector('[data-latest="true"]');
    if (latest) latest.scrollIntoView({ block: 'start', behavior: 'smooth' });
    else thread.current?.scrollTo({ top: 0 });
  }, [requestText, instructions]);

  const loadExample = (item: Scenario) => {
    setDomain(item.domain);
    setPrompt('');
    thread.current?.scrollTo({ top: 0 });
    setRequestText(item.prompt);
    setDraft(structuredClone(item.draft));
    setSelectedTools(new Set());
    setReferenceFiles([]);
    setInstructions([]);
    setExample(item);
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
    setExample(undefined);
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

    if (drafting || saving || refining) return;
    if (editing) {
      await handleRefine(trimmed, undefined, true);
      return;
    }
    const match = scenarios.find(item => item.prompt === trimmed && item.domain === domain);
    if (match && !referenceFiles.length && !sampleMode) {
      loadExample(match);
      return;
    }

    const fileContext = referenceFiles
      .map((file) => `Reference file: ${file.name}\n${file.content}`)
      .join('\n\n');
    const description = fileContext ? `${trimmed}\n\n${fileContext}` : trimmed;

    setDrafting(true);
    setDraft(null);
    setRequestText(trimmed);
    setExample(undefined);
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

  const handleRefine = async (instruction: string, section?: RefineSection, fromComposer = false) => {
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
      if (fromComposer) setPrompt('');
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

  const editing = Boolean(draft && !sampleMode && !savedAgentId && !pendingAgent);
  return (
    <AppLayout fillViewport contentClassName="p-0">
      <div className="mx-auto flex h-full w-full max-w-[1550px] flex-col px-3 sm:px-6">
        <div className="flex shrink-0 items-center justify-between gap-2 py-3">
          <h1 className="flex items-center gap-2 font-semibold"><Sparkles size={18} className="text-primary" /> Agent workspace</h1>
          <Button type="button" size="sm" variant="outline" disabled={drafting || refining || saving} onClick={startNewRequest}>
            <Plus size={15} /> New request
          </Button>
        </div>
        <div ref={thread} role="region" aria-label="Design conversation" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pb-4">
            {!requestText && !draft && !drafting && (
              <div className="mt-4 rounded-3xl bg-gradient-to-b from-primary/10 to-transparent p-5 sm:p-10">
                <div className="mx-auto max-w-2xl text-center">
                  <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <Bot className="h-7 w-7" />
                  </div>
                  <h2 className="text-2xl font-semibold text-foreground">
                    What should we build today?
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
                  </div>
                </div>
              </div>
            )}

            {!requestText && (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {scenarios.map(item => (
                  <article key={item.domain} className="flex flex-col rounded-2xl border bg-card p-4 shadow-sm">
                    <div className="flex justify-between text-xs font-medium text-primary">
                      {item.domain}<span>{item.stages.length ? item.stages.flat().length + ' agents' : '1 agent'}</span>
                    </div>
                    <h3 className="my-2 font-semibold">{item.draft.name}</h3>
                    <p className="flex-1 text-sm text-muted-foreground">{item.prompt}</p>
                    <div className="mt-3 flex gap-2">
                      <Button size="sm" onClick={() => loadExample(item)}>Preview</Button>
                      <Button size="sm" variant="outline" onClick={() => {
                        setDomain(item.domain);
                        setPrompt(item.prompt);
                        textareaRef.current?.focus();
                      }}>Use prompt</Button>
                    </div>
                  </article>
                ))}
              </div>
            )}
            {requestText && (
              <section className="mb-5 ml-auto max-w-[90%] rounded-2xl rounded-tr-sm bg-primary/10 p-4">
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

                {instructions.map((message, index) => (
                  <p key={index} data-latest={index === instructions.length - 1} className="ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-primary/10 p-4 text-sm">{message}</p>
                ))}
                <Ontology catalogue={tools} prompt={[requestText,...instructions].join(" ")} draft={draft} domain={domain} selected={selectedTools} example={example} />
                {example && (
                  <details open className="rounded-2xl border bg-card p-4 text-sm">
                    <summary className="cursor-pointer font-semibold">Original example · simulated conversation</summary>
                    <div className="mt-3 space-y-3">
                      {example.conversation.map((line, i) => (
                        <p key={i} className={i % 2 ? '' : 'ml-auto w-fit rounded-xl bg-secondary p-3'}>{line}</p>
                      ))}
                    </div>
                  </details>
                )}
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
                      disabled={saving || refining || sampleMode || blockers.length > 0}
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

        </div>
        <div className="max-h-[45%] shrink-0 overflow-y-auto py-2">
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
                    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      void handleDraft();
                    }
                  }}
                  placeholder={editing ? "Describe a change to this agent…" : "Describe the AI workforce you want to create…"}
                  aria-label="Describe an AI workforce"
                  disabled={drafting || refining || saving}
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
                    disabled={editing || drafting || referenceFiles.length >= 3}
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
                    disabled={!!draft || drafting}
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
                    className="hidden sm:block h-9 max-w-48 rounded-md border border-input bg-background px-2 text-xs text-foreground outline-none focus:ring-2 focus:ring-ring"
                  >
                    {visibleModels.map((model) => (
                      <option key={model} value={model}>
                        {model}
                      </option>
                    ))}
                  </select>

                  <span className="hidden sm:inline text-[10px] text-muted-foreground">
                    Model set in Settings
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
                      disabled={drafting || saving || refining || prompt.trim().length < 10}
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
                   {editing ? 'Enter to refine · New request to start over' : 'TXT, MD, CSV or JSON · 100 KB each'} · {tools.length} tools available
                </p>
              </form>
            </div>
      </div>
    </AppLayout>
  );
};

export default Workspace;
