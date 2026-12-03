import { AgentPlatform, AgentConfig, AgentNodeType, Tool } from '@/types/agent';

/** Keys a stage's native `vizual` block overrides in the exported config. */
const NATIVE_KEYS = [
  'role', 'tasks', 'guide_lines', 'guard_rails', 'tools_available',
  'parameters', 'output_expected', 'example_output_foryour_reference',
  'transformation_rules', 'validation_checks', 'agent_type', 'response_style',
] as const;

/**
 * Generates an agent configuration JSON (similar to customercare_agent.json)
 * based on an AgentPlatform's configured agents, persona, and capabilities.
 */
export function generateAgentConfigJSON(agent: AgentPlatform): Record<string, any> {
  const agentNodes: AgentNodeType[] = ['analyst', 'collector', 'orchestrator', 'investigator', 'executor', 'recorder', 'validator', 'refiner'];

  const agentsSection: Record<string, any> = {};

  for (const nodeType of agentNodes) {
    const cfg: AgentConfig = agent.agents[nodeType];
    const entry: Record<string, any> = {};
    const native = cfg.vizual;

    // Role
    entry.role = native?.role || cfg.agentRole || cfg.task || `You are the ${nodeType} agent.`;

    // Tasks — a native block's tasks are the prompt verbatim; otherwise compose
    // them from the wizard fields the same way the backend translator does.
    if (native?.tasks?.length) {
      entry.tasks = native.tasks;
    } else {
      const tasks: string[] = [];
      if (cfg.task) tasks.push(`1. ${cfg.task}`);
      if (cfg.primaryObjective) tasks.push(`2. Primary Objective: ${cfg.primaryObjective}`);
      if (cfg.behavioralGuidelines) tasks.push(`3. SECURITY & GOVERNANCE: ${cfg.behavioralGuidelines}`);
      if (tasks.length === 0) tasks.push(`1. Perform ${nodeType} duties as configured.`);
      entry.tasks = tasks;
    }

    // Tools available (use sub-agent-specific tools if configured, otherwise fallback)
    if (native?.tools_available && native.tools_available.length > 0) {
      entry.tools_available = native.tools_available;
    } else if (cfg.toolsAvailable && cfg.toolsAvailable.length > 0) {
      entry.tools_available = cfg.toolsAvailable;
    } else if (['analyst', 'investigator', 'executor'].includes(nodeType) && agent.toolsRegistry.length > 0) {
      entry.tools_available = agent.toolsRegistry.map(t => t.name);
    } else {
      entry.tools_available = [];
    }

    // Guard rails for validator
    if (nodeType === 'validator') {
      entry.guard_rails = cfg.guardRail || 'Validate all outputs for compliance and security. Ensure no PII leakage or unauthorized data access.';
      entry.parameters = {
        max_reruns: cfg.maxReruns || 3,
        forbidden_keys: ['password', 'token', 'secret', 'private_key', 'admin_flag', 'db_connection'],
        critical_thresholds: {
          pii_leak: 'immediate_terminate',
          incorrect_data_mapping: 'high_alert',
        },
      };
    }

    // Output expected
    entry.output_expected = getOutputExpected(nodeType);

    // AI model & response style
    if (cfg.aiModel) entry.ai_model = cfg.aiModel;
    if (cfg.responseStyle) entry.response_style = cfg.responseStyle;
    if (cfg.agentType) entry.agent_type = cfg.agentType;

    // Refiner specific parameters
    if (nodeType === 'refiner') {
      entry.parameters = {
        response_style: cfg.responseStyle || 'conversational',
        tone: 'polite_and_helpful',
        max_response_length: 500,
        include_next_steps: true,
        mask_sensitive_data: true,
      };
    }

    // Anything the native block sets wins — same precedence the backend
    // translator applies, so this export matches what actually runs.
    if (native) {
      for (const key of NATIVE_KEYS) {
        const value = (native as Record<string, any>)[key];
        if (value !== undefined && value !== null && value !== '') {
          entry[key] = value;
        }
      }
    }

    agentsSection[nodeType] = entry;
  }

  return {
    domain: agent.domain,
    name: agent.name,
    persona: agent.persona,
    version: agent.version,
    capabilities: agent.capabilities,
    agents: agentsSection,
    metadata: {
      created_at: agent.createdAt,
      updated_at: agent.updatedAt,
      status: agent.status,
      entry_channels: agent.entryChannels || [],
      deployment_type: agent.deploymentType || '',
      team_purpose: agent.teamPurpose || '',
    },
  };
}

