import { Globe, MessageCircle, Phone, Send, type LucideIcon } from 'lucide-react';

/**
 * Where an agent can be put to work, and what setting each channel up involves.
 *
 * This used to live inside the old wizard (AgentConfig), which meant the new
 * create flow quietly shipped three channels while the old one had four —
 * Telegram existed in the type list and nowhere on screen. One definition, read
 * by both, so a channel cannot go missing from one screen again.
 *
 * `available` is the honest bit: only the web widget is actually served today.
 * The rest are shown because the screen has to communicate where this ends up,
 * and their field lists are real enough to be recognised by anyone who has set
 * one up — but nothing is persisted from them yet, so the panel says so.
 */
export interface DeploymentChannel {
  /** Stable key. */
  id: string;
  /** What gets stored on the agent as `deploymentType`. */
  label: string;
  /** One line: what the channel is. */
  blurb: string;
  /** One line: what deploying there actually gets you. */
  detail: string;
  icon: LucideIcon;
  /** Whether the platform can serve this channel today. */
  available: boolean;
  fields: { label: string; placeholder: string; type?: string }[];
}

export const DEPLOYMENT_CHANNELS: DeploymentChannel[] = [
  {
    id: 'web_widget',
    label: 'Web Widget',
    blurb: 'Embed as a chat widget on your website',
    detail: 'Drop-in script tag, themed to your brand, with session handoff to live agents.',
    icon: Globe,
    available: true,
    fields: [
      { label: 'Widget Position', placeholder: 'bottom-right' },
      { label: 'Primary Color (Hex)', placeholder: '#4F46E5' },
      { label: 'Welcome Message', placeholder: 'Hello! How can I assist you today?' },
      { label: 'Embed Script URL', placeholder: 'https://cdn.yourplatform.com/widget.js' },
      { label: 'Allowed Domains', placeholder: 'https://yoursite.com, https://app.yoursite.com' },
      { label: 'Max Conversation History', placeholder: '50' },
    ],
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp Business',
    blurb: 'Serve customers on the WhatsApp Business API',
    detail: 'Template messages, media handling and 24-hour session window management.',
    icon: MessageCircle,
    available: false,
    fields: [
      { label: 'WhatsApp Business Account ID', placeholder: 'WABA-XXXXXXXXXXXX' },
      { label: 'Phone Number ID', placeholder: '+1 (555) 000-0000' },
      { label: 'Webhook Verify Token', placeholder: 'auto-generated-verify-token' },
      { label: 'Message Template Namespace', placeholder: 'your_namespace' },
      { label: 'Fallback Phone Number', placeholder: '+1 (555) 999-9999' },
    ],
  },
  {
    id: 'voice_ai',
    label: 'Conversational Voice AI',
    blurb: 'Voice-based conversational agent',
    detail: 'Low-latency speech-to-speech with barge-in, IVR fallback and call transfer.',
    icon: Phone,
    available: false,
    fields: [
      { label: 'Voice Provider', placeholder: 'Google Cloud TTS / ElevenLabs' },
      { label: 'Voice ID / Model', placeholder: 'en-US-Neural2-F' },
      { label: 'Speech Rate', placeholder: '1.0' },
      { label: 'STT Provider', placeholder: 'OpenAI Whisper' },
      { label: 'Silence Timeout (ms)', placeholder: '3000' },
      { label: 'Barge-in Enabled', placeholder: 'Yes' },
    ],
  },
  {
    id: 'telegram',
    label: 'Telegram Bot',
    blurb: 'Deploy as a Telegram bot',
    detail: 'Bot API webhook, inline keyboards and rich attachment support.',
    icon: Send,
    available: false,
    fields: [
      { label: 'Bot Token', placeholder: '7XXXXXXXXX:AAH...' },
      { label: 'Bot Username', placeholder: '@YourAgentBot' },
      { label: 'Webhook URL', placeholder: 'https://api.yourplatform.com/telegram/webhook' },
      { label: 'Allowed Chat Types', placeholder: 'private, group' },
      { label: 'Command Prefix', placeholder: '/' },
    ],
  },
];

/** Agents store the label, so that is what a lookup has to accept. */
export const findChannel = (label: string): DeploymentChannel | undefined =>
  DEPLOYMENT_CHANNELS.find((c) => c.label === label);
