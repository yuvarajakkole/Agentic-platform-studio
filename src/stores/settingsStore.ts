import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export interface ModelConfig {
  id: string;
  name: string;       // Display name: "Gemini 2.0 Flash"
  modelId: string;    // API model ID: "gemini-2.0-flash"
  isActive: boolean;
}

export interface LLMProvider {
  id: string;          // "gemini", "openai", "claude", "azure"
  name: string;        // "Google Gemini"
  isActive: boolean;
  apiKey: string;      // Masked value from backend, or raw input before save
  apiKeyConfigured: boolean;  // true if backend has a stored key
  models: ModelConfig[];
}

interface SettingsState {
  providers: LLMProvider[];
  lastSynced: string | null;

  // Getters
  getActiveModels: () => string[];
  getActiveProviders: () => LLMProvider[];
  getProvider: (id: string) => LLMProvider | undefined;

  // Mutations
  setProviders: (providers: LLMProvider[]) => void;
  updateProvider: (id: string, updates: Partial<LLMProvider>) => void;
  toggleProvider: (id: string) => void;
  toggleModel: (providerId: string, modelId: string) => void;
  setApiKey: (providerId: string, apiKey: string) => void;
  markSynced: () => void;
}

// ---------------------------------------------------------------------------
// Default Providers
// ---------------------------------------------------------------------------
const DEFAULT_PROVIDERS: LLMProvider[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    isActive: true,
    apiKey: '',
    apiKeyConfigured: false,
    models: [
      { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', modelId: 'gemini-2.5-flash', isActive: true },
      { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', modelId: 'gemini-2.5-pro', isActive: false },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    isActive: false,
    apiKey: '',
    apiKeyConfigured: false,
    models: [
      { id: 'gpt-4o', name: 'GPT-4o', modelId: 'gpt-4o', isActive: true },
      { id: 'gpt-4o-mini', name: 'GPT-4o Mini', modelId: 'gpt-4o-mini', isActive: true },
      { id: 'gpt-3.5-turbo', name: 'GPT-3.5 Turbo', modelId: 'gpt-3.5-turbo', isActive: false },
    ],
  },
  {
    id: 'claude',
    name: 'Anthropic (Claude)',
    isActive: false,
    apiKey: '',
    apiKeyConfigured: false,
    models: [
      { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', modelId: 'claude-sonnet-4-20250514', isActive: true },
      { id: 'claude-3.5-sonnet', name: 'Claude 3.5 Sonnet', modelId: 'claude-3-5-sonnet-20241022', isActive: true },
    ],
  },
  {
    id: 'azure',
    name: 'Azure OpenAI',
    isActive: false,
    apiKey: '',
    apiKeyConfigured: false,
    models: [
      { id: 'azure-gpt-4o', name: 'GPT-4o (Azure)', modelId: 'gpt-4o', isActive: true },
    ],
  },
];

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------
export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      providers: DEFAULT_PROVIDERS,
      lastSynced: null,

      getActiveModels: () => {
        const { providers } = get();
        const models: string[] = [];
        for (const provider of providers) {
          if (!provider.isActive) continue;
          for (const model of provider.models) {
            if (model.isActive) {
              models.push(model.name);
            }
          }
        }
        // Always return at least a fallback
        return models.length > 0 ? models : ['Gemini 2.5 Flash'];
      },

      getActiveProviders: () => {
        return get().providers.filter((p) => p.isActive);
      },

      getProvider: (id) => {
        return get().providers.find((p) => p.id === id);
      },

      setProviders: (providers) => {
        set({ providers });
      },

      updateProvider: (id, updates) => {
        set((state) => ({
          providers: state.providers.map((p) =>
            p.id === id ? { ...p, ...updates } : p
          ),
        }));
      },

      toggleProvider: (id) => {
        set((state) => ({
          providers: state.providers.map((p) =>
            p.id === id ? { ...p, isActive: !p.isActive } : p
          ),
        }));
      },

      toggleModel: (providerId, modelId) => {
        set((state) => ({
          providers: state.providers.map((p) =>
            p.id === providerId
              ? {
                  ...p,
                  models: p.models.map((m) =>
                    m.id === modelId ? { ...m, isActive: !m.isActive } : m
                  ),
                }
              : p
          ),
        }));
      },

      setApiKey: (providerId, apiKey) => {
        set((state) => ({
          providers: state.providers.map((p) =>
            p.id === providerId ? { ...p, apiKey } : p
          ),
        }));
      },

      markSynced: () => {
        set({ lastSynced: new Date().toISOString() });
      },
    }),
    { name: 'settings-storage' }
  )
);
