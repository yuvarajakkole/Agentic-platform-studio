import { useState, type KeyboardEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface EditableListProps {
  items: string[];
  onChange: (items: string[]) => void;
  placeholder: string;
  /** Chips read as short labels; rows read as sentences. */
  variant?: 'chips' | 'rows';
  icon?: React.ReactNode;
  emptyHint?: string;
}

/**
 * Add/remove list used for the things the analyst is expected to correct —
 * required information and business rules.
 *
 * Everything the drafter proposes must be editable in place. A review step you
 * cannot act on is just a confirmation dialog.
 */
const EditableList = ({
  items,
  onChange,
  placeholder,
  variant = 'chips',
  icon,
  emptyHint,
}: EditableListProps) => {
  const [draft, setDraft] = useState('');

  const add = () => {
    const value = draft.trim();
    if (!value || items.includes(value)) {
      setDraft('');
      return;
    }
    onChange([...items, value]);
    setDraft('');
  };

  const remove = (index: number) => onChange(items.filter((_, i) => i !== index));

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      add();
    }
  };

  return (
    <div className="space-y-2">
      {items.length === 0 && emptyHint && (
        <p className="text-xs text-muted-foreground">{emptyHint}</p>
      )}

      {variant === 'chips' ? (
        <div className="flex flex-wrap gap-1.5">
          {items.map((item, i) => (
            <span
              key={`${item}-${i}`}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary/60 py-1 pl-3 pr-1.5 text-xs text-foreground"
            >
              {item}
              <button
                type="button"
                onClick={() => remove(i)}
                aria-label={`Remove ${item}`}
                className="rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <div className="space-y-1.5">
          {items.map((item, i) => (
            <div
              key={`${item}-${i}`}
              className="group flex items-start gap-2 rounded-lg border border-border bg-card px-3 py-2"
            >
              {icon && <span className="mt-0.5 shrink-0 text-muted-foreground">{icon}</span>}
              <span className="min-w-0 flex-1 text-sm text-foreground">{item}</span>
              <button
                type="button"
                onClick={() => remove(i)}
                aria-label={`Remove rule`}
                className="shrink-0 rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className={cn('flex items-center gap-2', variant === 'chips' && 'max-w-xs')}>
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={add}
          placeholder={placeholder}
          className="h-8 text-xs"
        />
        <button
          type="button"
          onClick={add}
          disabled={!draft.trim()}
          aria-label="Add"
          className="shrink-0 rounded-lg border border-border p-1.5 text-muted-foreground transition-colors hover:bg-secondary disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};

export default EditableList;
