import { useMemo, useState } from 'react';
import { MoreVertical, Plus, Search, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';
import type { Conversation } from '@/lib/chatApi';

interface ConversationRailProps {
  conversations: Conversation[];
  activeId: string;
  loading: boolean;
  onSelect: (conversationId: string) => void;
  onNewChat: () => void;
  onDelete: (conversationId: string) => void;
}

const DAY = 24 * 60 * 60 * 1000;
const BUCKETS = ['Today', 'Last 7 Days', 'Last 30 Days', 'Earlier'] as const;
type Bucket = (typeof BUCKETS)[number];

const bucketFor = (updatedAt: string): Bucket => {
  const ts = Date.parse(updatedAt);
  // An unparseable date should not vanish from the list; file it as oldest.
  if (Number.isNaN(ts)) return 'Earlier';
  const age = Date.now() - ts;
  if (age < DAY) return 'Today';
  if (age < 7 * DAY) return 'Last 7 Days';
  if (age < 30 * DAY) return 'Last 30 Days';
  return 'Earlier';
};

/** The first pane: this agent's past conversations. */
const ConversationRail = ({
  conversations,
  activeId,
  loading,
  onSelect,
  onNewChat,
  onDelete,
}: ConversationRailProps) => {
  const [query, setQuery] = useState('');
  const [pendingDelete, setPendingDelete] = useState<Conversation | null>(null);

  const grouped = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matches = needle
      ? conversations.filter((c) => (c.title || '').toLowerCase().includes(needle))
      : conversations;

    const groups = new Map<Bucket, Conversation[]>();
    for (const conversation of matches) {
      const bucket = bucketFor(conversation.updatedAt);
      const list = groups.get(bucket);
      if (list) list.push(conversation);
      else groups.set(bucket, [conversation]);
    }
    return BUCKETS.filter((b) => groups.has(b)).map((b) => ({ bucket: b, items: groups.get(b)! }));
  }, [conversations, query]);

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-border/50 bg-card shadow-sm">
      <div className="shrink-0 space-y-2 border-b border-border p-3">
        <Button onClick={onNewChat} className="w-full gap-2" size="sm">
          <Plus className="h-4 w-4" />
          New Chat
        </Button>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations"
            className="h-8 pl-8 text-xs"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {loading && conversations.length === 0 && (
          <p className="px-2 py-4 text-center text-xs text-muted-foreground">Loading…</p>
        )}

        {!loading && grouped.length === 0 && (
          <p className="px-2 py-4 text-center text-xs text-muted-foreground">
            {query ? 'No conversations match.' : 'No conversations yet.'}
          </p>
        )}

        {grouped.map(({ bucket, items }) => (
          <div key={bucket} className="mb-3">
            <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {bucket}
            </p>
            <div className="space-y-0.5">
              {items.map((conversation) => {
                const isActive = conversation.conversationId === activeId;
                return (
                  <div
                    key={conversation.conversationId}
                    className={cn(
                      'group flex items-center gap-1 rounded-lg pr-1 transition-colors',
                      isActive ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onSelect(conversation.conversationId)}
                      className="min-w-0 flex-1 px-3 py-2 text-left"
                    >
                      <span className="block truncate text-xs">
                        {conversation.title || 'New Chat'}
                      </span>
                    </button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Conversation options"
                          className={cn(
                            'h-6 w-6 shrink-0 opacity-0 group-hover:opacity-100',
                            isActive && 'text-primary-foreground hover:bg-primary-foreground/20'
                          )}
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {/* The default highlight is the blue accent, which
                            reads as a selection rather than a warning behind a
                            red label. Tint it destructive instead. Radix marks
                            the hovered item with both focus and
                            data-highlighted; cover both, since :focus does not
                            match when the document itself is not focused. */}
                        <DropdownMenuItem
                          className="text-destructive focus:bg-destructive/10 focus:text-destructive data-[highlighted]:bg-destructive/10 data-[highlighted]:text-destructive"
                          onClick={() => setPendingDelete(conversation)}
                        >
                          <Trash2 className="mr-2 h-3.5 w-3.5" />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <AlertDialog open={pendingDelete !== null} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this conversation?</AlertDialogTitle>
            <AlertDialogDescription>
              “{pendingDelete?.title || 'New Chat'}” and its messages and execution logs will be
              permanently removed. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (pendingDelete) onDelete(pendingDelete.conversationId);
                setPendingDelete(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default ConversationRail;
