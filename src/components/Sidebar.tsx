import { Link, NavLink, useLocation } from 'react-router-dom';
import { 
  LayoutDashboard, 
  MessageSquarePlus,
  TrendingUp, 
  Settings, 
  MessageSquare, 
  LogOut,
  Menu,
  Users,
  Wrench,
  Clock3,
  UserRound,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useState } from 'react';
import logoMark from '@/assets/logo-mark.png';
import { useQuery } from '@tanstack/react-query';
import { listAgentsFull } from '@/lib/persistenceApi';
import { listConversations, type Conversation } from '@/lib/chatApi';
import { useAuthStore } from '@/stores/authStore';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface SidebarProps {
  onLogoutClick: () => void;
}

const navItems = [
  { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/agents', label: 'AI Workforce', icon: Users },
  { path: '/tools', label: 'Tools', icon: Wrench },
  { path: '/analytics', label: 'Analytics', icon: TrendingUp },
  { path: '/playground', label: 'Agent Playground', icon: MessageSquare },
];

interface HistoryEntry extends Conversation {
  agentName: string;
}

const loadRecentHistory = async (): Promise<HistoryEntry[]> => {
  const { agents } = await listAgentsFull();
  const summaries = agents
    .map((agent) => ({
      id: typeof agent.id === 'string' ? agent.id : '',
      name: typeof agent.name === 'string' ? agent.name : 'AI Workforce',
    }))
    .filter((agent) => agent.id);

  const groups = await Promise.all(
    summaries.map(async (agent) => {
      try {
        const conversations = await listConversations(agent.id);
        return conversations.map((conversation) => ({ ...conversation, agentName: agent.name }));
      } catch {
        return [];
      }
    })
  );

  return groups
    .flat()
    .sort(
      (a, b) =>
        new Date(b.updatedAt || b.createdAt).getTime() -
        new Date(a.updatedAt || a.createdAt).getTime()
    )
    .slice(0, 12);
};

const RecentHistory = ({ collapsed }: { collapsed: boolean }) => {
  const { data = [], isLoading, isError } = useQuery({
    queryKey: ['sidebar-recent-history'],
    queryFn: loadRecentHistory,
    staleTime: 30_000,
    retry: false,
  });

  return (
    <section className="min-h-0 flex-1 overflow-y-auto border-t border-sidebar-border px-3 py-4">
      {!collapsed && (
        <h2 className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          Recent history
        </h2>
      )}
      {isLoading ? (
        <p className={cn('px-2 py-2 text-xs text-muted-foreground', collapsed && 'sr-only')}>
          Loading conversations…
        </p>
      ) : isError ? (
        <p className={cn('px-2 py-2 text-xs text-muted-foreground', collapsed && 'sr-only')}>
          History is unavailable until the Studio API connects.
        </p>
      ) : data.length ? (
        <div className="space-y-1">
          {data.map((conversation, index) => (
            <Link
              key={`${conversation.conversationId}-${index}`}
              to={`/agents/${conversation.agentId}/chat?conversationId=${encodeURIComponent(conversation.conversationId)}`}
              title={`${conversation.title || 'Conversation'} · ${conversation.agentName}`}
              className={cn(
                'flex items-center gap-2 rounded-md px-2.5 py-2 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground',
                collapsed && 'justify-center px-2'
              )}
            >
              <Clock3 className="h-4 w-4 shrink-0" />
              {!collapsed && (
                <span className="min-w-0">
                  <span className="block truncate font-medium text-foreground">
                    {conversation.title || 'New conversation'}
                  </span>
                  <span className="block truncate text-[10px]">{conversation.agentName}</span>
                </span>
              )}
            </Link>
          ))}
        </div>
      ) : (
        <p className={cn('px-2 py-2 text-xs text-muted-foreground', collapsed && 'sr-only')}>
          Your conversations will appear here.
        </p>
      )}
    </section>
  );
};

const Sidebar = ({ onLogoutClick }: SidebarProps) => {
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const [collapsed, setCollapsed] = useState(false);

  return (
    // Pinned to the viewport, not to the page. The shell is a flex row, so a
    // sidebar sized `min-h-screen` gets stretched to the height of whatever is
    // beside it -- on a long page (Tools with 51 connections, or the review
    // workbench with its tool list open) that pushed Logout, which sits at the
    // bottom of the column, below the fold. `h-screen sticky top-0` keeps its
    // height fixed and its own nav scrolls if it ever needs to.
    <aside className={cn(
      "bg-sidebar sticky top-0 h-screen shrink-0 flex flex-col transition-all duration-300",
      collapsed ? "w-20" : "w-64"
    )}>
      {/* Header */}
      {/* Collapsed, the rail is 80px wide and 32px of that is padding -- not
          enough for a 40px logo and the toggle side by side, so they used to
          overlap. Stack them instead. */}
      <div className={cn(
        "p-4 border-b border-sidebar-border",
        collapsed
          ? "flex flex-col items-center gap-3"
          : "flex items-center justify-between"
      )}>
        <div className={cn("flex items-center gap-2", collapsed && "justify-center w-full")}>
          {collapsed ? (
            <div className="w-10 h-10 rounded-lg bg-secondary border border-border p-1.5 flex items-center justify-center flex-shrink-0">
              <img
                src={logoMark}
                alt="Agentic Studio"
                className="max-w-full max-h-full object-contain"
              />
            </div>
          ) : (
            <div className="flex items-center gap-3 animate-fade-in">
              <div className="w-10 h-10 rounded-lg bg-secondary border border-border p-1.5 flex items-center justify-center flex-shrink-0">
                <img
                  src={logoMark}
                  alt="Agentic Studio"
                  className="max-w-full max-h-full object-contain"
                />
              </div>
              <div className="flex items-center">
                <h1 className="text-sm font-bold text-sidebar-foreground leading-none">Agentic Studio</h1>
              </div>
            </div>
          )}
        </div>
        <button 
          onClick={() => setCollapsed(!collapsed)}
          className="text-sidebar-foreground/70 hover:text-sidebar-foreground p-1.5 rounded-lg hover:bg-sidebar-accent/10 transition-colors"
        >
          <Menu className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation */}
      <div className="shrink-0 p-3">
        {!collapsed && (
          <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Workspace
          </p>
        )}
        <NavLink
          to="/workspace"
          title="Start a new workspace"
          className={cn(
            'sidebar-item mb-2 border border-primary/20 bg-primary/5 text-primary hover:bg-primary/10 hover:text-primary',
            location.pathname === '/workspace' && 'sidebar-item-active',
            collapsed && 'justify-center px-3'
          )}
        >
          <MessageSquarePlus className="h-5 w-5 shrink-0" />
          {!collapsed && <span>New workspace</span>}
        </NavLink>
        <nav className="space-y-1" aria-label="Main navigation">
          {!collapsed && (
            <p className="mb-2 px-3 pt-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Navigation
            </p>
          )}
          {navItems.map((item) => {
            const isActive =
              location.pathname === item.path ||
              (item.path === '/agents' && location.pathname.startsWith('/agents'));

            return (
              <NavLink
                key={item.path}
                to={item.path}
                title={item.label}
                className={cn(
                  'sidebar-item',
                  isActive && 'sidebar-item-active',
                  collapsed && 'justify-center px-3'
                )}
              >
                <item.icon className="h-5 w-5 shrink-0" />
                {!collapsed && <span className="animate-fade-in">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>
      </div>

      <RecentHistory collapsed={collapsed} />

      <div className="shrink-0 border-t border-sidebar-border p-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              title="Account options"
              className={cn(
                'flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-sidebar-accent',
                collapsed && 'justify-center px-2'
              )}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <UserRound className="h-4 w-4" />
              </span>
              {!collapsed && (
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-foreground">
                    {user?.name || 'Your account'}
                  </span>
                  <span className="block truncate text-[10px] text-muted-foreground">
                    {user?.email || 'Account & credentials'}
                  </span>
                </span>
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" sideOffset={8} className="w-56">
            <DropdownMenuItem asChild>
              <Link to="/settings" className="flex cursor-pointer items-center">
                <Settings className="mr-2 h-4 w-4" />
                Settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={onLogoutClick}
              className="text-destructive focus:bg-destructive/10 focus:text-destructive data-[highlighted]:bg-destructive/10 data-[highlighted]:text-destructive"
            >
              <LogOut className="mr-2 h-4 w-4" />
              Logout
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Footer */}
      {!collapsed && (
        <div className="p-4 text-center animate-fade-in">
          <p className="text-xs text-sidebar-foreground/70">Agentic Studio</p>
          <p className="text-xs text-sidebar-foreground/70">v1.0.0</p>
        </div>
      )}
    </aside>
  );
};

export default Sidebar;
