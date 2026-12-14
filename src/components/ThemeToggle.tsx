import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Button } from '@/components/ui/button';

const ThemeToggle = () => {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
      aria-pressed={isDark}
      title={`Switch to ${isDark ? 'light' : 'dark'} mode`}
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      className="h-9 w-9 rounded-full border-border/80 bg-card shadow-sm transition-all hover:bg-secondary hover:text-secondary-foreground hover:shadow-md"
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-amber-500 transition-transform duration-300" />
      ) : (
        <Moon className="h-4 w-4 text-primary transition-transform duration-300" />
      )}
    </Button>
  );
};

export default ThemeToggle;
