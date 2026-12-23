import type { Tool } from '../types/agent';
import type { AgentDraft } from '../lib/agentDraftApi';
import type { Scenario } from './example';

export const colors = {
  People: '#147d79',
  Records: '#2079af',
  Operations: '#be681c',
  Governance: '#ba4557',
  Systems: '#3563bf',
  Agents: '#7054cc',
};
export type Kind = keyof typeof colors;
export interface Concept {
  id: string;
  label: string;
  kind: Kind;
  description: string;
  attributes: string[];
  example?: string;
  system?: string;
}
export interface Edge {
  source: string;
  target: string;
  label: string;
  count: string;
  feedback?: boolean;
}
export interface Graph {
  nodes: Concept[];
  edges: Edge[];
}

export function buildGraph(
  draft: AgentDraft,
  domain: string,
  selected: ReadonlySet<string>,
  scenario?: Scenario,
  catalogue: Tool[] = [],
): Graph {
  const nodes: Concept[] = [];
  const edges: Edge[] = [];
  const sample = scenario && JSON.stringify(draft) === JSON.stringify(scenario.draft) ? scenario : undefined;
  function add(
    id: string,
    label: string,
    kind: Kind,
    description: string,
    attributes: string[] = [],
    example?: string,
    system?: string,
  ) {
    nodes.push({ id, label, kind, description, attributes, example, system });
  }
  function send(source: string, target: string, label: string, feedback = false) {
    edges.push({ source, target, label, count: '', feedback });
  }
  function service(id: string, name: string, protocol: string, detail: string) {
    add(id, name, 'Systems', detail, [protocol, 'Simulated'], undefined, protocol);
  }
  const roleNames: Record<string, string> = {
    Telecom: 'Subscriber',
    Retail: 'Customer',
    Banking: 'Cardholder',
    Healthcare: 'Patient',
    Insurance: 'Policyholder',
    Government: 'Resident',
    Manufacturing: 'Supervisor',
    Education: 'Student',
  };
  add(
    'person',
    sample ? roleNames[domain] : 'User',
    'People',
    'Information supplied with the request.',
    draft.requiredInfo,
    sample?.conversation[0],
  );
  const response = (label: string) =>
    add(
      'response',
      label,
      'Operations',
      'Message returned to the requester.',
      [draft.responseStyle],
      sample?.conversation.at(-1),
    );
  const agent = (index: number) => {
    const c = draft.capabilities[index];
    add('cap' + index, c.label, 'Agents', c.description, ['Example agent'], sample?.stages.flat()[index][2]);
  };
  const rule = (label: string) => add('rule', label, 'Governance', draft.guardrails.join(' '), ['Policy']);
  let owner = 'root';
  if (sample && domain !== 'Retail') {
    draft.capabilities.forEach((_, i) => agent(i));
    owner = 'cap0';
  }
  switch (sample?.domain) {
    case 'Telecom': {
      const names = ['get_subscriber_data', 'get_subscriber_stats', 'get_all_offers', 'offer_formator'];
      const outputs = ['Subscriber profile', 'Data consumption', 'Eligible offers', 'Formatted offer'];
      names.forEach((name, i) => {
        service('m' + i, name, 'MCP', outputs[i] + ' from the telecom tool preset.');
        send('cap' + i, 'm' + i, ['Mobile number', 'Line ID', 'Plan filters', 'Chosen offer'][i]);
      });
      send('person', 'cap0', 'Line + budget');
      send('m0', 'cap1', 'Verified line');
      send('m0', 'cap2', 'Customer tier');
      send('m1', 'cap3', 'Usage summary');
      send('m2', 'cap3', 'Offer list');
      rule('Consent required');
      send('rule', 'cap3', 'No activation');
      response('Recommendation');
      send('m3', 'response', 'Plan + price');
      break;
    }
    case 'Banking':
      send('person', 'cap0', 'Card reference');
      service(
        'ledger',
        'Card ledger',
        'API',
        'Look up a posted purchase using an authenticated transaction reference.',
      );
      send('cap0', 'ledger', 'Verified ID');
      send('ledger', 'cap1', 'Posted purchase');
      rule('Sensitive data filter');
      send('rule', 'cap0', 'Exclude PIN');
      send('cap1', 'cap2', 'Unrecognized');
      add(
        'pending',
        'Wait for posting',
        'Operations',
        'A pending transaction is not yet ready for a posted-payment dispute.',
      );
      send('cap1', 'pending', 'Still pending');
      add('case', 'Dispute draft', 'Records', 'Prepared for review. No claim has been filed.');
      send('cap2', 'case', 'Case details');
      response('Review request');
      send('case', 'response', 'Draft ID');
      break;
    case 'Healthcare':
      send('person', 'cap0', 'Patient ID');
      send('cap0', 'cap1', 'Preferred day');
      service(
        'calendar',
        'Clinic calendar',
        'API',
        'Read open appointments. Booking is a separate operation.',
      );
      send('cap1', 'calendar', 'Search date');
      send('calendar', 'cap2', 'Open slot');
      send('calendar', 'cap1', 'No slots · retry', true);
      rule('Privacy check');
      send('rule', 'cap2', 'Limit details');
      response('Confirm slot?');
      send('cap2', 'response', 'Proposed time');
      break;
    case 'Insurance':
      send('person', 'cap0', 'Policy + claim');
      service('claims', 'Claim record', 'API', 'Retrieve the claim and its evidence requirements.');
      service('docs', 'Document index', 'Database', 'Uploaded attachment metadata for the authorized claim.');
      send('cap0', 'claims', 'Policy match');
      send('cap0', 'docs', 'Claim ID');
      send('claims', 'cap1', 'Requirements');
      send('docs', 'cap1', 'Attachments');
      send('cap1', 'cap2', 'Missing files');
      rule('No approval promise');
      send('rule', 'cap2', 'Status only');
      response('Upload instructions');
      send('cap2', 'response', 'Invoice needed');
      break;
    case 'Government':
      send('person', 'cap0', 'Permit ID');
      service('registry', 'Permit register', 'API', 'Read the application and municipal checklist.');
      send('cap0', 'registry', 'Applicant ID');
      send('registry', 'cap1', 'Checklist');
      send('cap1', 'cap2', 'Incomplete');
      add('officer', 'Permit officer', 'People', 'An authorized officer reviews complete applications.');
      send('cap1', 'officer', 'Complete');
      rule('Approval authority');
      send('rule', 'officer', 'Officer only');
      response('Request site plan');
      send('cap2', 'response', 'Upload link');
      send('response', 'cap1', 'Resubmission', true);
      break;
    case 'Manufacturing':
      send('person', 'cap0', 'Batch + defect');
      send('cap0', 'cap1', 'Sample IDs');
      send('cap0', 'cap2', 'Line + time');
      service('qc', 'Inspection logs', 'Database', 'Sample results for the affected batch.');
      service('machine', 'Plant telemetry', 'API', 'Equipment events for the production window.');
      send('cap1', 'qc', 'Defect code');
      send('cap2', 'machine', 'Time range');
      send('qc', 'cap3', 'Failures');
      send('machine', 'cap3', 'Pressure dip');
      add('report', 'Evidence pack', 'Records', 'Correlated measurements, with no causal conclusion.');
      send('cap3', 'report', 'Findings');
      rule('Release authority');
      send('rule', 'response', 'Human decision');
      response('Supervisor review');
      send('report', 'response', 'Review ID');
      break;
    case 'Education':
      send('person', 'cap0', 'Learning goals');
      service('courses', 'Course catalog', 'Database', 'Course prerequisites and available sections.');
      send('cap0', 'courses', 'Topic');
      send('courses', 'cap1', 'Prerequisites');
      send('cap0', 'cap1', 'Experience');
      send('cap0', 'cap2', 'Availability');
      send('cap1', 'cap2', 'Eligible courses');
      rule('Enrollment consent');
      send('rule', 'cap2', 'Suggest only');
      response('Class suggestion');
      send('cap2', 'response', 'Section + time');
      break;
    case 'Retail':
      add(
        'root',
        draft.name,
        'Agents',
        draft.understanding,
        draft.capabilities.map((c) => c.label),
      );
      send('person', 'root', 'Order ID + email');
      rule('Ownership check');
      send('root', 'rule', 'Verify identity');
      add('stop', 'Withhold details', 'Operations', 'Ask for verification without disclosing order data.');
      send('rule', 'stop', 'Mismatch');
      service('orders', 'Order lookup', 'API', 'Fetch shipment status only after ownership verification.');
      send('rule', 'orders', 'Verified order');
      add(
        'tracking',
        'Shipment status',
        'Records',
        'Order status and delivery estimate returned to the same support agent.',
      );
      send('orders', 'tracking', 'Status + ETA');
      response('Delivery update');
      send('tracking', 'response', 'Explain status');
      break;
    default:
      add('root', draft.name || 'Agent', 'Agents', draft.understanding, [domain, draft.responseStyle]);
      send('person', 'root', 'Request');
      draft.guardrails.forEach((text, i) => {
        add('rule' + i, 'Policy ' + (i + 1), 'Governance', text);
        send('rule' + i, 'root', 'Constrains');
      });
      draft.capabilities.forEach((cap, i) => {
        add('cap' + i, cap.label, 'Operations', cap.description, ['Available capability']);
        send('root', 'cap' + i, 'Can invoke');
      });
      response('Agent reply');
      if (!draft.capabilities.length) send('root', 'response', 'Reply');
      draft.capabilities.forEach((cap, i) => {
        const ready = cap.tool && selected.has(cap.tool) && catalogue.some((t) => t.name === cap.tool);
        if (!ready) send('cap' + i, 'response', cap.tool ? 'Missing tool' : 'Result');
      });
  }
  const tools = new Set(selected);
  draft.capabilities.forEach((c) => {
    if (c.tool) tools.add(c.tool);
  });
  for (const name of tools) {
    const meta = catalogue.find((t) => t.name === name);
    const protocol =
      meta?.toolType === 'mcp'
        ? 'MCP'
        : meta?.toolType === 'tmf_api'
          ? 'TMF API'
          : meta?.toolType === 'standard'
            ? 'Standard tool'
            : 'Tool';
    const id = 'tool:' + name;
    const enabled = selected.has(name) && !!meta;
    add(
      id,
      name,
      'Systems',
      meta?.description || 'No connector details available.',
      [
        protocol,
        enabled ? 'Selected' : selected.has(name) ? 'Unavailable' : 'Not selected',
        ...(meta?.transportType ? [meta.transportType] : []),
      ],
      undefined,
      protocol,
    );
    let mapped = false;
    draft.capabilities.forEach((c, i) => {
      if (c.tool !== name) return;
      mapped = true;
      send('cap' + i, id, enabled ? 'Calls' : 'Needs tool');
    });
    if (!mapped) send(owner, id, enabled ? 'Available' : 'Unavailable');
    else if (enabled) send(id, 'response', 'Tool result');
  }
  return { nodes, edges };
}

