import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface User {
  id: string;
  email: string;
  name: string;
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      isAuthenticated: false,
      login: async (email: string, password: string) => {
        // Neutral demo credentials, with the original pair still accepted so a
        // half-updated environment can't lock anyone out mid-demo.
        const DEMO_LOGINS: Array<[string, string]> = [
          ['admin@agenticstudio.com', 'Agentic#321'],
          ['admin@vizual.com', 'Vizual#321'],
        ];

        if (DEMO_LOGINS.some(([e, p]) => email === e && password === p)) {
          set({
            user: {
              id: '1',
              email,
              name: 'Admin',
            },
            isAuthenticated: true,
          });
          return true;
        }
        return false;
      },
      logout: () => {
        set({ user: null, isAuthenticated: false });
      },
    }),
    {
      name: 'auth-storage',
    }
  )
);
