/**
 * One colour per agent layer, so a glance at the log tells you who is speaking.
 *
 * These are literal Tailwind palette classes rather than design tokens on
 * purpose: the design system has one accent, and what is needed here is a set
 * of mutually distinguishable hues. Chosen to stay legible on `bg-card` and to
 * keep the studio's violet reserved for the analyst, which leads every turn.
 */
const AGENT_COLORS: Record<string, string> = {
  analyst: 'text-violet-600',
  collector: 'text-emerald-600',
  orchestrator: 'text-sky-600',
  investigator: 'text-amber-600',
  validator: 'text-cyan-600',
  refiner: 'text-blue-600',
  recorder: 'text-slate-500',
};

export const getAgentColor = (agent: string): string =>
  AGENT_COLORS[(agent || '').toLowerCase()] ?? 'text-muted-foreground';

/** `general_response` -> `General response`. */
export const formatAgentName = (agent: string): string => {
  const name = (agent || 'system').replace(/_/g, ' ');
  return name.charAt(0).toUpperCase() + name.slice(1);
};
