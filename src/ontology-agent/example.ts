import type { AgentDraft } from '../lib/agentDraftApi';

export const DEMO_PROMPT =
  'Build a customer support agent that tracks orders, answers delivery questions, and asks for an order ID and email before looking up an order. It must never reveal another customer’s information.';

export const DEMO_DRAFT: AgentDraft = {
  understanding:
    'Helps customers check order status and delivery details, while protecting each customer’s account information.',
  name: 'Order Support Assistant',
  capabilities: [
    {
      label: 'Track an order',
      description: 'Find the current order status and estimated delivery date.',
      tool: null,
    },
    {
      label: 'Answer delivery questions',
      description: 'Explain shipping progress and the next expected delivery step.',
      tool: null,
    },
  ],
  requiredInfo: ['Order ID', 'Email address'],
  guardrails: ['Never reveal another customer’s order or personal information.'],
  responseStyle: 'Friendly',
  droppedTools: [],
};

type Step = [role: string, task: string, output: string];
export interface Scenario {
  domain: string;
  prompt: string;
  draft: AgentDraft;
  stages: Step[][];
  conversation: string[];
}

function scenario(
  domain: string,
  name: string,
  prompt: string,
  requiredInfo: string[],
  rule: string,
  stages: Step[][],
  conversation: string[],
): Scenario {
  return {
    domain,
    prompt,
    stages,
    conversation,
    draft: {
      name,
      understanding: prompt,
      requiredInfo,
      guardrails: [rule],
      responseStyle: 'Professional',
      droppedTools: [],
      capabilities: stages.flat().map(([label, description]) => ({ label, description, tool: null })),
    },
  };
}

export const scenarios: Scenario[] = [
  scenario(
    'Telecom',
    'Subscriber care & offers',
    'Build a customer care team that verifies a subscriber, checks data usage and eligible offers in parallel, then recommends a plan without activating it.',
    ['Mobile number', 'Monthly budget'],
    'Require explicit approval before assigning an offer.',
    [
      [
        [
          'Subscriber verification',
          'Look up the subscriber after authentication.',
          'Verified · prepaid line',
        ],
      ],
      [
        ['Usage analysis', 'Summarize recent data usage.', '18 GB used this month'],
        ['Offer matching', 'Find available plans within budget.', '20 GB · ₹299 per month'],
      ],
      [['Plan advisor', 'Explain the offer and request confirmation.', 'Recommendation ready · no changes']],
    ],
    [
      'I use about 18 GB. Can I get a plan under ₹350?',
      'After verifying your line, I found a 20 GB plan for ₹299 per month. Your current plan is unchanged. Would you like to review the terms?',
    ],
  ),
  scenario(
    'Banking',
    'Card dispute resolution',
    'Build a banking team to verify a customer, check a payment card transaction and prepare a dispute for review.',
    ['Card last four', 'Transaction ID'],
    'Never collect a PIN or full card number.',
    [
      [['Identity check', 'Confirm a verified customer session.', 'Verified customer']],
      [['Transaction review', 'Match the transaction to the payment card.', 'TX-63 · posted purchase']],
      [['Dispute intake', 'Prepare a dispute for human review.', 'Draft D-21']],
    ],
    [
      'I do not recognize TX-63 on card ending 1234.',
      'The purchase has posted. Dispute D-21 is ready for your review. It has not been submitted.',
    ],
  ),
  scenario(
    'Healthcare',
    'Appointment coordination',
    'Build a scheduling team to verify a patient, find an available appointment and request confirmation before booking.',
    ['Patient ID', 'Preferred day'],
    'Keep clinical records private and never provide a diagnosis.',
    [
      [['Patient intake', 'Check the verified patient profile.', 'Profile matched']],
      [['Availability search', 'Find an open clinic slot.', 'Friday · 10 am']],
      [['Booking assistant', 'Request confirmation for the appointment.', 'Awaiting approval']],
    ],
    [
      'Can I see someone on Friday?',
      'The clinic has a Friday opening at 10 am. Would you like me to book it?',
    ],
  ),
  scenario(
    'Insurance',
    'Claim status desk',
    'Create a team to verify a policyholder, check a claim and explain missing documents.',
    ['Policy ID', 'Claim ID'],
    'Never promise claim approval.',
    [
      [['Policy check', 'Confirm policy ownership.', 'Policy verified']],
      [['Evidence review', 'Check claim attachments.', 'Invoice missing']],
      [['Claim support', 'Explain the next step.', 'Waiting for invoice']],
    ],
    [
      'What is holding up claim C-73?',
      'Claim C-73 is awaiting an itemized invoice. Please upload it through the secure claims portal.',
    ],
  ),
  scenario(
    'Government',
    'Permit application tracking',
    'Build a resident service team to check a permit application, identify missing documents and explain the next step.',
    ['Application ID', 'Municipality'],
    'Only authorized officers can approve permits.',
    [
      [['Resident verification', 'Match the applicant to the permit.', 'Applicant verified']],
      [['Document check', 'Review required documents.', 'Site plan missing']],
      [['Permit guidance', 'Explain submission options.', 'Awaiting site plan']],
    ],
    [
      'Why is permit P-18 pending?',
      'Please attach the site plan to P-18 in the resident portal. An officer will review the completed application.',
    ],
  ),
  scenario(
    'Manufacturing',
    'Quality investigation',
    'Create a quality team to trace a failed batch, compare inspection results with maintenance logs and prepare a supervisor review.',
    ['Batch number', 'Defect code'],
    'Only a supervisor may release a batch.',
    [
      [['Batch tracing', 'Identify the station and production window.', 'Batch B42 · line 3']],
      [
        ['Quality inspection', 'Summarize failed samples.', '6 of 40 seals failed'],
        ['Maintenance review', 'Check the station log for anomalies.', 'Pressure dip at 10:12'],
      ],
      [
        [
          'Review coordinator',
          'Prepare an evidence summary without assigning a cause.',
          'Review Q-42 · release pending',
        ],
      ],
    ],
    [
      'Investigate B42 for seal defect S2.',
      'Six of 40 seals failed on line 3. A pressure dip at 10:12 needs investigation. Review Q-42 is ready for the supervisor. The cause is unconfirmed.',
    ],
  ),
  scenario(
    'Education',
    'Course matching',
    'Build an admissions team that captures learning goals, checks course prerequisites and suggests an eligible evening class.',
    ['Learning goal', 'Experience', 'Availability'],
    'Never enroll a student without confirmation.',
    [
      [['Student intake', 'Collect preferences and experience.', 'Beginner · Python · evenings']],
      [['Eligibility review', 'Filter the catalog by prerequisites.', 'Eligible for Python Foundations']],
      [['Schedule advisor', 'Match eligible classes to available times.', 'Tuesday · 18:30 · section A']],
    ],
    [
      'I am new to Python and free on Tuesday evenings.',
      'Python Foundations, section A, meets Tuesdays at 6:30 pm and requires no prior experience. Would you like to review enrollment details?',
    ],
  ),
  {
    domain: 'Retail',
    prompt: DEMO_PROMPT,
    draft: DEMO_DRAFT,
    stages: [],
    conversation: [
      'Where is my order?',
      'Please share your order ID and the email used at checkout.',
      'ORD-2048 · sam@example.com',
      'Your order ORD-2048 is out for delivery. Expect it today by 6 pm.',
    ],
  },
];
