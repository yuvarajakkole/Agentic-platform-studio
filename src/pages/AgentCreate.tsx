import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import AppLayout from '@/components/AppLayout';
import { Button } from '@/components/ui/button';
import StepSpine, { type CreateStep } from '@/components/agent-create/StepSpine';
import DomainPicker from '@/components/agent-create/DomainPicker';
import DescribePanel from '@/components/agent-create/DescribePanel';
import ReviewWorkbench from '@/components/agent-create/ReviewWorkbench';
import DeployPanel from '@/components/agent-create/DeployPanel';
import {
  draftAgent,
  refineAgent,
  type AgentDraft,
  type RefineSection,
} from '@/lib/agentDraftApi';
import { buildAgentFormData, draftFromAgent, readinessIssues } from '@/lib/draftToAgent';
import { fetchAllTools } from '@/config/defaultTools';
import { findChannel } from '@/config/deploymentChannels';
import { useAgentStore } from '@/stores/agentStore';
import { getAgentDocuments, persistAgentDocuments } from '@/lib/persistenceApi';
import { generateAgentConfigJSON, generateToolsInfoJSON } from '@/utils/agentJsonGenerator';
import type { Tool } from '@/types/agent';
import { cn } from '@/lib/utils';

const STEP_COPY: Record<CreateStep, { title: string; sub: string }> = {
  domain: {
    title: 'Which industry is this workforce for?',
    sub: 'Agentic Studio works across industries. Pick one and we pre-load its vocabulary, roles and defaults.',
  },
  describe: {
    title: 'What should this workforce do?',
    sub: "Describe it the way you would to a new colleague. We design it and you review — nothing is created until you say so.",
  },
  review: {
    title: 'Review what we designed',
    sub: 'Who it is up top, what it consists of below. Pick a part to change it — the rest stays in view while you do.',
  },
  deploy: {
    title: 'Your AI workforce is ready. Where should it work?',
    sub: 'Choose a channel now, or deploy to the web widget and add more later.',
  },
};

/**
 * Create an agent in four steps: industry, description, review, deploy.
 *
 * The flow is the part that tested well, so it is unchanged in substance — say
 * what you need, correct what we propose. What changed is legibility. The
 * review screen names every part in plain language with a line explaining what
 * it means, shows its Edit control permanently instead of on hover, and prints
 * the system behind each capability where it can be read. The industry grid is
 * back at the front, because six industries on screen says something about the
 * platform that a dropdown cannot.
 */
