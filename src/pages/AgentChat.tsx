import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import AppLayout from '@/components/AppLayout';
import AgentChatShell from '@/components/agent-chat/AgentChatShell';
import { useAgentStore } from '@/stores/agentStore';
import { getAgentDocuments } from '@/lib/persistenceApi';

interface ChatAgentInfo {
  name: string;
  domain: string;
  persona: string;
}

/**
 * The agent console, reached from the kebab menu on the agents list.
 *
 * This page is only responsible for identifying the agent; everything about the
 * conversation lives in AgentChatShell. It opts out of AppLayout's padding so
 * the three panes can claim the full viewport — the layout is fixed-height and
 * scrolls internally, which the default padded, page-scrolling container cannot
 * accommodate.
 */
const AgentChat = () => {
  const { agentId } = useParams<{ agentId: string }>();
  const getAgent = useAgentStore((s) => s.getAgent);

  const [agentInfo, setAgentInfo] = useState<ChatAgentInfo | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!agentId) return;

    // The store is populated whenever the agent has been opened in this session,
    // which is the common route here — so try it before a round trip.
    const local = getAgent(agentId);
    if (local) {
      setAgentInfo({ name: local.name, domain: local.domain, persona: local.persona });
      setLoading(false);
      return;
    }

    const fetchFromDB = async () => {
      try {
        const data = await getAgentDocuments(agentId);
        const pj = data.platformJson;
        setAgentInfo({
          name: pj?.name || data.agentName || 'Agent',
          domain: pj?.domain || data.domain || '',
          persona: pj?.persona || '',
        });
      } catch {
        toast.error('Could not load agent details');
      } finally {
        setLoading(false);
      }
    };

    void fetchFromDB();
  }, [agentId, getAgent]);

  if (loading) {
    return (
      <AppLayout>
        <div className="flex h-[60vh] items-center justify-center gap-2 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          Loading agent...
        </div>
      </AppLayout>
    );
  }

  if (!agentId || !agentInfo) {
    return (
      <AppLayout>
        <div className="flex h-[60vh] flex-col items-center justify-center gap-1">
          <p className="text-lg font-medium text-foreground">Agent not found</p>
          <p className="text-sm text-muted-foreground">
            It may have been deleted, or never saved in the Studio.
          </p>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout fillViewport contentClassName="p-0">
      <AgentChatShell
        agentId={agentId}
        agentName={agentInfo.name}
        agentDescription={agentInfo.persona}
        agentDomain={agentInfo.domain}
      />
    </AppLayout>
  );
};

export default AgentChat;
