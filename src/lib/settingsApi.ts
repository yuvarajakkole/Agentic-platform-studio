import { withPersistenceApi } from '@/config/runtimeConfig';
import type { LLMProvider } from '@/stores/settingsStore';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export interface LLMSettingsResponse {
  providers: LLMProvider[];
}

export interface SaveProviderPayload {
  providerId: string;
  providerName: string;
  isActive: boolean;
  apiKey?: string;       // Raw key — backend will encrypt
  models: { id: string; name: string; modelId: string; isActive: boolean }[];
}

export interface TestConnectionResponse {
  success: boolean;
  latency_ms?: number;
  error?: string;
  model_tested?: string;
}

// ---------------------------------------------------------------------------
// API Functions
// ---------------------------------------------------------------------------

/** Fetch all LLM provider settings from the backend. */
export const fetchLLMSettings = async (): Promise<LLMSettingsResponse> => {
  const response = await fetch(withPersistenceApi('llm-settings'), {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Failed to fetch LLM settings: ${response.status}`);
  }

  return response.json();
};

/** Save/update a single LLM provider configuration. */
export const saveLLMProvider = async (payload: SaveProviderPayload): Promise<{ message: string }> => {
  const response = await fetch(withPersistenceApi('llm-settings'), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Failed to save provider: ${response.status}`);
  }

  return response.json();
};

/** Test connectivity for a provider using its stored API key. */
export const testLLMConnection = async (providerId: string): Promise<TestConnectionResponse> => {
  const response = await fetch(withPersistenceApi('llm-settings/test'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ providerId }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Connection test failed: ${response.status}`);
  }

  return response.json();
};
