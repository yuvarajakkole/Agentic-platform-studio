import type { AgentConfig, AgentFormData, AgentNodeType, Tool } from '@/types/agent';
import { AGENT_STAGES, DOMAIN_PROMPTS, presetStageToAgentConfig } from '@/config/domainPrompts';
import type { AgentDraft } from './agentDraftApi';

/**
 * Turn a reviewed draft into the AgentFormData the rest of the Studio expects.
 *
 * This is the seam where the new flow rejoins the old one. Nothing downstream —
 * the store, the JSON generators, the translator, vizuallib — knows an agent was
 * drafted rather than typed, which is the point: the wizard stays available for
 * editing and the runtime is untouched.
 *
 * The eight stage configurations are not authored here. They come from the
 * domain preset, because the pipeline is fixed and its per-stage instructions
 * are the framework's business, not the analyst's. What the analyst decided —
 * the persona, the rules, what to collect, which tools — is layered on top.
 */

/** Presets that can seed a drafted agent, in order of preference. */
const PRESET_BY_DOMAIN: Record<string, string> = {
  Telecom: 'Telecom Customer Care',
};

const FALLBACK_PRESET = 'Telecom Customer Care';

const styleSentence = (style: string): string => {
  switch (style) {
    case 'Friendly':
      return 'Speak warmly and conversationally.';
    case 'Empathetic':
      return "Acknowledge the customer's frustration before solving the problem.";
    case 'Technical':
      return 'Use precise, diagnostic language and include relevant detail.';
    case 'Consultative':
      return 'Advise the customer and recommend clear next steps.';
    case 'Professional':
    default:
      return 'Be precise, neutral and business-first.';
  }
};

/**
 * Compose the persona from what the analyst reviewed.
 *
 * Persona is the one free-text field vizuallib reads directly, and it reaches
 * every stage, so it is the right place for the things that must hold
 * everywhere: what this agent is for, how it speaks, what it must always
 * collect, and what it must never do.
 */
export const buildPersona = (draft: AgentDraft): string => {
  const parts: string[] = [];

  if (draft.understanding.trim()) {
    parts.push(draft.understanding.trim());
  }
  parts.push(styleSentence(draft.responseStyle));

  if (draft.requiredInfo.length) {
    // Required info has no field of its own in the config schema, so it is
    // stated here where the analyst stage will actually read it.
    parts.push(
      `Before acting on a request, make sure you have: ${draft.requiredInfo.join(', ')}. ` +
        'Ask for anything missing, one item at a time.'
    );
  }

  if (draft.guardrails.length) {
    parts.push(`You must never break these rules:\n${draft.guardrails.map((r) => `- ${r}`).join('\n')}`);
  }

  return parts.join('\n\n');
};

/** The guardrail text each stage carries; the translator splits it into a list. */
const guardRailText = (draft: AgentDraft): string => draft.guardrails.join('\n');

export interface BuildAgentInput {
  draft: AgentDraft;
  domain: string;
  /** The tools the analyst left ticked, as full catalogue entries. */
  tools: Tool[];
}

export const buildAgentFormData = ({ draft, domain, tools }: BuildAgentInput): AgentFormData => {
  const presetKey = PRESET_BY_DOMAIN[domain] || FALLBACK_PRESET;
  const preset = DOMAIN_PROMPTS[presetKey] || DOMAIN_PROMPTS[FALLBACK_PRESET];

  const persona = buildPersona(draft);
  const guardRail = guardRailText(draft);
  const toolNames = tools.map((t) => t.name);

  const stages = {} as Record<AgentNodeType, AgentConfig>;
  for (const stage of AGENT_STAGES) {
    const base = presetStageToAgentConfig(stage, preset);
    stages[stage] = {
      ...base,
      // The reviewed rules apply to every stage — that is what "must never"
      // means — and each stage's own guardrail text is kept as a suffix so the
      // preset's framework-level constraints are not lost.
      guardRail: [guardRail, base.guardRail].filter(Boolean).join('\n'),
      responseStyle: draft.responseStyle || base.responseStyle,
      toolsAvailable: toolNames,
    };
  }

  return {
    domain,
    name: draft.name,
    persona,
    capabilities: draft.capabilities.map((c) => c.label).filter(Boolean),
    toolsRegistry: tools,
    teamPurpose: draft.understanding,
    // Only the web widget is actually wired up; offering the others would be a
    // promise the platform cannot keep.
    entryChannels: ['Web Widget'],
    deploymentType: 'Web Widget',
    selectedTools: toolNames,
    // Kept so the review screen can reopen this agent exactly as approved.
    draft,
    ...stages,
  };
};

