import { useState } from 'react';
import { Bot, Check, Pencil } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { AgentDraft, RefineSection } from '@/lib/agentDraftApi';
import type { Tool } from '@/types/agent';
import RefineBox from './RefineBox';
import AutoTextarea from './AutoTextarea';
import {
  CapabilitiesEditor,
  GuardrailsEditor,
  RequiredInfoEditor,
  ToolsEditor,
  VoiceEditor,
} from './SectionEditors';

export type SpecSection = 'capabilities' | 'requiredInfo' | 'tools' | 'guardrails' | 'voice';

interface ReviewWorkbenchProps {
  draft: AgentDraft;
  onChange: (draft: AgentDraft) => void;
  domain: string;
  tools: Tool[];
  selectedTools: Set<string>;
  onToggleTool: (name: string) => void;
  toolsLoading: boolean;
  toolsError: string | null;
  onRetryTools: () => void;
  onRefine: (instruction: string, scope?: RefineSection) => void;
  refining: boolean;
}

interface SectionSpec {
  id: SpecSection;
  title: string;
  meaning: string;
  /** The current answer, carried on the rail so it reads without clicking. */
  value: string;
  warn: boolean;
  refine: string;
  examples?: string[];
}

/**
 * The reviewed workforce: who it is up top, then everything it consists of on
 * the left with one part open on the right.
 *
 * Four earlier layouts failed for the same two reasons. A stack of sections —
 * as cards, as a grid, or as an accordion — reads as a long list whatever the
 * styling, and it grows with the agent. And a collapsed section shows a label
 * instead of an answer, so the screen stops describing the agent at exactly
 * the moment you want to judge it. The rail fixes both: it carries every part
 * WITH its current value, and the pane beside it has room to edit one
 * properly. There is no read/edit mode because none is needed — the rail is
 * the reading, the pane is the working.
 *
 * Identity sits in its own band above rather than inside the rail. It belongs
 * to the whole workforce rather than to any one part, and the brief is a
 * paragraph — in a 300px rail it was being read through a slot.
 */
