import { useState, type KeyboardEvent } from 'react';
import { CornerDownLeft, Loader2, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';

interface RefineBoxProps {
  onRefine: (instruction: string) => Promise<void> | void;
  busy: boolean;
  placeholder: string;
  /** Two or three example instructions, shown until the field is used. */
  examples?: string[];
  className?: string;
}

/**
 * Say what to change, in words.
 *
 * Sits under whatever it edits — in a drawer it changes that section, in the
 * left rail it changes the whole agent. The scope is implied by where the box
 * is, which is why there is no dropdown asking what to apply it to.
 *
 * Examples are there because the hardest part is believing you can just type
 * "add a rule about refunds" and have it work.
 */
const RefineBox = ({ onRefine, busy, placeholder, examples = [], className }: RefineBoxProps) => {
  const [value, setValue] = useState('');

  const submit = async (text?: string) => {
    const instruction = (text ?? value).trim();
    if (!instruction || busy) return;
    setValue('');
    await onRefine(instruction);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void submit();
    }
  };

  return (
    <div className={cn('space-y-2', className)}>
      <div
        className={cn(
          'flex items-center gap-2 rounded-xl border bg-card px-3 py-2 transition-colors',
          busy ? 'border-primary/40' : 'border-border focus-within:border-primary/40'
        )}
      >
        <Sparkles className={cn('h-3.5 w-3.5 shrink-0', busy ? 'text-primary' : 'text-muted-foreground')} />
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKeyDown}
          disabled={busy}
          placeholder={busy ? 'Applying your change…' : placeholder}
          className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground disabled:opacity-60"
        />
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
        ) : (
          value.trim() && (
            <button
              type="button"
              onClick={() => void submit()}
              aria-label="Apply change"
              className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <CornerDownLeft className="h-3.5 w-3.5" />
            </button>
          )
        )}
      </div>

      {!value && !busy && examples.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {examples.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => void submit(example)}
              className="rounded-full border border-dashed border-border px-2.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
            >
              {example}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default RefineBox;