const AgentCreate = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const editingId = id && id !== 'new' ? id : null;
  const { addAgent, updateAgent, getAgent, setAgentStatus } = useAgentStore();

  const [step, setStep] = useState<CreateStep>('domain');
  const [reached, setReached] = useState<CreateStep[]>(['domain']);

  const [domain, setDomain] = useState('Telecom');
  const [description, setDescription] = useState('');
  const [drafting, setDrafting] = useState(false);
  const [draft, setDraft] = useState<AgentDraft | null>(null);
  const [channel, setChannel] = useState('Web Widget');

  const [tools, setTools] = useState<Tool[]>([]);
  const [toolsLoading, setToolsLoading] = useState(true);
  const [toolsError, setToolsError] = useState<string | null>(null);
  const [selectedTools, setSelectedTools] = useState<Set<string>>(new Set());

  const [refining, setRefining] = useState(false);
  // Kept so a follow-up like "actually put it back" has something to refer to.
  const [instructions, setInstructions] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [loadingAgent, setLoadingAgent] = useState(Boolean(editingId));

  const goTo = (next: CreateStep) => {
    setStep(next);
    setReached((previous) => (previous.includes(next) ? previous : [...previous, next]));
  };

  const loadTools = useCallback(async () => {
    setToolsLoading(true);
    setToolsError(null);
    try {
      const { tools: all, connectorErrors } = await fetchAllTools();
      setTools(all);
      if (connectorErrors.length) {
        // One dead connector must not read as "you have no tools".
        toast.warning(`Couldn't reach ${connectorErrors.join(', ')} — its tools are unavailable.`);
      }
    } catch (e) {
      // A missing catalogue is a degraded state, not a blocked one — the agent
      // can be created without tools and have them connected later.
      setTools([]);
      setToolsError(e instanceof Error ? e.message : 'Could not reach the tool catalogue.');
    } finally {
      setToolsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTools();
  }, [loadTools]);

  /**
   * Reopen a saved agent.
   *
   * A stored draft is preferred because it is exactly what was approved. When
   * there is none -- true for every agent created before drafts were kept --
   * one is rebuilt from the saved agent rather than sending someone back to
   * describe it again. The rebuild is marked, because the one thing it cannot
   * recover is which system serves which capability.
   */
  useEffect(() => {
    if (!editingId) return;
    let cancelled = false;

    const restore = async () => {
      let saved = getAgent(editingId);
      if (!saved) {
        try {
          const docs = await getAgentDocuments(editingId);
          saved = docs?.platformJson;
        } catch {
          /* fall through to the not-found message */
        }
      }
      if (cancelled) return;

      if (saved) {
        const restored = (saved.draft as AgentDraft | undefined) ?? draftFromAgent(saved);
        setDraft(restored);
        setDomain(saved.domain || 'Telecom');
        setDescription(saved.teamPurpose || restored.understanding || '');
        setSelectedTools(new Set((saved.toolsRegistry || []).map((t: Tool) => t.name)));
        setChannel(saved.deploymentType || 'Web Widget');
        setStep('review');
        // Editing unlocks nothing: the agent already exists, so every step is
        // somewhere you are allowed to go.
        setReached(['domain', 'describe', 'review', 'deploy']);
      } else {
        toast.error('Workforce not found.');
      }
      setLoadingAgent(false);
    };

    void restore();
    return () => {
      cancelled = true;
    };
  }, [editingId, getAgent]);

  const toolPayload = useMemo(
    () => tools.map((t) => ({ name: t.name, description: t.description || '' })),
    [tools]
  );

  const handleDraft = async () => {
    setDrafting(true);
    try {
      const result = await draftAgent({ description, domain, tools: toolPayload });
      setDraft(result);
      setInstructions([]);
      // Start with exactly the systems the draft relies on. Anything else is an
      // explicit choice the analyst makes, not a default they have to undo.
      setSelectedTools(
        new Set(result.capabilities.map((c) => c.tool).filter((t): t is string => Boolean(t)))
      );
      if (result.droppedTools.length) {
        toast.warning(
          `Ignored ${result.droppedTools.length} suggested tool(s) your systems don't expose.`
        );
      }
      goTo('review');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not draft the agent.');
    } finally {
      setDrafting(false);
    }
  };

  const handleRefine = async (instruction: string, scope?: RefineSection) => {
    if (!draft) return;
    setRefining(true);
    try {
      const updated = await refineAgent({
        draft,
        instruction,
        domain,
        tools: toolPayload,
        section: scope,
        previousInstructions: instructions,
      });
      setDraft(updated);
      setInstructions((previous) => [...previous, instruction]);

      // A refinement can introduce a capability whose system was never ticked;
      // adopt those so the spec and the selection cannot drift apart.
      setSelectedTools((previous) => {
        const next = new Set(previous);
        updated.capabilities.forEach((c) => c.tool && next.add(c.tool));
        return next;
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not apply that change.');
    } finally {
      setRefining(false);
    }
  };

  const toggleTool = (name: string) =>
    setSelectedTools((previous) => {
      const next = new Set(previous);
      next.has(name) ? next.delete(name) : next.add(name);
      return next;
    });

  const chosenTools = useMemo(
    () => tools.filter((t) => selectedTools.has(t.name)),
    [tools, selectedTools]
  );
  const issues = useMemo(() => readinessIssues(draft, chosenTools), [draft, chosenTools]);
  const blockers = issues.filter((i) => i.level === 'block');

  const saveAgent = async (): Promise<string | null> => {
    if (!draft) return null;
    // Only record a channel the platform can actually serve. Selecting a
    // "coming soon" one is allowed so its setup can be seen, and the deploy
    // screen says the agent goes to the web widget for now — so saving that
    // pick as the deployment would make the record contradict the screen.
    const served = findChannel(channel)?.available ? channel : 'Web Widget';
    const formData = { ...buildAgentFormData({ draft, domain, tools: chosenTools }),
      entryChannels: [served], deploymentType: served };

    let agent;
    if (editingId) {
      updateAgent(editingId, formData);
      agent = getAgent(editingId);
    } else {
      agent = addAgent(formData);
    }
    if (!agent) return null;
    setAgentStatus(agent.id, 'active');

    const saved = { ...agent, status: 'active' as const };
    await persistAgentDocuments({
      agentId: saved.id,
      agentName: saved.name,
      domain: saved.domain,
      agenticJson: generateAgentConfigJSON(saved),
      toolsJson: generateToolsInfoJSON(saved.toolsRegistry),
      platformJson: saved,
    });
    return saved.id;
  };

  const finish = async (destination: 'chat' | 'agents') => {
    if (!draft || blockers.length) return;
    setCreating(true);
    try {
      const id = await saveAgent();
      if (!id) return;
      toast.success(editingId ? `${draft.name} updated.` : `${draft.name} is ready.`);
      navigate(destination === 'chat' ? `/agents/${id}/chat` : '/agents');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save the agent.');
      setCreating(false);
    }
  };

  const copy = STEP_COPY[step];

  return (
    <AppLayout>
      {loadingAgent && (
        <div className="flex h-[50vh] items-center justify-center gap-2 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          Loading agent…
        </div>
      )}

      {/* Full width, like every other page. The old mx-auto max-w-5xl was a
          reading-width cap from when this screen was one narrow column; the
          workbench wants the room, and the cap left ~290px dead on each side
          of a 1900px display. Long prose is capped per-block instead. */}
      <div className={cn(loadingAgent && 'hidden')}>
        <div className="mb-5 flex items-start gap-3">
          <button
            onClick={() => navigate('/agents')}
            aria-label="Back to your workforce"
            className="rounded-md p-2 transition-colors hover:bg-secondary"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold text-foreground">
              {editingId ? 'Edit AI workforce' : 'New AI workforce'}
            </h1>
            <StepSpine current={step} reached={reached} onGo={setStep} />
          </div>
        </div>

        <header className="mb-4">
          <h2 className="text-xl font-bold tracking-tight text-foreground">{copy.title}</h2>
          <p className="mt-1 max-w-[120ch] text-sm leading-relaxed text-muted-foreground">{copy.sub}</p>
        </header>

        {step === 'domain' && (
          <>
            <DomainPicker
              value={domain}
              onChange={setDomain}
              toolCount={tools.length}
              toolsLoading={toolsLoading}
            />
            <div className="mt-5 flex justify-end">
              <Button onClick={() => goTo('describe')} className="gap-2">
                Continue <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </>
        )}

        {step === 'describe' && (
          <>
            <DescribePanel
              description={description}
              onDescriptionChange={setDescription}
              domain={domain}
              onSubmit={handleDraft}
              loading={drafting}
              hasDraft={draft !== null}
            />
            <div className="mt-5 flex justify-between">
              <Button variant="outline" onClick={() => setStep('domain')} className="gap-2">
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
              {draft && (
                <Button variant="outline" onClick={() => setStep('review')} className="gap-2">
                  Keep current design <ArrowRight className="h-4 w-4" />
                </Button>
              )}
            </div>
          </>
        )}

        {step === 'review' && draft && (
          <>
            <ReviewWorkbench
              draft={draft}
              onChange={setDraft}
              domain={domain}
              tools={tools}
              selectedTools={selectedTools}
              onToggleTool={toggleTool}
              toolsLoading={toolsLoading}
              toolsError={toolsError}
              onRetryTools={loadTools}
              onRefine={handleRefine}
              refining={refining}
            />

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <Button variant="outline" onClick={() => setStep('describe')} className="gap-2">
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>

              <div className="flex flex-wrap items-center gap-3">
                {issues.length === 0 ? (
                  <span className="flex items-center gap-1.5 text-xs text-success">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Everything checks out
                  </span>
                ) : (
                  <span
                    className={cn(
                      'flex items-center gap-1.5 text-xs',
                      blockers.length ? 'text-destructive' : 'text-warning'
                    )}
                  >
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    {issues[0].message}
                  </span>
                )}
                <Button
                  onClick={() => goTo('deploy')}
                  disabled={blockers.length > 0}
                  className="gap-2"
                >
                  Continue <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </>
        )}

        {step === 'deploy' && draft && (
          <>
            <DeployPanel
              draft={draft}
              domain={domain}
              toolCount={chosenTools.length}
              channel={channel}
              onChannelChange={setChannel}
            />
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <Button variant="outline" onClick={() => setStep('review')} className="gap-2">
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
              <div className="flex flex-wrap gap-3">
                <Button variant="outline" onClick={() => finish('chat')} disabled={creating}>
                  Test it first
                </Button>
                <Button onClick={() => finish('agents')} disabled={creating} className="gap-2">
                  {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                  {creating ? 'Saving…' : editingId ? 'Save changes' : 'Deploy workforce'}
                </Button>
              </div>
            </div>
          </>
        )}
      </div>

    </AppLayout>
  );
};

export default AgentCreate;
