import { NavLink, useLocation } from 'react-router-dom';
import { 
  LayoutDashboard, 
  
  TrendingUp, 
  Settings, 
  MessageSquare, 
  LogOut,
  Menu,
  Users,
  Wrench
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useState } from 'react';
import logoMark from '@/assets/logo-mark.png';

interface SidebarProps {
  onLogoutClick: () => void;
}

const navItems = [
  { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/agents', label: 'AI Workforce', icon: Users },
  { path: '/tools', label: 'Tools', icon: Wrench },
  { path: '/analytics', label: 'Analytics', icon: TrendingUp },
  { path: '/settings', label: 'Settings', icon: Settings },
  { path: '/playground', label: 'Agent Playground', icon: MessageSquare },
];

const Sidebar = ({ onLogoutClick }: SidebarProps) => {
  const location = useLocation();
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
      <nav className="flex-1 overflow-y-auto p-4 space-y-2">
        {navItems.map((item) => {
          const isActive = location.pathname === item.path || 
            (item.path === '/agents' && location.pathname.startsWith('/agents'));
          
          return (
            <NavLink
              key={item.path}
              to={item.path}
              className={cn(
                "sidebar-item",
                isActive && "sidebar-item-active",
                collapsed && "justify-center px-3"
              )}
            >
              <item.icon className="w-5 h-5 flex-shrink-0" />
              {!collapsed && <span className="animate-fade-in">{item.label}</span>}
            </NavLink>
          );
        })}
      </nav>

      {/* Logout */}
      <div className="p-4 border-t border-sidebar-border">
        <button
          onClick={onLogoutClick}
          className={cn(
            "sidebar-item w-full text-destructive hover:text-destructive hover:bg-destructive/10",
            collapsed && "justify-center px-3"
          )}
        >
          <LogOut className="w-5 h-5 flex-shrink-0" />
          {!collapsed && <span>Logout</span>}
        </button>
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