/** Problems that should stop someone creating the agent, in the order they matter. */
export interface ReadinessIssue {
  level: 'block' | 'warn';
  message: string;
}

export const readinessIssues = (draft: AgentDraft | null, tools: Tool[]): ReadinessIssue[] => {
  if (!draft) return [];
  const issues: ReadinessIssue[] = [];

  if (!draft.name.trim()) {
    issues.push({ level: 'block', message: 'Give the agent a name.' });
  }
  if (!draft.capabilities.length) {
    issues.push({ level: 'block', message: 'Add at least one thing the agent can do.' });
  }
  if (!tools.length) {
    issues.push({
      level: 'warn',
      message: 'No tools connected — the agent can talk, but it cannot look anything up.',
    });
  }

  // The honest version of a confidence score: a capability with no tool behind
  // it will be answered from the model's general knowledge, not from a system.
  //
  // Except on a rebuilt draft, where a missing link means the pairing was
  // never recorded. The agent has its tools; flagging them as gaps would
  // invent a problem and push someone to "fix" something that is not broken.
  const unmatched = draft.reconstructed
    ? []
    : draft.capabilities.filter((c) => !c.tool).map((c) => c.label);
  if (unmatched.length) {
    issues.push({
      level: 'warn',
      message:
        unmatched.length === 1
          ? `“${unmatched[0]}” has no tool behind it.`
          : `${unmatched.length} capabilities have no tool behind them: ${unmatched.slice(0, 3).join(', ')}${unmatched.length > 3 ? '…' : ''}`,
    });
  }

  if (draft.droppedTools.length) {
    issues.push({
      level: 'warn',
      message: `Suggested ${draft.droppedTools.length} tool(s) your systems don't expose — ignored.`,
    });
  }

  return issues;
};

/** The style sentences buildPersona writes, so they can be read back. */
const STYLE_BY_SENTENCE: Record<string, string> = {
  'Speak warmly and conversationally.': 'Friendly',
  "Acknowledge the customer's frustration before solving the problem.": 'Empathetic',
  'Use precise, diagnostic language and include relevant detail.': 'Technical',
  'Advise the customer and recommend clear next steps.': 'Consultative',
  'Be precise, neutral and business-first.': 'Professional',
};

/** A saved agent, as loosely as this function actually needs it. */
interface SavedAgentLike {
  name?: string;
  persona?: string;
  teamPurpose?: string;
  capabilities?: string[];
  toolsRegistry?: Tool[];
  [key: string]: unknown;
}

/**
 * Rebuild an editable draft from a saved agent.
 *
 * Agents created before drafts were stored alongside them — which is most of
 * them — had no way back into the review screen: editing dropped you at the
 * start of the flow and made you describe the agent again from scratch. That
 * is the worst possible answer, because everything needed is already on the
 * record.
 *
 * `buildPersona` composes the persona from known parts in a known order, so
 * this reads those parts back out. What it cannot recover is which system
 * serves which capability — that is never written down — so those come back
 * marked unknown rather than guessed. An agent from the old wizard, whose
 * persona was hand-written, degrades to its persona as the brief, which is
 * still an editable starting point rather than a dead end.
 */
export const draftFromAgent = (agent: SavedAgentLike): AgentDraft => {
  const persona = (agent.persona || '').trim();
  const blocks = persona.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);

  let responseStyle = 'Professional';
  const requiredInfo: string[] = [];
  const guardrails: string[] = [];
  const briefParts: string[] = [];

  for (const block of blocks) {
    if (STYLE_BY_SENTENCE[block]) {
      responseStyle = STYLE_BY_SENTENCE[block];
      continue;
    }

    const needs = block.match(/make sure you have:\s*([^.]+)\./i);
    if (needs) {
      requiredInfo.push(
        ...needs[1].split(',').map((item) => item.trim()).filter(Boolean)
      );
      continue;
    }

    if (/^You must never break these rules:/i.test(block)) {
      guardrails.push(
        ...block
          .split('\n')
          .slice(1)
          .map((line) => line.replace(/^[-*]\s*/, '').trim())
          .filter(Boolean)
      );
      continue;
    }

    briefParts.push(block);
  }

  return {
    understanding: (agent.teamPurpose || briefParts.join('\n\n') || '').trim(),
    name: agent.name || 'Untitled workforce',
    capabilities: (agent.capabilities || [])
      .filter(Boolean)
      .map((label) => ({ label, description: '', tool: null })),
    requiredInfo,
    guardrails,
    responseStyle,
    droppedTools: [],
    reconstructed: true,
  };
};