// Longest dependency path determines the row. A return link never advances a row.
export function positions(graph: Graph) {
  const ranks = new Map<string, number>();
  const pending = new Set(graph.nodes.map((n) => n.id));
  while (pending.size) {
    const ready = Array.from(pending).filter(
      (id) => !graph.edges.some((e) => !e.feedback && e.target === id && pending.has(e.source)),
    );
    if (!ready.length) ready.push(pending.values().next().value!);
    for (const id of ready) {
      const incoming = graph.edges.filter((e) => !e.feedback && e.target === id && ranks.has(e.source));
      ranks.set(id, Math.max(0, ...incoming.map((e) => ranks.get(e.source)! + 1)));
      pending.delete(id);
    }
  }
  for (const n of graph.nodes) {
    const target = graph.edges.find((e) => e.source === n.id);
    if (n.kind === 'Governance' && target && ranks.get(n.id) === 0)
      ranks.set(n.id, Math.max(0, ranks.get(target.target)! - 1));
  }
  const rows = Array.from({ length: Math.max(...ranks.values()) + 1 }, () => [] as string[]);
  for (const n of graph.nodes) rows[ranks.get(n.id)!].push(n.id);
  const points = graph.nodes.map((n) => {
    const row = ranks.get(n.id)!;
    return { x: (rows[row].indexOf(n.id) - (rows[row].length - 1) / 2) * 246, y: row * 138 + 58 };
  });
  return {
    points,
    width: Math.max(550, Math.max(...rows.map((r) => r.length)) * 246 + 120),
    height: rows.length * 138 + 20,
  };
}