/**
 * Generates a tools_info JSON (similar to tools_info.json)
 * based on the tools selected/configured for a specific agent.
 */
export function generateToolsInfoJSON(tools: Tool[]): Record<string, any> {
  const result: Record<string, any> = {};

  for (const tool of tools) {
    const toolKey = tool.name.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');

    // For MCP tools with a real inputSchema, derive input_params from it
    let inputParams: any[];
    if (tool.inputSchema?.properties) {
      const reqSet = new Set<string>(tool.inputSchema.required || []);
      inputParams = Object.entries(tool.inputSchema.properties).map(
        ([key, def]: [string, any]) => ({
          key,
          type: def?.type || 'string',
          description: def?.description || '',
          required: reqSet.has(key),
        })
      );
    } else {
      inputParams = getDefaultInputParams(tool);
    }

    const entry: Record<string, any> = {
      name: tool.name,
      category: getCategoryFromTool(tool),
      description: tool.description,
      tool_type: tool.toolType,
      endpoint: tool.url,
      input_params: inputParams,
      output_data: 'reply',
      save_to_state_as: 'reply',
      returns: `Response from ${tool.name}`,
      routing_rule: `Use this tool when the request requires ${tool.description.toLowerCase()}.`,
    };

    // Preserve raw MCP schema and transport for backend consumption
    if (tool.inputSchema) entry.inputSchema = tool.inputSchema;
    if (tool.transportType) entry.transportType = tool.transportType;

    // Add use_cases based on description
    entry.use_cases = generateUseCases(tool);

    result[toolKey] = entry;
  }

  return result;
}

function getOutputExpected(nodeType: AgentNodeType): Record<string, any> {
  switch (nodeType) {
    case 'analyst':
      return {
        use_case: 'string',
        title: 'Summary title for user conversation',
        reasoning: 'Chain-of-Thought explanation',
        workflow_name: 'string',
        message_for_user: 'string',
        missing_parameters: [{ key: 'string', description: 'string' }],
        collected_info: {},
        input_analysis: {
          conversation_history_insights: 'string',
          identified_intent: 'string',
          potential_challenges: 'string',
        },
        work_flow: [{
          step_number: 'integer',
          task: 'ExecuteTool | ProcessData | IterateOverList | ConditionalRouter | CallLLM | ReturnData',
          tool: 'string',
          parameters: 'object',
          next_step: 'integer | null',
          save_to_state_as: 'string',
        }],
      };
    case 'collector':
      return {
        use_case: 'string',
        next_agent: 'Refiner',
        elicitation_message: 'The conversational question for the user',
        required_info: ['list of keys being requested'],
      };
    case 'orchestrator':
      return {
        user_message: 'string',
        history: 'array',
        use_case: 'string',
        collected_info: 'object',
        missing_parameters: 'array',
        work_flow: 'array',
        current_step_index: 'integer',
        tool_results: 'object',
        reply: 'string',
        next_agent: 'Analyst | Investigator | Validator | Collector | Refiner | User',
        rerun_count: 'integer',
        is_complete: 'boolean',
        internal_feedback: 'string',
      };
    case 'investigator':
      return {
        tool_name: 'string',
        raw_data: 'object',
        execution_metadata: { latency_ms: 'integer', status_code: 'integer' },
      };
    case 'executor':
      return {
        action_status: 'completed | failed | pending',
        transaction_id: 'string',
        raw_confirmation: 'object',
        execution_metadata: { timestamp: 'string', status_code: 'integer' },
      };
    case 'recorder':
      return {
        session_metadata: {
          user_id: 'string',
          session_id: 'string',
          session_name: 'string',
          first_updated_time: 'ISO-8601',
          last_updated_time: 'ISO-8601',
          status: 'ongoing | completed',
        },
        audit_log: [{ timestamp: 'ISO-8601', agent: 'string', action: 'string', state_delta: 'object' }],
        full_state_dump: 'object',
      };
    case 'validator':
      return {
        is_valid: 'boolean',
        validation_score: 'float (0.0 to 1.0)',
        detected_violations: ['None'],
        mitigation_action: 'rerun_analyst | block_and_apologize',
        validation_feedback: 'string',
        next_agent: 'Refiner | Analyst | Orchestrator',
      };
    case 'refiner':
      return {
        formatted_response: 'string',
        response_type: 'success | error | information | greeting | follow_up',
        tone_score: 'float (0.0 to 1.0)',
        readability_level: 'simple | moderate | complex',
        contains_next_steps: 'boolean',
        refinement_applied: ['format_conversion', 'tone_adjustment', 'clarity_enhancement'],
      };
    default:
      return { result: 'string' };
  }
}

