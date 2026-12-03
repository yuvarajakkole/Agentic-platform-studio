import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { AgentPlatform, AgentFormData, AgentConfig } from '@/types/agent';
import { FHIR_ENDPOINTS, TMF_ENDPOINTS } from '@/config/runtimeConfig';

interface AgentState {
  agents: AgentPlatform[];
  isLoading: boolean;
  error: string | null;
  addAgent: (formData: AgentFormData) => AgentPlatform;
  updateAgent: (id: string, formData: Partial<AgentFormData>) => void;
  deleteAgent: (id: string) => Promise<void>;
  getAgent: (id: string) => AgentPlatform | undefined;
  toggleAgentStatus: (id: string) => void;
  setAgentStatus: (id: string, status: 'draft' | 'active' | 'inactive') => void;
  fetchAgentsFromDB: () => Promise<void>;
  drafts: Record<string, Partial<AgentFormData>>;
  setDraft: (id: string, formData: Partial<AgentFormData>) => void;
  clearDraft: (id: string) => void;
}

const generateId = () => Math.random().toString(36).substring(2, 15);

export const useAgentStore = create<AgentState>()(
  persist(
    (set, get) => ({
      agents: [],
      isLoading: false,
      error: null,
      drafts: {},
      setDraft: (id, formData) => {
        set((state) => ({ drafts: { ...state.drafts, [id]: formData } }));
      },
      clearDraft: (id) => {
        set((state) => {
          const newDrafts = { ...state.drafts };
          delete newDrafts[id];
          return { drafts: newDrafts };
        });
      },
      addAgent: (formData) => {
        const newAgent: AgentPlatform = {
          id: generateId(),
          domain: formData.domain,
          name: formData.name,
          persona: formData.persona,
          version: '1.0',
          capabilities: formData.capabilities,
          draft: formData.draft,
          toolsRegistry: formData.toolsRegistry,
          agents: {
            analyst: formData.analyst,
            collector: formData.collector,
            orchestrator: formData.orchestrator,
            investigator: formData.investigator,
            validator: formData.validator,
            refiner: formData.refiner,
            executor: formData.executor,
            recorder: formData.recorder,
          },
          status: 'draft',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          conversations: 0,
        };
        set((state) => ({ agents: [...state.agents, newAgent] }));
        return newAgent;
      },
      updateAgent: (id, formData) => {
        set((state) => ({
          agents: state.agents.map((agent) =>
            agent.id === id
              ? {
                  ...agent,
                  ...formData,
                  agents: formData.analyst
                    ? {
                        analyst: formData.analyst,
                        collector: formData.collector!,
                        orchestrator: formData.orchestrator!,
                        investigator: formData.investigator!,
                        validator: formData.validator!,
                        refiner: formData.refiner || agent.agents.refiner,
                        executor: formData.executor || agent.agents.executor,
                        recorder: formData.recorder || agent.agents.recorder,
                      }
                    : agent.agents,
                  updatedAt: new Date().toISOString(),
                }
              : agent
          ),
        }));
      },
      deleteAgent: async (id) => {
        // Delete on the server first. Removing it locally and hoping was the
        // whole bug: fetchAgentsFromDB rebuilds this list from Mongo, so an
        // agent that still exists there simply came back on the next sync.
        const { deleteAgentDocuments } = await import('@/lib/persistenceApi');
        await deleteAgentDocuments(id);
        set((state) => ({ agents: state.agents.filter((agent) => agent.id !== id) }));
      },
      getAgent: (id) => get().agents.find((agent) => agent.id === id),
      toggleAgentStatus: (id) => {
        set((state) => ({
          agents: state.agents.map((agent) =>
            agent.id === id
              ? { ...agent, status: agent.status === 'active' ? 'inactive' : 'active', updatedAt: new Date().toISOString() }
              : agent
          ),
        }));
      },
      setAgentStatus: (id, status) => {
        set((state) => ({
          agents: state.agents.map((agent) =>
            agent.id === id
              ? { ...agent, status, updatedAt: new Date().toISOString() }
              : agent
          ),
        }));
      },
      fetchAgentsFromDB: async () => {
        set({ isLoading: true, error: null });
        try {
          // One request. This used to list the agents and then fetch each
          // one's documents in a sequential loop -- 1 + N round trips to a
          // database ~0.3s away, so the list took seconds to appear and got
          // slower with every agent added.
          const { listAgentsFull } = await import('@/lib/persistenceApi');
          const { agents } = await listAgentsFull();
          const fullAgents = agents as unknown as AgentPlatform[];

          set((state) => {
            // Merge strategy: incoming remote agents overwrite local ones if they have the same ID.
            // Only retain local-only agents if they are in 'draft' status (removing legacy mocks)
            const remoteIds = new Set(fullAgents.map(a => a.id));
            const localOnly = state.agents.filter(a => !remoteIds.has(a.id) && a.status === 'draft');
            return { agents: [...localOnly, ...fullAgents], isLoading: false };
          });
        } catch (err: any) {
          console.error('Failed to sync with DB:', err);
          set({ error: err.message || 'Failed to sync with database', isLoading: false });
        }
      },
    }),
    { name: 'agent-storage' }
  )
);