import { ReactNode, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { cn } from '@/lib/utils';
import Sidebar from './Sidebar';
import LogoutDialog from './LogoutDialog';
import { useState } from 'react';

interface AppLayoutProps {
  children: ReactNode;
  /**
   * Overrides the content wrapper's classes. `cn` merges through
   * tailwind-merge, so `p-0` correctly beats the default `p-8`.
   */
  contentClassName?: string;
  /**
   * Pin the shell to exactly one viewport and let panes scroll internally,
   * instead of growing the page. For the agent console, whose three panes are
   * fixed-height and manage their own scrolling.
   *
   * This has to be the whole shell, not just the content: the sidebar is
   * intrinsically about 630px tall, so on a short window (a 1366x768 laptop,
   * once browser chrome is subtracted) it alone would push the page taller than
   * the viewport and leave the console's panes ending halfway down a scrolling
   * page.
   */
  fillViewport?: boolean;
}

const AppLayout = ({ children, contentClassName, fillViewport = false }: AppLayoutProps) => {
  const { isAuthenticated } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [showLogoutDialog, setShowLogoutDialog] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login');
    }
  }, [isAuthenticated, navigate]);

  if (!isAuthenticated) {
    return null;
  }

  return (
    <div
      className={cn(
        'flex bg-background',
        fillViewport ? 'h-screen overflow-hidden' : 'min-h-screen'
      )}
    >
      <Sidebar onLogoutClick={() => setShowLogoutDialog(true)} />
      <main className={cn('flex-1', fillViewport ? 'overflow-hidden' : 'overflow-auto')}>
        <div
          className={cn(
            'p-8 animate-fade-in',
            fillViewport && 'h-full',
            contentClassName
          )}
        >
          {children}
        </div>
      </main>
      <LogoutDialog 
        open={showLogoutDialog} 
        onOpenChange={setShowLogoutDialog} 
      />
    </div>
  );
};

export default AppLayout;
