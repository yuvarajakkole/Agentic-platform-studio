export type ToolType = 'tmf_api' | 'standard' | 'mcp';

export interface Tool {
  name: string;
  url: string;
  description: string;
  toolType: ToolType;
  category?: string;                              // UI: Domain category for grouping (e.g., CRM, OCS)
  inputSchema?: Record<string, any>;              // MCP: JSON Schema for tool parameters
  transportType?: 'sse' | 'streamable-http';      // MCP: transport used to connect
  headers?: Record<string, string>;               // MCP: Custom auth headers (e.g., Authorization)
}

export const TOOL_TYPES = [
  { value: 'tmf_api', label: 'TMF API', description: 'TM Forum Open APIs for telecom' },
  { value: 'standard', label: 'Standard Tool', description: 'Custom API endpoints and tools' },
  { value: 'mcp', label: 'MCP Tool', description: 'Model Context Protocol tools' },
] as const;

/**
 * A sub-agent block in the framework's own vocabulary.
 *
 * When present it is passed through to vizuallib verbatim — no renumbering, no
 * rewrapping, no injected domain context. This is how an agent ported from an
 * existing domain JSON keeps its exact prompt, output contract and worked
 * example. Anything left unset here falls back to the composed wizard fields
 * above it, so a templated agent can still be tweaked in the UI.
 */
export interface VizualAgentBlock {
  role?: string;
  tasks?: string[];
  guide_lines?: string;
  guard_rails?: string | string[];
  tools_available?: string[];
  parameters?: Record<string, any>;
  output_expected?: Record<string, any>;
  example_output_foryour_reference?: Record<string, any>;
  transformation_rules?: Record<string, any>;   // refiner
  validation_checks?: Record<string, any>;      // refiner
  agent_type?: string;
  response_style?: string;
}

export interface AgentConfig {
  task: string;
  guidelines?: string;
  outputExpected?: string;
  exampleOutput?: string;
  toolsAvailable?: string[];
  guardRail?: string;
  maxReruns?: number;
  agentType?: string;
  agentRole?: string;
  primaryObjective?: string;
  behavioralGuidelines?: string;
  aiModel?: string;
  responseStyle?: string;
  vizual?: VizualAgentBlock;
}

export type AgentNodeType = 'orchestrator' | 'analyst' | 'collector' | 'investigator' | 'validator' | 'refiner' | 'executor' | 'recorder';

export interface AgentPlatform {
  id: string;
  domain: string;
  name: string;
  persona: string;
  version: string;
  capabilities: string[];
  toolsRegistry: Tool[];
  agents: Record<AgentNodeType, AgentConfig>;
  status: 'draft' | 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
  conversations?: number;
  teamPurpose?: string;
  entryChannels?: string[];
  deploymentType?: string;
  /**
   * The reviewed draft this agent was created from, kept verbatim so the
   * review screen can reopen exactly what was approved. The composed persona
   * cannot be decomposed back into a brief, required fields and rules, and it
   * records nothing about which system serves which capability.
   */
  draft?: AgentDraftSnapshot;
}

/** Mirrors AgentDraft in lib/agentDraftApi, kept structural to avoid a cycle. */
export interface AgentDraftSnapshot {
  understanding: string;
  name: string;
  capabilities: Array<{ label: string; description: string; tool: string | null }>;
  requiredInfo: string[];
  guardrails: string[];
  responseStyle: string;
  droppedTools: string[];
}

export interface AgentFormData {
  domain: string;
  name: string;
  persona: string;
  capabilities: string[];
  toolsRegistry: Tool[];
  orchestrator: AgentConfig;
  analyst: AgentConfig;
  collector: AgentConfig;
  investigator: AgentConfig;
  validator: AgentConfig;
  refiner: AgentConfig;
  executor: AgentConfig;
  recorder: AgentConfig;
  teamPurpose?: string;
  entryChannels?: string[];
  deploymentType?: string;
  selectedTools?: string[];
  draft?: AgentDraftSnapshot;
}

export const DOMAINS = [
  'Healthcare', 'Telecom', 'Banking', 'Insurance', 'Retail', 'Education', 'Government', 'Manufacturing', 'Other'
] as const;

export const ENTRY_CHANNELS = [
  'Customer Care', 'Personalized Sales', 'Onboarding', 'Product Management', 'Self-Service Portal', 'Field Operations',
] as const;

// AI_MODELS — now dynamically sourced from settingsStore
// Kept as fallback only
export const AI_MODELS_FALLBACK = [
  'Gemini 2.0 Flash', 'Gemini 2.5 Flash',
] as const;


export const AGENT_TYPES = [
  'Central Coordinator', 'Classifier & Router', 'Data Collector', 'Tool Executor',
  'Guard Rail Enforcer', 'Audit & Logging', 'Synthesiser', 'Policy Controller',
] as const;


export const DEPLOYMENT_TYPES = [
  { id: 'web_widget', label: 'Web Widget', description: 'Embed as a chat widget on your website', icon: '🌐' },
  { id: 'whatsapp', label: 'WhatsApp Business', description: 'Deploy on WhatsApp Business API', icon: '💬' },
  { id: 'voice_ai', label: 'Conversational Voice AI', description: 'Voice-based conversational agent', icon: '🎙️' },
  { id: 'telegram', label: 'Telegram Bot', description: 'Deploy as a Telegram bot', icon: '✈️' },
] as const;

export const AGENT_DESCRIPTIONS: Record<AgentNodeType, string> = {
  orchestrator: 'Plans DAG, delegates tasks to specialist agents, and enforces guardrails across all interactions and channels.',
  analyst: 'Analyzes user messages, determines use cases, synthesizes business logic, and identifies which tools can fulfill requests.',
  collector: 'Collects and enriches required parameters from users and external context when information is missing.',
  investigator: 'Executes domain-specific tools dynamically, retrieves data, and provides results from tool executions.',
  validator: 'Validates responses, checks for missing parameters, enforces security guardrails, and triggers reruns if needed.',
  refiner: 'Refines and improves agent outputs for quality assurance and security compliance before final delivery.',
  executor: 'Executes finalized action plans, triggers downstream systems, and confirms execution outcomes.',
  recorder: 'Records all interactions, decisions, and outcomes for audit logging and compliance tracking.',
};
