import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, Lock, Sparkles, Shield, Brain, Truck, Building2, Layers } from 'lucide-react';
import { Button } from '@/components/ui/button';
import AppLayout from '@/components/AppLayout';
import { cn } from '@/lib/utils';

interface DomainOption {
  id: string;
  name: string;
  description: string;
  agents: string[];
  stats: string;
  available: boolean;
  recommended?: boolean;
  availableDate?: string;
  icon: React.ReactNode;
}

const domains: DomainOption[] = [
  {
    id: 'Telecom',
    name: 'Telecom Ontology',
    description: 'BSS/OSS-native agent architecture with TM Forum-aligned roles, PII guardrails, and live BSS system integration.',
    agents: ['BSS Orchestration Brain', 'Telco Router & Intent Classifier', 'Security & PII Sentinel ×4', 'Collector & Context Enricher', 'BSS Domain Investigator', 'Business Logic Synthesiser', 'Guard Rail', 'Policy Control', 'Capability Gateway (Read/Write)'],
    stats: '14 agents · 7 BSS system connectors · 4 security layers',
    available: true,
    recommended: true,
    icon: <Sparkles className="w-6 h-6" />,
  },
  {
    id: 'financial',
    name: 'Financial Services',
    description: 'Compliance-first agent architecture with AML guardrails, transaction validation, and core banking integration.',
    agents: ['Fraud Detection Agent', 'Compliance Sentinel', 'AML Enforcer', 'Compliance Recorder', 'Judge (HIL)', 'Audit Trail Engine'],
    stats: '11 agents · 5 banking connectors · 4 security layers',
    available: false,
    availableDate: 'Q3 2026',
    icon: <Shield className="w-6 h-6" />,
  },
  {
    id: 'healthcare',
    name: 'Healthcare Ontology',
    description: 'HIPAA-compliant architecture with patient data guardrails, clinical workflow agents, and EHR integration.',
    agents: ['Clinical Triage Agent', 'PHI Sentinel', 'Clinical Validator', 'Diagnosis Synthesiser'],
    stats: '3 compliance layers',
    available: false,
    availableDate: 'Q4 2026',
    icon: <Brain className="w-6 h-6" />,
  },
  {
    id: 'logistics',
    name: 'Logistics Ontology',
    description: 'Supply chain-native agent architecture with route optimisation, inventory agents, and carrier API integration.',
    agents: ['Route Optimiser', 'Inventory Tracker', 'SLA Enforcer'],
    stats: 'Available',
    available: false,
    icon: <Truck className="w-6 h-6" />,
  },
  {
    id: 'enterprise',
    name: 'Enterprise Custom',
    description: 'Upload your own domain model, agent roles, and system schemas. Platform adapts naming and connections to your architecture.',
    agents: ['Start from Blank Canvas'],
    stats: 'Build from scratch',
    available: false,
    icon: <Building2 className="w-6 h-6" />,
  },
];

