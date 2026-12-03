import { AlertTriangle, Shield, Wrench, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { RESPONSE_STYLES, type AgentDraft, type DraftCapability } from '@/lib/agentDraftApi';
import type { Tool } from '@/types/agent';
import EditableList from './EditableList';
import ToolPicker from './ToolPicker';

/**
 * The editors that live behind each tile.
 *
 * Kept together because they are variations on one idea — show this slice of
 * the draft, let it be corrected — and splitting five small editors across five
 * files would cost more in navigation than it saves in file length.
 */

interface CapabilitiesEditorProps {
  draft: AgentDraft;
  onChange: (draft: AgentDraft) => void;
}

export const CapabilitiesEditor = ({ draft, onChange }: CapabilitiesEditorProps) => {
  const remove = (index: number) =>
    onChange({ ...draft, capabilities: draft.capabilities.filter((_, i) => i !== index) });

  return (
    <div className="space-y-2">
      {draft.capabilities.map((capability: DraftCapability, i) => (
        <div
          key={`${capability.label}-${i}`}
          className="group rounded-xl border border-border bg-card p-3"
        >
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-foreground">{capability.label}</p>
              {capability.description && (
                <p className="mt-0.5 text-xs text-muted-foreground">{capability.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => remove(i)}
              aria-label={`Remove ${capability.label}`}
              className="shrink-0 rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {capability.tool ? (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-secondary/70 px-2 py-1 text-[11px]">
              <Wrench className="h-3 w-3 text-muted-foreground" />
              <span className="font-mono text-foreground">{capability.tool}</span>
            </p>
          ) : draft.reconstructed ? (
            // Two different facts wear the same empty field. On a rebuilt
            // draft nobody ever wrote down which tool served this, so saying
            // "no connected tool does this" would be a claim about the agent
            // that the record does not support.
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-secondary px-2 py-1 text-[11px] text-muted-foreground">
              <Wrench className="h-3 w-3" />
              Tool not recorded for this capability
            </p>
          ) : (
            // The honest replacement for a confidence score: nothing in the
            // catalogue does this, so it will be answered from the model's
            // general knowledge rather than from a system of record.
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-warning/10 px-2 py-1 text-[11px] text-warning">
              <AlertTriangle className="h-3 w-3" />
              No connected tool does this
            </p>
          )}
        </div>
      ))}

      {draft.capabilities.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Nothing here. Change the brief and design again to propose capabilities.
        </p>
      )}
    </div>
  );
};

export const RequiredInfoEditor = ({ draft, onChange }: CapabilitiesEditorProps) => (
  <EditableList
    items={draft.requiredInfo}
    onChange={(requiredInfo) => onChange({ ...draft, requiredInfo })}
    placeholder="e.g. Mobile Number"
    emptyHint="Nothing required — the agent will act on whatever it is told."
  />
);

export const GuardrailsEditor = ({ draft, onChange }: CapabilitiesEditorProps) => (
  <EditableList
    items={draft.guardrails}
    onChange={(guardrails) => onChange({ ...draft, guardrails })}
    placeholder="e.g. Never change a plan without approval."
    variant="rows"
    icon={<Shield className="h-3.5 w-3.5" />}
    emptyHint="No rules set. Consider adding at least one about customer data."
  />
);

export const VoiceEditor = ({ draft, onChange }: CapabilitiesEditorProps) => (
  <div className="space-y-2">
    {RESPONSE_STYLES.map((style) => {
      const active = draft.responseStyle === style.value;
      return (
        <button
          key={style.value}
          type="button"
          onClick={() => onChange({ ...draft, responseStyle: style.value })}
          className={cn(
            'w-full rounded-xl border p-3 text-left transition-colors',
            active ? 'border-primary bg-primary/5' : 'border-border bg-card hover:bg-secondary/60'
          )}
        >
          <span
            className={cn('block text-sm font-medium', active ? 'text-primary' : 'text-foreground')}
          >
            {style.value}
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">{style.hint}</span>
        </button>
      );
    })}
  </div>
);

interface ToolsEditorProps {
  draft: AgentDraft;
  tools: Tool[];
  selected: Set<string>;
  onToggle: (name: string) => void;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export const ToolsEditor = ({
  draft,
  tools,
  selected,
  onToggle,
  loading,
  error,
  onRetry,
}: ToolsEditorProps) => (
  <ToolPicker
    tools={tools}
    selected={selected}
    onToggle={onToggle}
    loading={loading}
    error={error}
    onRetry={onRetry}
    matched={
      new Set(draft.capabilities.map((c) => c.tool).filter((t): t is string => Boolean(t)))
    }
  />
);
