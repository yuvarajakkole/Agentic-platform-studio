import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ArrowRight, Users, Zap, Shield, BarChart3 } from 'lucide-react';
import logoMark from '@/assets/logo-mark.png';

const Landing = () => {
  const navigate = useNavigate();

  const features = [
    { icon: Users, title: 'AI Workforce', desc: 'Multi-agent orchestration for complex enterprise workflows' },
    { icon: Zap, title: 'Visual Flow Builder', desc: 'Design agent pipelines with an intuitive visual editor' },
    { icon: Shield, title: 'Guardrails & Security', desc: 'Enterprise-grade policy enforcement and audit trails' },
    { icon: BarChart3, title: 'Real-time Analytics', desc: 'Monitor performance, sessions, and agent health' },
  ];

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Nav */}
      <nav className="border-b border-border/50 bg-background/95 backdrop-blur-sm sticky top-0 z-50">
        <div className="container mx-auto px-6 flex items-center justify-between h-16">
          <div className="flex items-center gap-3">
            <div className="h-9 flex items-center">
              <img src={logoMark} alt="Agentic Studio" className="h-8 w-auto object-contain" />
            </div>
            <span className="font-bold text-foreground">Agentic <span className="text-primary">Studio</span></span>
          </div>
          <Button onClick={() => navigate('/login')} size="sm" className="gap-2">
            Launch Console <ArrowRight className="w-4 h-4" />
          </Button>
        </div>
      </nav>

      {/* Hero */}
      <main className="flex-1 flex flex-col items-center justify-center relative px-6 py-20">
        {/* Background */}
        <div className="absolute inset-0 overflow-hidden">
          <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-primary/8 rounded-full blur-3xl" />
          <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-accent/8 rounded-full blur-3xl" />
        </div>

        <div className="relative z-10 text-center max-w-3xl mx-auto">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-primary/20 bg-primary/5 text-primary text-sm font-medium mb-8">
            <Zap className="w-4 h-4" />
            Industry Agnostic Enterprise-Grade Agentic AI in a few clicks
          </div>

          <h1 className="text-5xl sm:text-6xl font-bold text-foreground mb-6 leading-tight tracking-tight">
            Build Multi-Agent{' '}
            <span className="gradient-text">AI Systems</span>
          </h1>

          <p className="text-lg text-muted-foreground max-w-xl mx-auto mb-10">
            Where specialist AI agents collaborate on complex enterprise workflows — from query intake through investigation, validation, execution, and audit recording.
          </p>

          <div className="flex items-center gap-4 justify-center">
            <Button onClick={() => navigate('/login')} size="lg" className="gap-2 px-8 shadow-glow">
              Get Started <ArrowRight className="w-5 h-5" />
            </Button>
            <Button onClick={() => navigate('/login')} variant="outline" size="lg" className="gap-2 px-8">
              View Demo
            </Button>
          </div>
        </div>

        {/* Features */}
        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 max-w-6xl mx-auto mt-24">
          {features.map((f, i) => (
            <div key={i} className="bg-card/60 backdrop-blur-sm border border-border/50 rounded-xl p-5 hover:border-primary/30 hover:shadow-md transition-all group">
              <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center mb-3 group-hover:bg-primary/20 transition-colors">
                <f.icon className="w-5 h-5 text-primary" />
              </div>
              <h3 className="font-semibold text-foreground text-sm mb-1">{f.title}</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </main>

      {/* Footer */}
      <footer className="py-6 border-t border-border/30 bg-background/50">
        <div className="container mx-auto px-6 text-center">
          <p className="text-sm text-muted-foreground">© 2026 Agentic Studio • Industry-Agnostic Enterprise AI</p>
        </div>
      </footer>
    </div>
  );
};

export default Landing;