const DomainSelection = () => {
  const navigate = useNavigate();

  const handleSelect = (domain: DomainOption) => {
    if (!domain.available) return;
    navigate(`/agents/new-advanced?domain=${domain.id}`);
  };

  return (
    <AppLayout>
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex items-center gap-4">
          <button
            onClick={() => navigate('/agents')}
            className="p-2 rounded-lg hover:bg-secondary transition-colors"
          >
            <ArrowLeft className="w-5 h-5 text-muted-foreground" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Choose Your Domain Architecture</h1>
            <p className="text-muted-foreground">
              Each blueprint pre-configures your agent roster, naming conventions, security layers, and system connections for your industry.
            </p>
          </div>
        </div>

        {/* Stepper */}
        <div className="flex items-center justify-center gap-2 text-sm">
          <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 text-primary font-medium">
            <Layers className="w-4 h-4" />
            <span>Domain Architecture</span>
          </div>
          <div className="w-8 h-0.5 bg-border" />
          <span className="text-muted-foreground">Team Identity</span>
          <div className="w-8 h-0.5 bg-border" />
          <span className="text-muted-foreground">Agent Roster</span>
          <div className="w-8 h-0.5 bg-border" />
          <span className="text-muted-foreground">Live Connections</span>
          <div className="w-8 h-0.5 bg-border" />
          <span className="text-muted-foreground">Launch Team</span>
        </div>

        {/* Domain Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {domains.map((domain) => (
            <button
              key={domain.id}
              onClick={() => handleSelect(domain)}
              disabled={!domain.available}
              className={cn(
                "relative text-left p-6 rounded-xl border-2 transition-all duration-300",
                domain.available
                  ? "bg-card hover:border-primary/50 hover:shadow-lg hover:shadow-primary/10 cursor-pointer border-border"
                  : "bg-muted/30 border-border/30 cursor-not-allowed opacity-60"
              )}
            >
              {/* Badges */}
              <div className="flex items-center justify-between mb-4">
                <div className={cn(
                  "p-2 rounded-lg",
                  domain.available ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                )}>
                  {domain.icon}
                </div>
                {domain.recommended && (
                  <span className="px-3 py-1 text-xs font-semibold rounded-full bg-primary/10 text-primary border border-primary/30">
                    RECOMMENDED
                  </span>
                )}
                {!domain.available && (
                  <span className="flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded-full bg-muted text-muted-foreground">
                    <Lock className="w-3 h-3" />
                     TESTING PHASE
                  </span>
                )}
              </div>

              <h3 className={cn(
                "text-lg font-bold mb-2",
                domain.available ? "text-foreground" : "text-muted-foreground"
              )}>
                {domain.name}
              </h3>

              <p className={cn(
                "text-sm mb-4 leading-relaxed",
                domain.available ? "text-muted-foreground" : "text-muted-foreground/70"
              )}>
                {domain.description}
              </p>

              {/* Agent List */}
              <div className="space-y-1.5 mb-4">
                {domain.agents.slice(0, 5).map((agent, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs">
                    <div className={cn(
                      "w-1.5 h-1.5 rounded-full",
                      domain.available ? "bg-primary" : "bg-muted-foreground/30"
                    )} />
                    <span className={domain.available ? "text-foreground/80" : "text-muted-foreground/50"}>
                      {agent}
                    </span>
                  </div>
                ))}
                {domain.agents.length > 5 && (
                  <p className="text-xs text-muted-foreground/50 pl-3.5">
                    +{domain.agents.length - 5} more agents
                  </p>
                )}
              </div>

              {/* Footer */}
              <div className="pt-3 border-t border-border/50">
                <p className={cn(
                  "text-xs font-medium",
                  domain.available ? "text-primary" : "text-muted-foreground/50"
                )}>
                  {domain.stats}
                </p>
                {domain.availableDate && (
                  <p className="text-xs text-muted-foreground/50 mt-1">
                    Available {domain.availableDate}
                  </p>
                )}
              </div>

              {/* Selected state */}
              {domain.available && (
                <div className="mt-4">
                  <Button className="w-full bg-primary hover:bg-primary/90 text-primary-foreground">
                    <Check className="w-4 h-4 mr-2" />
                    Use {domain.name}
                  </Button>
                </div>
              )}
            </button>
          ))}
        </div>

        {/* Blank Canvas Option */}
        <div className="text-center py-6 border-t border-border/50">
          <p className="text-sm text-muted-foreground mb-3">
            Want to start from scratch? Begin with an empty canvas and build your agent architecture using the palette.
          </p>
          <Button variant="outline" disabled className="border-border text-muted-foreground opacity-50">
            <Layers className="w-4 h-4 mr-2" />
            Start Blank Canvas (Available)
          </Button>
        </div>
      </div>
    </AppLayout>
  );
};

export default DomainSelection;
