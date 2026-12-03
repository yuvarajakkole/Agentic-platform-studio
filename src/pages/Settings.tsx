import { useState, useEffect } from 'react';
import { FileText, Mic, Shield, Settings as SettingsIcon, Plus, Beaker, ChevronDown, ChevronUp, Eye, EyeOff, Check, Loader2, AlertCircle } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AppLayout from '@/components/AppLayout';
import { useAuthStore } from '@/stores/authStore';
import { useSettingsStore, LLMProvider } from '@/stores/settingsStore';
import { saveLLMProvider, testLLMConnection, fetchLLMSettings } from '@/lib/settingsApi';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

// Provider brand colors / icons
const PROVIDER_META: Record<string, { icon: string; gradient: string }> = {
  gemini:  { icon: '✦', gradient: 'from-blue-500 to-cyan-400' },
  openai:  { icon: '◈', gradient: 'from-emerald-500 to-green-400' },
  claude:  { icon: '◉', gradient: 'from-orange-500 to-amber-400' },
  azure:   { icon: '◆', gradient: 'from-sky-500 to-indigo-400' },
};

interface VoiceConfig {
  id: string;
  provider: string;
  model: string;
  languages: string;
  features: string;
  isActive: boolean;
}

const Settings = () => {
  const { user } = useAuthStore();
  const [activeTab, setActiveTab] = useState('llm');

  // Voice configs (unchanged from before)
  const [voiceConfigs, setVoiceConfigs] = useState<VoiceConfig[]>([
    { id: '1', provider: 'Google Cloud Text-to-Speech', model: 'WaveNet / Neural2', languages: '40+ languages, 220+ voices', features: 'SSML support, custom voice cloning, streaming', isActive: true },
    { id: '2', provider: 'OpenAI Whisper', model: 'whisper-large-v3', languages: '99+ languages (STT)', features: 'Real-time transcription, multilingual, diarization', isActive: true },
    { id: '3', provider: 'ElevenLabs', model: 'Multilingual v2', languages: '29 languages, voice cloning', features: 'Ultra-realistic TTS, emotion control, voice design', isActive: false },
    { id: '4', provider: 'Amazon Polly', model: 'Neural / Generative', languages: '30+ languages, 60+ voices', features: 'SSML, newscaster style, long-form synthesis', isActive: false },
    { id: '5', provider: 'Microsoft Azure Speech', model: 'Neural TTS + STT', languages: '140+ languages', features: 'Custom neural voice, real-time translation, keyword spotting', isActive: false },
  ]);

  const toggleVoice = (id: string) => {
    setVoiceConfigs(prev =>
      prev.map(config =>
        config.id === id ? { ...config, isActive: !config.isActive } : config
      )
    );
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div>
          <h1 className="page-header">Settings</h1>
          <p className="page-subtitle">Configure global settings, LLM providers, and voice configurations</p>
          <p className="text-sm text-muted-foreground mt-1">
            Showing configurations for {user?.email}
          </p>
        </div>

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="w-full bg-card border border-border/50 p-1 rounded-lg">
            <TabsTrigger
              value="llm"
              className="flex-1 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              <FileText className="w-4 h-4 mr-2" />
              LLM / Model Settings
            </TabsTrigger>
            <TabsTrigger
              value="voice"
              className="flex-1 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              <Mic className="w-4 h-4 mr-2" />
              Voice Config
            </TabsTrigger>
            <TabsTrigger
              value="security"
              className="flex-1 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              <Shield className="w-4 h-4 mr-2" />
              Security
            </TabsTrigger>
            <TabsTrigger
              value="general"
              className="flex-1 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              <SettingsIcon className="w-4 h-4 mr-2" />
              General
            </TabsTrigger>
          </TabsList>

          {/* LLM / Model Settings */}
          <TabsContent value="llm" className="mt-6">
            <LLMProvidersPanel />
          </TabsContent>

          {/* Voice Config */}
          <TabsContent value="voice" className="mt-6">
            <div className="bg-card rounded-xl border border-border/50 p-5 space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-border mb-2">
                <div className="flex items-center gap-3">
                  <Mic className="w-5 h-5 text-primary" />
                  <h2 className="text-lg font-semibold">Voice Configurations</h2>
                </div>
                <Button className="bg-primary hover:bg-primary/90 text-primary-foreground">
                  <Plus className="w-4 h-4 mr-2" />
                  Add Provider
                </Button>
              </div>
              <div className="space-y-4">
                {voiceConfigs.map((config) => (
                  <div
                    key={config.id}
                    className="flex items-center justify-between p-4 rounded-lg border border-border/50 bg-secondary/20"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-3">
                        <h3 className="font-semibold text-foreground">{config.provider}</h3>
                        <span className={cn(
                          "px-2.5 py-0.5 text-xs rounded-full font-medium",
                          config.isActive
                            ? "bg-success/10 text-success"
                            : "bg-muted text-muted-foreground"
                        )}>
                          {config.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                      <p className="text-sm text-muted-foreground">Model: {config.model}</p>
                      <p className="text-sm text-muted-foreground">Languages: {config.languages}</p>
                      <p className="text-sm text-muted-foreground">Features: {config.features}</p>
                    </div>
                    <div className="flex items-center gap-4">
                      <Switch
                        checked={config.isActive}
                        onCheckedChange={() => toggleVoice(config.id)}
                      />
                      <Button variant="outline" size="sm" className="border-border">
                        <Beaker className="w-4 h-4 mr-1" />
                        Test
                      </Button>
                      <Button variant="outline" size="sm" className="border-border">
                        Edit
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </TabsContent>

          {/* Security */}
          <TabsContent value="security" className="mt-6">
            <div className="bg-card rounded-xl border border-border/50 p-6">
              <div className="flex items-center gap-3 pb-4 border-b border-border mb-6">
                <Shield className="w-6 h-6 text-primary" />
                <h2 className="text-xl font-semibold">Security Settings</h2>
              </div>
              <div className="space-y-6">
                <div className="flex items-center justify-between p-4 rounded-lg bg-secondary/20">
                  <div>
                    <h3 className="font-medium text-foreground">Two-Factor Authentication</h3>
                    <p className="text-sm text-muted-foreground">Add an extra layer of security</p>
                  </div>
                  <Switch />
                </div>
                <div className="flex items-center justify-between p-4 rounded-lg bg-secondary/20">
                  <div>
                    <h3 className="font-medium text-foreground">API Key Encryption</h3>
                    <p className="text-sm text-muted-foreground">Encrypt all stored API keys at rest</p>
                  </div>
                  <Switch defaultChecked />
                </div>
                <div className="flex items-center justify-between p-4 rounded-lg bg-secondary/20">
                  <div>
                    <h3 className="font-medium text-foreground">Session Timeout</h3>
                    <p className="text-sm text-muted-foreground">Auto-logout after inactivity</p>
                  </div>
                  <Switch defaultChecked />
                </div>
              </div>
            </div>
          </TabsContent>

          {/* General */}
          <TabsContent value="general" className="mt-6">
            <div className="bg-card rounded-xl border border-border/50 p-6">
              <div className="flex items-center gap-3 pb-4 border-b border-border mb-6">
                <SettingsIcon className="w-6 h-6 text-primary" />
                <h2 className="text-xl font-semibold">General Settings</h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="input-label">Organization Name</label>
                  <Input
                    placeholder="Your organization"
                    className="bg-secondary/50 border-border focus:border-primary"
                  />
                </div>
                <div className="space-y-2">
                  <label className="input-label">Timezone</label>
                  <Input
                    defaultValue="UTC"
                    className="bg-secondary/50 border-border focus:border-primary"
                  />
                </div>
                <div className="space-y-2">
                  <label className="input-label">Default Language</label>
                  <Input
                    defaultValue="English"
                    className="bg-secondary/50 border-border focus:border-primary"
                  />
                </div>
                <div className="space-y-2">
                  <label className="input-label">Notification Email</label>
                  <Input
                    type="email"
                    placeholder="alerts@company.com"
                    className="bg-secondary/50 border-border focus:border-primary"
                  />
                </div>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
};


// ---------------------------------------------------------------------------
// LLM Providers Panel — the main component for the LLM tab
// ---------------------------------------------------------------------------
const LLMProvidersPanel = () => {
  const { providers, toggleProvider, toggleModel, setApiKey, updateProvider, markSynced } = useSettingsStore();
  const [expandedProvider, setExpandedProvider] = useState<string | null>('gemini');
  const [showKeys, setShowKeys] = useState<Record<string, boolean>>({});
  const [testingProvider, setTestingProvider] = useState<string | null>(null);
  const [savingProvider, setSavingProvider] = useState<string | null>(null);

  // Sync from backend on mount
  useEffect(() => {
    fetchLLMSettings()
      .then((data) => {
        if (data.providers && data.providers.length > 0) {
          // Merge backend state into local store
          const existing = useSettingsStore.getState().providers;
          const merged = existing.map((local) => {
            const remote = data.providers.find((r: LLMProvider) => r.id === local.id);
            if (remote) {
              return {
                ...local,
                isActive: remote.isActive,
                apiKey: remote.apiKey || local.apiKey,
                apiKeyConfigured: remote.apiKeyConfigured,
                models: local.models.map((m) => {
                  const rm = remote.models?.find((rm: any) => rm.id === m.id);
                  return rm ? { ...m, isActive: rm.isActive } : m;
                }),
              };
            }
            return local;
          });
          useSettingsStore.getState().setProviders(merged);
          markSynced();
        }
      })
      .catch((err) => {
        console.warn('Failed to sync LLM settings from backend:', err);
      });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleExpand = (id: string) => {
    setExpandedProvider(expandedProvider === id ? null : id);
  };

  const toggleKeyVisibility = (id: string) => {
    setShowKeys((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSaveProvider = async (provider: LLMProvider) => {
    setSavingProvider(provider.id);
    try {
      await saveLLMProvider({
        providerId: provider.id,
        providerName: provider.name,
        isActive: provider.isActive,
        apiKey: provider.apiKey || undefined,
        models: provider.models,
      });
      updateProvider(provider.id, { apiKeyConfigured: !!provider.apiKey });
      toast.success(`${provider.name} configuration saved`);
    } catch (err: any) {
      console.error('Save failed:', err);
      toast.error(`Failed to save ${provider.name}: ${err.message}`);
    } finally {
      setSavingProvider(null);
    }
  };

  const handleTestConnection = async (provider: LLMProvider) => {
    setTestingProvider(provider.id);
    try {
      const result = await testLLMConnection(provider.id);
      if (result.success) {
        toast.success(`${provider.name} connection successful (${result.latency_ms}ms) — tested with ${result.model_tested}`);
      } else {
        toast.error(`${provider.name} connection failed: ${result.error}`);
      }
    } catch (err: any) {
      toast.error(`Connection test failed: ${err.message}`);
    } finally {
      setTestingProvider(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-card rounded-xl border border-border/50 p-6">
        <div className="flex items-center justify-between pb-4 border-b border-border">
          <div className="flex items-center gap-3">
            <FileText className="w-6 h-6 text-primary" />
            <div>
              <h2 className="text-xl font-semibold">LLM / Model Settings</h2>
              <p className="text-sm text-muted-foreground">Configure API keys and models for each provider. Only active providers will appear in the Agent Builder.</p>
            </div>
          </div>
        </div>

        <div className="mt-6 space-y-4">
          {providers.map((provider) => {
            const meta = PROVIDER_META[provider.id] || { icon: '●', gradient: 'from-gray-500 to-gray-400' };
            const isExpanded = expandedProvider === provider.id;
            const activeModelCount = provider.models.filter((m) => m.isActive).length;

            return (
              <div
                key={provider.id}
                className={cn(
                  "rounded-xl border transition-all duration-200",
                  provider.isActive
                    ? "border-primary/30 bg-card shadow-sm"
                    : "border-border/50 bg-secondary/10 opacity-75"
                )}
              >
                {/* Provider Header */}
                <div className="flex items-center justify-between p-5">
                  <button
                    onClick={() => toggleExpand(provider.id)}
                    className="flex items-center gap-4 flex-1 text-left"
                  >
                    <div className={cn(
                      "w-10 h-10 rounded-lg flex items-center justify-center text-white text-lg font-bold bg-gradient-to-br",
                      meta.gradient
                    )}>
                      {meta.icon}
                    </div>
                    <div>
                      <div className="flex items-center gap-3">
                        <h3 className="font-semibold text-foreground">{provider.name}</h3>
                        <span className={cn(
                          "px-2.5 py-0.5 text-xs rounded-full font-medium",
                          provider.isActive
                            ? "bg-success/10 text-success"
                            : "bg-muted text-muted-foreground"
                        )}>
                          {provider.isActive ? 'Active' : 'Inactive'}
                        </span>
                        {provider.apiKeyConfigured && (
                          <span className="px-2 py-0.5 text-[10px] rounded-full font-medium bg-primary/10 text-primary">
                            Key Configured
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {activeModelCount} of {provider.models.length} models active
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-3">
                    <Switch
                      checked={provider.isActive}
                      onCheckedChange={() => toggleProvider(provider.id)}
                    />
                    <button onClick={() => toggleExpand(provider.id)} className="p-1 text-muted-foreground hover:text-foreground">
                      {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                    </button>
                  </div>
                </div>

                {/* Expanded Content */}
                {isExpanded && (
                  <div className="px-5 pb-5 space-y-5 border-t border-border/50 pt-5 animate-fade-in">
                    {/* API Key */}
                    <div className="space-y-2">
                      <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">API Key</label>
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <Input
                            type={showKeys[provider.id] ? 'text' : 'password'}
                            value={provider.apiKey}
                            onChange={(e) => setApiKey(provider.id, e.target.value)}
                            placeholder={provider.apiKeyConfigured ? '••••••••••••••••' : `Enter your ${provider.name} API key`}
                            className="bg-secondary/50 border-border focus:border-primary pr-10 font-mono text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => toggleKeyVisibility(provider.id)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                          >
                            {showKeys[provider.id] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {provider.id === 'gemini' && 'Get your API key from Google AI Studio → aistudio.google.com'}
                        {provider.id === 'openai' && 'Get your API key from platform.openai.com/api-keys'}
                        {provider.id === 'claude' && 'Get your API key from console.anthropic.com'}
                        {provider.id === 'azure' && 'Get your API key from the Azure Portal → Cognitive Services'}
                      </p>
                    </div>

                    {/* Models */}
                    <div className="space-y-2">
                      <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Available Models</label>
                      <div className="space-y-2">
                        {provider.models.map((model) => (
                          <div
                            key={model.id}
                            className={cn(
                              "flex items-center justify-between p-3 rounded-lg border transition-all",
                              model.isActive
                                ? "border-primary/30 bg-primary/5"
                                : "border-border/50 bg-secondary/20"
                            )}
                          >
                            <div>
                              <p className="font-medium text-sm text-foreground">{model.name}</p>
                              <p className="text-xs text-muted-foreground font-mono">{model.modelId}</p>
                            </div>
                            <Switch
                              checked={model.isActive}
                              onCheckedChange={() => toggleModel(provider.id, model.id)}
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex gap-3 pt-2">
                      <Button
                        onClick={() => handleSaveProvider(provider)}
                        disabled={savingProvider === provider.id}
                        className="bg-primary hover:bg-primary/90 text-primary-foreground flex-1"
                      >
                        {savingProvider === provider.id ? (
                          <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving...</>
                        ) : (
                          <><Check className="w-4 h-4 mr-2" /> Save Configuration</>
                        )}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => handleTestConnection(provider)}
                        disabled={testingProvider === provider.id || !provider.apiKey}
                        className="border-border"
                      >
                        {testingProvider === provider.id ? (
                          <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Testing...</>
                        ) : (
                          <><Beaker className="w-4 h-4 mr-2" /> Test Connection</>
                        )}
                      </Button>
                    </div>

                    {!provider.apiKey && !provider.apiKeyConfigured && (
                      <div className="flex items-center gap-2 p-3 rounded-lg bg-warning/10 border border-warning/30 text-warning text-xs">
                        <AlertCircle className="w-4 h-4 flex-shrink-0" />
                        <span>No API key configured. Enter your key and save to enable this provider.</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};


export default Settings;