const ReviewWorkbench = ({
  draft,
  onChange,
  domain,
  tools,
  selectedTools,
  onToggleTool,
  toolsLoading,
  toolsError,
  onRetryTools,
  onRefine,
  refining,
}: ReviewWorkbenchProps) => {
  const [active, setActive] = useState<SpecSection>('capabilities');
  const [editingName, setEditingName] = useState(false);

  const update = <K extends keyof AgentDraft>(key: K, value: AgentDraft[K]) =>
    onChange({ ...draft, [key]: value });

  const chosen = tools.filter((t) => selectedTools.has(t.name));
  // On a rebuilt draft a missing tool link means the pairing was never
  // recorded, not that nothing can do the job -- so it is not a gap.
  const unmatched = draft.reconstructed
    ? 0
    : draft.capabilities.filter((c) => !c.tool).length;

  const sections: SectionSpec[] = [
    {
      id: 'capabilities',
      title: 'Capabilities & Actions',
      meaning: 'What this workforce handles, and the system behind each one.',
      value: !draft.capabilities.length
        ? 'Nothing yet'
        : draft.reconstructed
          // "all connected" would be a claim about links this draft never had.
          ? `${draft.capabilities.length} capabilities`
          : unmatched
            ? `${draft.capabilities.length} · ${unmatched} without a system`
            : `${draft.capabilities.length} · all connected`,
      warn: !draft.capabilities.length || unmatched > 0,
      refine: 'e.g. also let it track an order',
      examples: ['Add order tracking', 'Drop the last one'],
    },
    {
      id: 'requiredInfo',
      title: 'Inputs & Identifiers',
      meaning: 'Details it collects from the customer before it can act.',
      value: draft.requiredInfo.length ? draft.requiredInfo.join(', ') : 'Nothing required',
      warn: false,
      refine: 'e.g. it should also ask for the account ID',
      examples: ['Ask for an email too'],
    },
    {
      id: 'tools',
      title: 'Tools and Interfaces',
      meaning: 'The live connections this workforce is allowed to call.',
      value: chosen.length ? `${chosen.length} of your ${tools.length} in use` : 'None connected',
      warn: !chosen.length,
      refine: 'e.g. use the coverage tool for network questions',
    },
    {
      id: 'guardrails',
      title: 'Business Rules & Restrictions',
      meaning: 'The boundaries this workforce must never cross, on every reply.',
      value: draft.guardrails.length
        ? `${draft.guardrails.length} enforced on every reply`
        : 'No rules set',
      warn: !draft.guardrails.length,
      refine: 'e.g. never discuss competitor pricing',
      examples: ['Add a refund rule', 'Make them stricter'],
    },
    {
      id: 'voice',
      title: 'Response Tone',
      meaning: 'How it speaks to your customers, in every reply.',
      value: draft.responseStyle,
      warn: false,
      refine: 'e.g. warmer, and apologise first',
    },
  ];

  const current = sections.find((s) => s.id === active) ?? sections[0];

  const editorFor = (id: SpecSection) => {
    switch (id) {
      case 'capabilities':
        return <CapabilitiesEditor draft={draft} onChange={onChange} />;
      case 'requiredInfo':
        return <RequiredInfoEditor draft={draft} onChange={onChange} />;
      case 'guardrails':
        return <GuardrailsEditor draft={draft} onChange={onChange} />;
      case 'voice':
        return <VoiceEditor draft={draft} onChange={onChange} />;
      case 'tools':
        return (
          <ToolsEditor
            draft={draft}
            tools={tools}
            selected={selectedTools}
            onToggle={onToggleTool}
            loading={toolsLoading}
            error={toolsError}
            onRetry={onRetryTools}
          />
        );
    }
  };

  return (
    <div className="space-y-3">
      {/* Who this is — its own band, laid out across the full width so the
          brief reads as a paragraph rather than a column. */}
      <section className="rounded-lg border border-border bg-card p-5">
        <div className="flex items-start gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Bot className="h-5 w-5" />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                {editingName ? (
                  <Input
                    autoFocus
                    value={draft.name}
                    onChange={(e) => update('name', e.target.value)}
                    onBlur={() => setEditingName(false)}
                    onKeyDown={(e) => e.key === 'Enter' && setEditingName(false)}
                    className="h-9 max-w-sm text-lg font-bold"
                  />
                ) : (
                  <h2 className="text-lg font-bold text-foreground">
                    {draft.name || 'Untitled workforce'}
                  </h2>
                )}
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {domain} · 7-stage pipeline
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingName((v) => !v)}
                aria-label={editingName ? 'Done renaming' : 'Rename workforce'}
                className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                {editingName ? <Check className="h-4 w-4" /> : <Pencil className="h-4 w-4" />}
              </button>
            </div>

            <div className="mt-3 max-w-[120ch] border-t border-border pt-3">
              <AutoTextarea
                value={draft.understanding}
                onChange={(e) => update('understanding', e.target.value)}
                placeholder="What this workforce is for…"
              />
            </div>
          </div>
        </div>
      </section>

      {/* What it consists of. */}
      <div className="grid overflow-hidden rounded-lg border border-border bg-card lg:grid-cols-[288px_1fr]">
        <nav className="flex flex-col gap-1 border-border bg-secondary/40 p-3 lg:border-r">
          {sections.map((spec) => {
            const isActive = spec.id === active;
            return (
              <button
                key={spec.id}
                type="button"
                onClick={() => setActive(spec.id)}
                aria-current={isActive ? 'true' : undefined}
                className={cn(
                  'rounded-md border-l-2 px-3 py-2.5 text-left transition-colors',
                  isActive
                    ? 'border-l-primary bg-card shadow-sm'
                    : 'border-l-transparent hover:bg-background/70'
                )}
              >
                <span
                  className={cn(
                    'block text-[13px] font-semibold',
                    isActive ? 'text-primary' : 'text-foreground'
                  )}
                >
                  {spec.title}
                </span>
                {/* The answer, not just the label — this is what makes the rail
                    a reading of the workforce rather than a menu. */}
                <span
                  className={cn(
                    'mt-0.5 block truncate text-xs',
                    spec.warn ? 'text-warning' : 'text-muted-foreground'
                  )}
                >
                  {spec.value}
                </span>
              </button>
            );
          })}
        </nav>

        {/* One part, with room. Nothing here stretches: the refine box follows
            the content directly, so a short section leaves trailing padding
            rather than a hole in the middle of the pane. */}
        <section className="flex min-w-0 flex-col p-5">
          <header className="mb-3.5">
            <h3 className="text-base font-bold text-foreground">{current.title}</h3>
            <p className="mt-0.5 text-[13px] text-muted-foreground">{current.meaning}</p>
          </header>

          <div className="min-w-0">{editorFor(current.id)}</div>

          {current.id === 'capabilities' && (
            <div className="mt-3.5 flex flex-wrap items-center gap-2.5 border-t border-border pt-3.5">
              <p className="flex-1 text-xs text-muted-foreground">
                Using <span className="font-semibold text-foreground">{chosen.length}</span> of your{' '}
                {tools.length} live connections
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setActive('tools')}
                className="text-xs"
              >
                Browse tools
              </Button>
            </div>
          )}

          <div className="mt-3.5 border-t border-border pt-3.5">
            <p className="mb-2 text-xs font-semibold text-muted-foreground">
              Or describe the change
            </p>
            {/* Scoped by where it sits: this changes the open part and leaves
                the rest of the workforce alone. */}
            <RefineBox
              onRefine={(instruction) => onRefine(instruction, current.id as RefineSection)}
              busy={refining}
              placeholder={current.refine}
              examples={current.examples}
            />
          </div>
        </section>
      </div>
    </div>
  );
};

export default ReviewWorkbench;
