import { AlertCircle, ArrowRight, ListChecks, Wrench } from 'lucide-react';
import type { LogEntry } from '@/lib/chatStream';
import Markdown from './Markdown';

interface PlanData {
  reasoning?: string;
  title?: string;
  steps?: Array<Record<string, unknown>>;
  missing_parameters?: unknown[];
}

interface ToolData {
  tool?: string;
  arguments?: Record<string, string>;
  result?: string;
  duration_ms?: number;
  url?: string;
}

const describeStep = (step: Record<string, unknown>, index: number): string => {
  const tool = step.tool as string | undefined;
  const task = step.task as string | undefined;
  const n = (step.step_number as number | undefined) ?? index + 1;
  return `${n}. ${tool || task || 'step'}`;
};

/**
 * One line of the execution log, rendered according to what kind of thing it is.
 *
 * The visual weight is deliberately uneven. `status` is the most common type
 * and the least interesting, so it is the quietest; a plan or a tool call is
 * what someone is actually reading the pane for, so those get structure.
 */
const LogEntryView = ({ entry }: { entry: LogEntry }) => {
  switch (entry.type) {
    case 'status':
      return <div className="text-xs italic text-muted-foreground">{entry.message}</div>;

    case 'thought':
      return (
        <div className="rounded-md border border-border/60 bg-muted/50 p-2 font-mono text-xs text-muted-foreground">
          {entry.message}
        </div>
      );

    case 'plan': {
      const data = (entry.data || {}) as PlanData;
      const steps = data.steps || [];
      return (
        <div className="rounded-md border border-primary/20 bg-primary/5 p-2.5">
          <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-primary">
            <ListChecks className="h-3.5 w-3.5" />
            {entry.message || 'Plan'}
          </div>
          {data.reasoning && (
            <p className="mb-1.5 text-xs leading-relaxed text-muted-foreground">{data.reasoning}</p>
          )}
          {steps.length > 0 && (
            <ol className="space-y-0.5 text-xs text-foreground">
              {steps.map((step, i) => (
                <li key={i} className="font-mono">
                  {describeStep(step, i)}
                </li>
              ))}
            </ol>
          )}
          {Array.isArray(data.missing_parameters) && data.missing_parameters.length > 0 && (
            <p className="mt-1.5 text-xs text-warning">
              Needs: {data.missing_parameters.join(', ')}
            </p>
          )}
        </div>
      );
    }

    case 'tool_call': {
      const data = (entry.data || {}) as ToolData;
      const args = data.arguments || {};
      return (
        <div className="rounded-md border border-border bg-secondary/40 p-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Wrench className="h-3.5 w-3.5 shrink-0" />
            <span className="font-mono">{data.tool || entry.message}</span>
          </div>
          {Object.keys(args).length > 0 && (
            <div className="mt-1 space-y-0.5">
              {Object.entries(args).map(([key, value]) => (
                <div key={key} className="flex gap-1.5 font-mono text-[11px]">
                  <span className="shrink-0 text-muted-foreground">{key}</span>
                  <ArrowRight className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground/60" />
                  <span className="break-all text-foreground">{value}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    case 'tool_result': {
      const data = (entry.data || {}) as ToolData;
      return (
        <div className="rounded-md border border-border/60 bg-muted/40 p-2">
          <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span className="font-mono">{data.tool || 'result'}</span>
            {typeof data.duration_ms === 'number' && (
              <span className="shrink-0">{Math.round(data.duration_ms)} ms</span>
            )}
          </div>
          <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-foreground">
            {data.result || entry.message}
          </pre>
        </div>
      );
    }

    case 'error':
      return (
        <div className="rounded-md border border-destructive/20 bg-destructive/10 p-2">
          <div className="flex items-start gap-1.5 text-xs text-destructive">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="break-words">{entry.message}</span>
          </div>
        </div>
      );

    case 'token':
      // What the model is writing, as it writes it. Every layer except the
      // refiner emits JSON for a parser rather than prose for a person, so this
      // is rendered as a dim transcript rather than through markdown — which
      // would turn a fenced blob into a code block big enough to bury the plan
      // that sits right under it.
      return (
        <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-muted-foreground/80">
          {entry.content || entry.message}
        </pre>
      );

    default:
      return <Markdown className="text-sm leading-relaxed">{entry.content || entry.message}</Markdown>;
  }
};

export default LogEntryView;
