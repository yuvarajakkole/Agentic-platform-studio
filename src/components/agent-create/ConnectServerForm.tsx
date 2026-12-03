import { useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { saveConnector } from '@/lib/connectorsApi';
/** What the server speaks. Not the same axis as a tool's type. */
const TRANSPORTS = [
  { value: 'sse', label: 'SSE' },
  { value: 'streamable-http', label: 'Streamable HTTP' },
] as const;

type Transport = (typeof TRANSPORTS)[number]['value'];

interface ConnectServerFormProps {
  /** Called once the server answered and its tools were stored. */
  onConnected: (toolCount: number, name: string) => void;
  /** Rendered inline in a picker, or as a block on the Tools page. */
  compact?: boolean;
}

/**
 * Connect an MCP server from wherever you happen to be.
 *
 * This exists so adding a connector does not mean leaving a half-finished
 * workforce to visit another page. The server is contacted before anything is
 * stored, so "connected" here means a real handshake and a real tool count —
 * and the failure case says which part failed rather than silently accepting
 * a row, which is what the old Add Connector did.
 */
const ConnectServerForm = ({ onConnected, compact = false }: ConnectServerFormProps) => {
  const [open, setOpen] = useState(!compact);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [transportType, setTransportType] = useState<Transport>('sse');
  const [busy, setBusy] = useState(false);

  const connect = async () => {
    if (!url.trim()) {
      toast.error('Enter the server URL.');
      return;
    }
    setBusy(true);
    try {
      const { connector, tools } = await saveConnector({
        name: name.trim() || url.trim(),
        url: url.trim(),
        transportType,
      });
      toast.success(
        tools.length
          ? `${connector.name} connected — ${tools.length} tool${tools.length === 1 ? '' : 's'} added.`
          : `${connector.name} connected, but it exposes no tools.`
      );
      setName('');
      setUrl('');
      if (compact) setOpen(false);
      onConnected(tools.length, connector.name);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not reach that server.');
    } finally {
      setBusy(false);
    }
  };

  if (compact && !open) {
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="w-full gap-1.5 border-dashed text-xs"
      >
        <Plus className="h-3.5 w-3.5" />
        Connect a server
      </Button>
    );
  }

  return (
    <div className="rounded-lg border border-primary/40 bg-primary/5 p-3.5">
      <div className="mb-2.5 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-foreground">Connect a server</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            We read its tool list on connect — you don't list tools by hand.
          </p>
        </div>
        {compact && (
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Cancel connecting a server"
            className="shrink-0 rounded p-1 text-muted-foreground transition-colors hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name"
          aria-label="Connector name"
          className="h-8 text-xs"
        />
        <Input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void connect()}
          placeholder="http://host:8004/sse"
          aria-label="Server URL"
          className="h-8 text-xs sm:col-span-2"
        />
      </div>

      <div className="mt-2 flex items-center gap-2">
        <select
          value={transportType}
          onChange={(e) => setTransportType(e.target.value as Transport)}
          aria-label="Transport"
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        >
          {TRANSPORTS.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
        <Button size="sm" onClick={connect} disabled={busy} className="h-8 gap-1.5 text-xs">
          {busy && <Loader2 className="h-3 w-3 animate-spin" />}
          {busy ? 'Connecting…' : 'Connect'}
        </Button>
      </div>
    </div>
  );
};

export default ConnectServerForm;