function getCategoryFromTool(tool: Tool): string {
  if (tool.toolType === 'tmf_api') return 'tmf_standard';
  if (tool.toolType === 'mcp') return 'mcp_integration';
  const desc = tool.description.toLowerCase();
  if (desc.includes('billing') || desc.includes('payment') || desc.includes('invoice')) return 'billing';
  if (desc.includes('customer') || desc.includes('crm') || desc.includes('subscriber')) return 'crm';
  if (desc.includes('product') || desc.includes('catalogue') || desc.includes('offer')) return 'catalogue';
  if (desc.includes('network') || desc.includes('coverage')) return 'network';
  return 'general';
}

function getDefaultInputParams(tool: Tool): any[] {
  const params: any[] = [];
  const desc = tool.description.toLowerCase();
  if (desc.includes('customer') || desc.includes('subscriber') || desc.includes('crm')) {
    params.push({ key: 'identifier', description: 'Customer or subscriber identifier', required: true });
    params.push({ key: 'user_message', description: 'User message or query context', required: true });
  }
  if (desc.includes('billing') || desc.includes('invoice') || desc.includes('payment')) {
    params.push({ key: 'account_id', description: 'Account identifier for billing operations', required: true });
  }
  if (desc.includes('product') || desc.includes('inventory') || desc.includes('catalogue')) {
    params.push({ key: 'category', description: 'Product category filter', required: false });
  }
  if (params.length === 0) {
    params.push({ key: 'query', description: 'Input query or parameters', required: true });
  }
  params.push({ key: 'persona', description: 'Persona for LLM response formatting', required: true });
  return params;
}

function generateUseCases(tool: Tool): string[] {
  const cases: string[] = [];
  const name = tool.name.toLowerCase();
  if (name.includes('crm') || name.includes('customer')) {
    cases.push('Retrieve customer profile and account details', 'Look up subscriber information', 'Get customer 360° view');
  } else if (name.includes('billing') || name.includes('bill')) {
    cases.push('Generate customer invoice', 'Check billing status', 'Process bill payment');
  } else if (name.includes('product') || name.includes('inventory')) {
    cases.push('List available products', 'Check product availability', 'Get product details');
  } else if (name.includes('rtcs') || name.includes('charging') || name.includes('balance')) {
    cases.push('Check real-time balance', 'Process top-up or recharge', 'View charging history');
  } else if (name.includes('order') || name.includes('service')) {
    cases.push('Place a service order', 'Track order status', 'Modify existing order');
  } else {
    cases.push(`Query ${tool.name} for relevant data`, `Execute ${tool.name} operation`);
  }
  return cases;
}
