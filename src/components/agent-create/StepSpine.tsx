import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export type CreateStep = 'domain' | 'describe' | 'review' | 'deploy';

const STEPS: Array<{ id: CreateStep; label: string }> = [
  { id: 'domain', label: 'Domain' },
  { id: 'describe', label: 'Describe' },
  { id: 'review', label: 'Review' },
  { id: 'deploy', label: 'Deploy' },
];

interface StepSpineProps {
  current: CreateStep;
  /** Steps already completed, so a user can jump back to one. */
  reached: CreateStep[];
  onGo: (step: CreateStep) => void;
}

/**
 * Where you are, and what is left.
 *
 * The screen before this showed everything at once with no sense of stage, and
 * the client's read was that he could not tell what any of it was for. A spine
 * costs one row and answers that before he reads anything else.
 */
const StepSpine = ({ current, reached, onGo }: StepSpineProps) => {
  const index = STEPS.findIndex((s) => s.id === current);

  return (
    <nav aria-label="Progress" className="flex flex-wrap items-center gap-2">
      {STEPS.map((step, i) => {
        const isCurrent = step.id === current;
        const isDone = i < index && reached.includes(step.id);
        const canGo = isDone || reached.includes(step.id);

        return (
          <div key={step.id} className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canGo || isCurrent}
              onClick={() => onGo(step.id)}
              className={cn(
                'flex items-center gap-2 rounded-md px-1.5 py-1 text-xs transition-colors',
                isCurrent ? 'font-semibold text-primary' : 'text-muted-foreground',
                canGo && !isCurrent && 'hover:text-foreground'
              )}
            >
              <span
                className={cn(
                  'flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold',
                  isCurrent && 'bg-primary text-primary-foreground',
                  isDone && 'bg-success text-success-foreground',
                  !isCurrent && !isDone && 'bg-muted text-muted-foreground'
                )}
              >
                {isDone ? <Check className="h-3 w-3" /> : i + 1}
              </span>
              {step.label}
            </button>
            {i < STEPS.length - 1 && (
              <span aria-hidden className="h-px w-6 bg-border sm:w-10" />
            )}
          </div>
        );
      })}
    </nav>
  );
};

export default StepSpine;
