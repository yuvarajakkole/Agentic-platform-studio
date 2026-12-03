import { Check, Info } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { DEPLOYMENT_CHANNELS, findChannel } from '@/config/deploymentChannels';
import type { AgentDraft } from '@/lib/agentDraftApi';

interface DeployPanelProps {
  draft: AgentDraft;
  domain: string;
  toolCount: number;
  channel: string;
  onChannelChange: (channel: string) => void;
}

const Stat = ({ value, label }: { value: number | string; label: string }) => (
  <div>
    <p className="text-lg font-bold tabular-nums text-foreground">{value}</p>
    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
  </div>
);

/**
 * The last step: where the agent goes, and what standing it up there involves.
 *
 * Every channel is selectable, including the three that are not served yet,
 * because the point of this screen is to show the customer where this ends up —
 * and a card you cannot click communicates nothing about what it would take.
 * What keeps that honest is the badge and the note on the setup panel: the
 * fields are the real ones, they are not saved anywhere yet, and the screen
 * says so rather than letting someone paste a live WhatsApp token into a box
 * that discards it.
 */
const DeployPanel = ({ draft, domain, toolCount, channel, onChannelChange }: DeployPanelProps) => {
  const active = findChannel(channel) ?? DEPLOYMENT_CHANNELS[0];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {DEPLOYMENT_CHANNELS.map((option) => {
          const Icon = option.icon;
          const selected = channel === option.label;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onChannelChange(option.label)}
              className={cn(
                'flex flex-col gap-1.5 rounded-lg border bg-card p-4 text-left transition-all hover:border-primary/40',
                selected ? 'border-primary ring-2 ring-primary/15' : 'border-border'
              )}
            >
              <span className="flex items-start justify-between">
                <Icon className="h-4 w-4 text-muted-foreground" />
                {selected && (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </span>

              <span className="text-sm font-semibold text-foreground">{option.label}</span>
              <span className="text-xs leading-relaxed text-muted-foreground">{option.blurb}</span>
              {/* The third line: what you actually get by deploying here. */}
              <span className="text-[11px] leading-relaxed text-muted-foreground/80">
                {option.detail}
              </span>

              <span
                className={cn(
                  'mt-1 w-fit rounded-full px-2 py-0.5 text-[10px] font-semibold',
                  option.available ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground'
                )}
              >
                {option.available ? 'Available' : 'Coming soon'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Setup for whichever channel is selected. */}
      <section className="rounded-lg border border-border bg-card p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground">{active.label} Configuration</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              What connecting this channel involves.
            </p>
          </div>
          <active.icon className="h-4 w-4 shrink-0 text-muted-foreground" />
        </div>

        <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
          {active.fields.map((field) => (
            <div key={field.label} className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">{field.label}</label>
              <Input
                placeholder={field.placeholder}
                type={field.type || 'text'}
                className="h-8 text-xs"
              />
            </div>
          ))}
        </div>

        {/* Said once, plainly. These inputs are a preview of the setup, not a
            form — anything typed here is discarded on deploy, and finding that
            out afterwards is the kind of thing that gets noticed in a demo. */}
        <p className="mt-3.5 flex items-start gap-2 border-t border-border pt-3 text-[11px] leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {active.available
            ? 'Preview of the setup — these values are not saved yet. The agent deploys with platform defaults.'
            : `${active.label} is not live yet. These are the details it will need; the agent deploys to the web widget for now.`}
        </p>
      </section>

      <section className="rounded-lg border border-border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">{draft.name}</h3>
          <p className="text-xs text-muted-foreground">
            {domain} · speaks {draft.responseStyle.toLowerCase()}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-4 border-t border-border pt-3 sm:grid-cols-5">
          <Stat value={draft.capabilities.length} label="Capabilities" />
          <Stat value={draft.requiredInfo.length} label="Inputs" />
          <Stat value={toolCount} label="Tools" />
          <Stat value={draft.guardrails.length} label="Rules" />
          {/* The pipeline is fixed for every agent, so it is a fact reported
              here rather than a decision taken anywhere. */}
          <Stat value={7} label="Stages" />
        </div>
      </section>
    </div>
  );
};

export default DeployPanel;
