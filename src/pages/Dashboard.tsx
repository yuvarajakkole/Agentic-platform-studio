import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bot, Plus, MessageSquare, MessagesSquare, Activity, Zap, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import AppLayout from '@/components/AppLayout';
import StatCard from '@/components/StatCard';
import { useAgentStore } from '@/stores/agentStore';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import {
  fetchPlatformStats,
  fetchHealth,
  type PlatformStats,
  type HealthReport,
} from '@/lib/persistenceApi';
import { fetchAllTools } from '@/config/defaultTools';

const Dashboard = () => {
  const navigate = useNavigate();
  const { agents, fetchAgentsFromDB } = useAgentStore();
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [health, setHealth] = useState<HealthReport | null>(null);
  const [toolCount, setToolCount] = useState<number | null>(null);

  const activeAgents = agents.filter(a => a.status === 'active').length;

  useEffect(() => {
    // Each of these is allowed to fail on its own. A dashboard that renders
    // three real figures and one dash is more use than one that renders
    // nothing because a single call timed out.
    void fetchPlatformStats().then(setStats).catch(() => setStats(null));
    void fetchHealth().then(setHealth).catch(() => setHealth(null));
    void fetchAllTools()
      .then(({ tools }) => setToolCount(tools.length))
      .catch(() => setToolCount(null));
    // The agent list only synced when you visited the Agents page, so landing
    // on the dashboard first showed "Active Agents 0" and an empty Recent
    // list however many agents existed.
    void fetchAgentsFromDB();
  }, [fetchAgentsFromDB]);

  const recentAgents = [...agents]
    .filter(a => !Number.isNaN(new Date(a.updatedAt).getTime()))
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 4);

  /** A figure we could not read is shown as unknown, never as zero. */
  const show = (value: number | null | undefined) =>
    value === null || value === undefined ? '—' : value.toLocaleString();

  const systemHealth = [
    {
      label: 'Agent runtime',
      status: health ? (health.vizuallib ? 'Loaded' : 'Unavailable') : '—',
      ok: health?.vizuallib === true,
    },
    {
      label: 'Database',
      status: health ? (health.mongodb ? 'Connected' : 'Disconnected') : '—',
      ok: health?.mongodb === true,
    },
    {
      label: 'Tool catalogue',
      status: toolCount === null ? 'Unreachable' : `${toolCount} tools`,
      ok: toolCount !== null && toolCount > 0,
    },
    {
      label: 'Connected servers',
      status: stats ? String(stats.connectors) : '—',
      ok: stats !== null,
    },
  ];

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="page-header">Dashboard</h1>
            <p className="page-subtitle">Overview of your Agentic Studio</p>
          </div>
          <Button
            onClick={() => navigate('/agents/new')}
            className="bg-primary hover:bg-primary/90 text-primary-foreground shadow-glow"
          >
            <Plus className="w-5 h-5 mr-2" />
            Build New Agent
          </Button>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {/* No `change` on any of these: a trend needs history to compare
              against and nothing records any, so every one of them would be a
              number we made up. */}
          <StatCard
            title="Active Agents"
            value={activeAgents}
            icon={<Users className="w-6 h-6" />}
          />
          <StatCard
            title="Live Connections"
            value={show(toolCount)}
            icon={<Zap className="w-6 h-6" />}
          />
          <StatCard
            title="Conversations"
            value={show(stats?.conversations)}
            icon={<MessageSquare className="w-6 h-6" />}
          />
          {/* Was "Success Rate 94.2%". Nothing in the system records whether a
              run succeeded, so there is no rate to report. Messages are
              countable, so that is what this tile shows instead. */}
          <StatCard
            title="Messages"
            value={show(stats?.messages)}
            icon={<MessagesSquare className="w-6 h-6" />}
          />
        </div>

        {/* Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Recent Agents */}
          <div className="lg:col-span-2 bg-card rounded-xl border border-border/50 p-5">
            <div className="flex items-center gap-2 mb-5">
              <Users className="w-4 h-4 text-primary" />
              <h2 className="text-lg font-semibold text-foreground">Recent AI Workforce</h2>
            </div>
            <div className="space-y-4">
              {recentAgents.map((agent) => (
                <Link
                  key={agent.id}
                  to={`/agents/${agent.id}`}
                  className="flex items-center justify-between p-4 rounded-lg border border-border/50 hover:border-primary/30 hover:bg-secondary/30 transition-all group"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
                      <Bot className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-medium text-foreground">{agent.name}</p>
                        <span className={cn(
                          "px-2 py-0.5 text-xs rounded-full font-medium",
                          agent.status === 'active' 
                            ? "bg-success/10 text-success" 
                            : agent.status === 'draft'
                            ? "bg-warning/10 text-warning"
                            : "bg-muted text-muted-foreground"
                        )}>
                          {agent.status}
                        </span>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {agent.conversations} sessions
                      </p>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {format(new Date(agent.updatedAt), 'MMM d, yyyy')}
                  </p>
                </Link>
              ))}
            </div>
          </div>

          {/* System Health */}
          <div className="bg-card rounded-xl border border-border/50 p-5">
            <div className="flex items-center gap-2 mb-5">
              <Activity className="w-4 h-4 text-primary" />
              <h2 className="text-lg font-semibold text-foreground">System Health</h2>
            </div>
            <div className="space-y-4">
              {systemHealth.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between">
                  <p className="text-muted-foreground">{item.label}</p>
                  {/* Colour follows the actual state. Hardcoded green would
                      render "Disconnected" as though it were good news. */}
                  <span className={cn(
                    "px-3 py-1 text-xs rounded-full font-medium",
                    item.ok ? "bg-success/10 text-success" : "bg-warning/10 text-warning"
                  )}>
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

    </AppLayout>
  );
};

export default Dashboard;
