import { ArrowRight, Check, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * The industries the Studio can build for.
 *
 * `preloaded` marks the one whose tools are actually connected today. It is a
 * statement of fact, not a gate — every domain here is selectable, and picking
 * one with no tools yields an agent that can hold a conversation and tells you
 * plainly which capabilities have nothing behind them.
 */
const DOMAINS = [
  {
    id: 'Telecom',
    icon: '📡',
    blurb: 'Billing, plans, network faults and subscriber care',
    preloaded: true,
  },
  { id: 'Banking', icon: '🏦', blurb: 'Accounts, cards, transactions and disputes' },
  { id: 'Insurance', icon: '🛡️', blurb: 'Claims, policies, renewals and quotes' },
  { id: 'Retail', icon: '🛒', blurb: 'Orders, returns, stock and loyalty' },
  { id: 'Healthcare', icon: '⚕️', blurb: 'Appointments, records and billing' },
  { id: 'Other', icon: '✦', blurb: 'Describe your own domain and we adapt to it' },
] as const;

interface DomainPickerProps {
  value: string;
  onChange: (domain: string) => void;
  /** How many tools the connected catalogue exposes. */
  toolCount: number;
  toolsLoading: boolean;
}

/**
 * Step one: which industry.
 *
 * This grid exists to say something a dropdown cannot — that the platform is
 * not built for one vertical. That was the point of the original screen, and
 * collapsing it into a select quietly threw the message away.
 *
 * Nothing is disabled. The previous version of this screen opened with five
 * cards, four of them greyed out and labelled "coming soon", so a new user's
 * first interaction with the product was being refused four times.
 */
const DomainPicker = ({ value, onChange, toolCount, toolsLoading }: DomainPickerProps) => (
  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
    {DOMAINS.map((domain) => {
      const selected = domain.id === value;
      return (
        <button
          key={domain.id}
          type="button"
          onClick={() => onChange(domain.id)}
          aria-pressed={selected}
          className={cn(
            'flex flex-col gap-1.5 rounded-lg border bg-card p-4 text-left transition-all',
            'hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
            selected ? 'border-primary ring-2 ring-primary/15' : 'border-border'
          )}
        >
          <span className="flex items-start justify-between">
            <span className="text-lg leading-none" aria-hidden>
              {domain.icon}
            </span>
            {selected && (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <Check className="h-3 w-3" />
              </span>
            )}
          </span>

          <span className="text-sm font-semibold text-foreground">{domain.id}</span>
          <span className="text-xs leading-relaxed text-muted-foreground">{domain.blurb}</span>

          <span className="mt-auto flex items-center gap-1.5 border-t border-border pt-2 text-[11px] font-medium">
            {domain.preloaded ? (
              toolsLoading ? (
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Checking connections…
                </span>
              ) : toolCount > 0 ? (
                <span className="flex items-center gap-1.5 text-success">
                  <span className="h-1.5 w-1.5 rounded-full bg-success" />
                  {toolCount} tools connected
                </span>
              ) : (
                <span className="text-muted-foreground">No tools connected yet</span>
              )
            ) : (
              <span className="flex items-center gap-1 text-primary">
                Bring your own tools
                <ArrowRight className="h-3 w-3" />
              </span>
            )}
          </span>
        </button>
      );
    })}
  </div>
);

export default DomainPicker;
