import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cn } from '@/lib/utils';

interface MarkdownProps {
  children: string;
  className?: string;
}

/**
 * Shared markdown renderer for replies and for streamed log output.
 *
 * Both panes use it so a tool result rendered in the log looks the same as the
 * answer built from it. Tables get explicit styling because agents return them
 * constantly (offer lists, bill breakdowns) and `prose` alone leaves them
 * borderless and hard to scan.
 */
const Markdown = ({ children, className }: MarkdownProps) => (
  <div
    className={cn(
      'prose prose-sm max-w-none text-foreground',
      'prose-p:my-1 prose-headings:my-2 prose-pre:my-2 prose-ul:my-1 prose-ol:my-1',
      'prose-code:text-foreground prose-strong:text-foreground prose-headings:text-foreground',
      className
    )}
  >
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        a: ({ node, ...props }) => (
          <a
            {...props}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline underline-offset-2"
          />
        ),
        table: ({ node, ...props }) => (
          // Wide tables scroll inside the bubble rather than widening the pane.
          <div className="my-2 overflow-x-auto rounded-lg border border-border">
            <table {...props} className="w-full text-xs" />
          </div>
        ),
        thead: ({ node, ...props }) => <thead {...props} className="bg-secondary/60" />,
        th: ({ node, ...props }) => (
          <th {...props} className="border-b border-border px-2 py-1.5 text-left font-medium" />
        ),
        td: ({ node, ...props }) => (
          <td {...props} className="border-b border-border/60 px-2 py-1.5 align-top" />
        ),
        // prose styles <pre> near-black regardless of theme — the only element
        // on this screen that ignored the design tokens.
        pre: ({ node, ...props }) => (
          <pre
            {...props}
            className="my-2 max-h-72 overflow-auto rounded-lg border border-border bg-muted p-2.5 text-[11px] leading-relaxed text-foreground"
          />
        ),
        code: ({ node, className: c, ...props }) => (
          <code {...props} className={cn(c, 'rounded bg-muted px-1 py-0.5 text-[0.85em] text-foreground')} />
        ),
      }}
    >
      {children}
    </ReactMarkdown>
  </div>
);

export default Markdown;
