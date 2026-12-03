import { useRef, useState, type KeyboardEvent } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

/**
 * Starters, because a blank box is the hardest part of this screen.
 *
 * Keyed by domain so the examples match the industry just chosen. Telecom's are
 * scenarios the connected tools can genuinely serve; the rest are written to be
 * recognisable to someone in that industry.
 */
const STARTERS: Record<string, Array<{ label: string; text: string }>> = {
  Telecom: [
    {
      label: 'Billing & complaints',
      text: 'Help telecom customers check their bill and balance, understand charges, and raise a complaint when something looks wrong.',
    },
    {
      label: 'Plan and pack sales',
      text: 'Help subscribers compare plans and recharge packs, and recommend the right one based on how much data and calling they actually use.',
    },
    {
      label: 'Network fault triage',
      text: 'Diagnose network and service problems for subscribers, then raise a service request with the right priority when it cannot be fixed on the call.',
    },
  ],
  Banking: [
    {
      label: 'Card disputes',
      text: 'Help customers review recent transactions, block a lost card, and raise a dispute on a charge they do not recognise.',
    },
    {
      label: 'Account servicing',
      text: 'Answer questions about balances, statements and standing instructions, and help customers update their contact details.',
    },
  ],
  Insurance: [
    {
      label: 'Claims status',
      text: 'Let policyholders check the status of a claim, understand what documents are still needed, and upload what is missing.',
    },
    {
      label: 'Renewals',
      text: 'Remind customers when a policy is due, explain what changed in the premium, and help them renew.',
    },
  ],
  Retail: [
    {
      label: 'Orders & returns',
      text: 'Help shoppers track an order, start a return, and understand refund timelines.',
    },
  ],
  Healthcare: [
    {
      label: 'Appointments',
      text: 'Help patients book, move or cancel an appointment, and tell them what to bring.',
    },
  ],
};

const FALLBACK_STARTERS = [
  {
    label: 'Customer support',
    text: 'Answer customer questions, look up their account, and raise a ticket when something needs a person.',
  },
];

interface DescribePanelProps {
  description: string;
  onDescriptionChange: (value: string) => void;
  /** Chosen in step one; shown here as context, not re-asked. */
  domain: string;
  onSubmit: () => void;
  loading: boolean;
  hasDraft: boolean;
}

const DescribePanel = ({
  description,
  onDescriptionChange,
  domain,
  onSubmit,
  loading,
  hasDraft,
}: DescribePanelProps) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [touched, setTouched] = useState(false);

  const tooShort = touched && description.trim().length > 0 && description.trim().length < 10;
  const canSubmit = description.trim().length >= 10 && !loading;
  const starters = STARTERS[domain] ?? FALLBACK_STARTERS;

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter inserts a newline here — this is a paragraph, not a chat message —
    // so submitting needs the modifier.
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && canSubmit) {
      e.preventDefault();
      onSubmit();
    }
  };

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-lg border border-border bg-card">
        <Textarea
          ref={ref}
          value={description}
          onChange={(e) => onDescriptionChange(e.target.value)}
          onBlur={() => setTouched(true)}
          onKeyDown={onKeyDown}
          rows={5}
          placeholder="Help customers check their bill and raise a complaint if something looks wrong…"
          className={cn(
            'resize-none border-0 p-4 text-sm leading-relaxed focus-visible:ring-0',
            tooShort && 'text-destructive'
          )}
        />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
          <p className="text-xs text-muted-foreground">
            {tooShort
              ? 'A sentence or two, please — that is too short to work from.'
              : `${domain} · ${hasDraft ? 'designing again replaces the current design' : 'nothing is created until you review it'}`}
          </p>
          <Button onClick={onSubmit} disabled={!canSubmit} className="gap-2">
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {loading ? 'Designing…' : hasDraft ? 'Design again' : 'Design it'}
          </Button>
        </div>
      </section>

      <div>
        <p className="mb-2 text-xs text-muted-foreground">Or start from a common one:</p>
        <div className="flex flex-wrap gap-2">
          {starters.map((starter) => (
            <button
              key={starter.label}
              type="button"
              onClick={() => {
                onDescriptionChange(starter.text);
                ref.current?.focus();
              }}
              className="rounded-full border border-border bg-card px-3 py-1.5 text-xs text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5"
            >
              {starter.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default DescribePanel;
