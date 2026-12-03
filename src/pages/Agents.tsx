import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search, MoreVertical, Edit, Trash2, ExternalLink, Users, Loader2, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import AppLayout from '@/components/AppLayout';
import { useAgentStore } from '@/stores/agentStore';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { toast } from 'sonner';

/**
 * A date that cannot be parsed must not take the page down.
 *
 * `format` throws RangeError on an invalid Date, and this runs inside the list
 * render -- so one agent with a missing or malformed `updatedAt` blanked the
 * entire AI Workforce screen, every other agent with it. Agents written by
 * older code paths do not all carry one.
 */
const formatUpdated = (value?: string): string => {
  if (!value) return 'date unknown';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'date unknown' : format(date, 'yyyy-MM-dd');
};

const Agents = () => {
  const navigate = useNavigate();
  const { agents, deleteAgent, fetchAgentsFromDB, isLoading } = useAgentStore();
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    fetchAgentsFromDB();
  }, [fetchAgentsFromDB]);

  const filteredAgents = agents.filter(
    (agent) =>
      agent.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      agent.domain.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleDelete = async (id: string, name: string) => {
    try {
      await deleteAgent(id);
      toast.success(`${name} deleted.`);
    } catch (e) {
      // Saying "deleted" and then watching it reappear on the next sync is
      // worse than saying it failed.
      toast.error(e instanceof Error ? e.message : `Could not delete ${name}.`);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="page-header">AI Workforce</h1>
            <p className="page-subtitle">Build multi-agent systems where specialists collaborate on complex enterprise workflows</p>
          </div>
          <Button
            onClick={() => navigate('/agents/new')}
            className="bg-primary hover:bg-primary/90 text-primary-foreground shadow-glow"
          >
            <Plus className="w-5 h-5 mr-2" />
            Build New Agent
          </Button>
        </div>

        {/* Search */}
        <div className="bg-card rounded-xl border border-border/50 p-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
            <Input
              placeholder="Search your workforce..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-11 bg-secondary/50 border-border focus:border-primary"
            />
          </div>
        </div>

        {/* Agents List */}
        <div className="space-y-4">
          {isLoading ? (
            <div className="bg-card rounded-xl border border-border/50 p-8 text-center">
              <Loader2 className="w-12 h-12 text-primary animate-spin mx-auto mb-4" />
              <p className="text-lg font-medium text-foreground">Syncing with database...</p>
              <p className="text-muted-foreground">Please wait while we fetch your workforce.</p>
            </div>
          ) : filteredAgents.length === 0 ? (
            <div className="bg-card rounded-xl border border-border/50 p-8 text-center">
              <Users className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
              <p className="text-lg font-medium text-foreground mb-2">No workforce yet</p>
              <p className="text-muted-foreground mb-6">
                {searchQuery ? 'Try a different search term' : 'Get started by building your first AI workforce'}
              </p>
              {!searchQuery && (
                <Button
                  onClick={() => navigate('/agents/new')}
                  className="bg-primary hover:bg-primary/90 text-primary-foreground"
                >
                  <Plus className="w-5 h-5 mr-2" />
                  Build New Agent
                </Button>
              )}
            </div>
          ) : (
            filteredAgents.map((agent) => (
              <div
                key={agent.id}
                className="agent-card flex items-center justify-between group"
              >
                <Link to={`/agents/${agent.id}`} className="flex items-center gap-4 flex-1">
                  <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
                    <Users className="w-6 h-6 text-primary" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-3">
                      <h3 className="font-semibold text-foreground group-hover:text-primary transition-colors">
                        {agent.name}
                      </h3>
                      <ExternalLink className="w-4 h-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                      <span className={cn(
                        "px-2.5 py-0.5 text-xs rounded-full font-medium",
                        agent.status === 'active' 
                          ? "bg-success/10 text-success" 
                          : agent.status === 'draft'
                          ? "bg-warning/10 text-warning"
                          : "bg-muted text-muted-foreground"
                      )}>
                        {agent.status.charAt(0).toUpperCase() + agent.status.slice(1)}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">
                      {agent.capabilities?.length ?? 0} capabilities • {agent.toolsRegistry?.length ?? 0} system connectors • Updated {formatUpdated(agent.updatedAt)}
                    </p>
                  </div>
                </Link>
                
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground">
                      <MoreVertical className="w-5 h-5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="bg-card border-border">
                    <DropdownMenuItem asChild>
                      <Link to={`/agents/${agent.id}`} className="flex items-center gap-2 cursor-pointer">
                        <Edit className="w-4 h-4" />
                        Edit
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link to={`/agents/${agent.id}/chat`} className="flex items-center gap-2 cursor-pointer">
                        <MessageCircle className="w-4 h-4" />
                        Chat
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      className="text-destructive focus:text-destructive cursor-pointer"
                      onClick={() => handleDelete(agent.id, agent.name)}
                    >
                      <Trash2 className="w-4 h-4 mr-2" />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ))
          )}
        </div>
      </div>

    </AppLayout>
  );
};

export default Agents;
