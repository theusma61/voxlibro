import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  DEFAULT_EDGE_SECONDARY_VOICE,
  DEFAULT_EDGE_VOICE,
  DEFAULT_GEMINI_LLM_MODEL,
  DEFAULT_GEMINI_TTS_MODEL,
  EDGE_NEURAL_VOICES,
  GEMINI_LLM_MODELS,
  GEMINI_TTS_MODELS,
  GEMINI_VOICES,
  isDirectionEnabled,
  type LocalSecretCredentials,
  type UserAiSettings,
} from '../../shared/domain/settings';
import { cn } from '@/lib/utils';
import { fetchAvailableGeminiModels, testAiProvider } from '../services/api-client';
import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { FieldLabel, Input, NativeSelect, Textarea } from './ui/input';
import { Switch } from './ui/switch';

interface SettingsModalProps {
  open: boolean;
  settings: UserAiSettings;
  credentials: LocalSecretCredentials;
  hasServerGeminiKey: boolean;
  saving: boolean;
  onClose: () => void;
  onSave: (nextSettings: UserAiSettings, nextCreds: LocalSecretCredentials) => Promise<void>;
}

const EDGE_VOICE_IDS = new Set(EDGE_NEURAL_VOICES.map((v) => v.id));
const GEMINI_VOICE_IDS = new Set(GEMINI_VOICES.map((v) => v.id));

export function SettingsModal({
  open,
  settings,
  credentials,
  hasServerGeminiKey,
  saving,
  onClose,
  onSave,
}: SettingsModalProps) {
  const [draft, setDraft] = useState<UserAiSettings>({ ...settings });
  const [creds, setCreds] = useState<LocalSecretCredentials>({ ...credentials });
  const [testingKind, setTestingKind] = useState<'tts' | 'llm' | null>(null);
  const [loadingModels, setLoadingModels] = useState(false);
  const [discoveredTts, setDiscoveredTts] = useState<Array<{ id: string; label: string }>>([]);
  const [discoveredLlm, setDiscoveredLlm] = useState<Array<{ id: string; label: string }>>([]);
  const [testResult, setTestResult] = useState<{ ok: boolean; detail: string } | null>(null);

  const ttsModelOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of GEMINI_TTS_MODELS) map.set(m.id, m.label);
    for (const m of discoveredTts) if (!map.has(m.id)) map.set(m.id, m.label);
    if (draft.ttsProvider === 'gemini' && draft.ttsModel && !map.has(draft.ttsModel)) {
      map.set(draft.ttsModel, draft.ttsModel);
    }
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [discoveredTts, draft.ttsModel, draft.ttsProvider]);

  const llmModelOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of GEMINI_LLM_MODELS) map.set(m.id, m.label);
    for (const m of discoveredLlm) if (!map.has(m.id)) map.set(m.id, m.label);
    if (draft.llmProvider === 'gemini' && draft.llmModel && !map.has(draft.llmModel)) {
      map.set(draft.llmModel, draft.llmModel);
    }
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [discoveredLlm, draft.llmModel, draft.llmProvider]);

  const handleTtsProviderChange = (nextProvider: UserAiSettings['ttsProvider']) => {
    if (nextProvider === 'edge') {
      setDraft({
        ...draft,
        ttsProvider: 'edge',
        ttsModel: 'edge-neural',
        voiceName: EDGE_VOICE_IDS.has(draft.voiceName) ? draft.voiceName : DEFAULT_EDGE_VOICE,
        secondaryVoiceName: EDGE_VOICE_IDS.has(draft.secondaryVoiceName)
          ? draft.secondaryVoiceName
          : DEFAULT_EDGE_SECONDARY_VOICE,
      });
      return;
    }

    if (nextProvider === 'gemini') {
      setDraft({
        ...draft,
        ttsProvider: 'gemini',
        ttsModel:
          draft.ttsModel && draft.ttsModel.startsWith('gemini-')
            ? draft.ttsModel
            : DEFAULT_GEMINI_TTS_MODEL,
        voiceName: GEMINI_VOICE_IDS.has(draft.voiceName) ? draft.voiceName : 'Aoede',
        secondaryVoiceName: GEMINI_VOICE_IDS.has(draft.secondaryVoiceName)
          ? draft.secondaryVoiceName
          : 'Charon',
      });
      return;
    }

    setDraft({ ...draft, ttsProvider: nextProvider });
  };

  const handleTest = async (kind: 'tts' | 'llm') => {
    setTestingKind(kind);
    setTestResult(null);
    try {
      const result = await testAiProvider({ kind, settings: draft, credentials: creds });
      setTestResult(result);
    } finally {
      setTestingKind(null);
    }
  };

  const handleDiscoverGeminiModels = async () => {
    setLoadingModels(true);
    setTestResult(null);
    try {
      const found = await fetchAvailableGeminiModels(creds);
      setDiscoveredTts(found.ttsModels);
      setDiscoveredLlm(found.llmModels);
      setTestResult({
        ok: true,
        detail: `Encontrados ${found.ttsModels.length} modelo(s) TTS e ${found.llmModels.length} modelo(s) de texto ativos na sua conta Gemini.`,
      });
    } catch (err) {
      setTestResult({
        ok: false,
        detail: err instanceof Error ? err.message : 'Erro ao consultar modelos disponíveis.',
      });
    } finally {
      setLoadingModels(false);
    }
  };

  const directionEnabled = isDirectionEnabled(draft);
  const needsGeminiKey =
    draft.ttsProvider === 'gemini' || (directionEnabled && draft.llmProvider === 'gemini');

  const handleToggleDirection = (checked: boolean) => {
    if (!checked) {
      setDraft({ ...draft, enableDirection: false, llmProvider: 'none' });
      return;
    }
    setDraft({
      ...draft,
      enableDirection: true,
      llmProvider: draft.llmProvider === 'none' ? 'gemini' : draft.llmProvider,
      llmModel: draft.llmModel || DEFAULT_GEMINI_LLM_MODEL,
    });
  };

  const handleLlmProviderChange = (nextProvider: UserAiSettings['llmProvider']) => {
    if (nextProvider === 'none') {
      setDraft({ ...draft, enableDirection: false, llmProvider: 'none' });
      return;
    }
    setDraft({
      ...draft,
      enableDirection: true,
      llmProvider: nextProvider,
      llmModel: nextProvider === 'ollama' ? 'llama3.2' : DEFAULT_GEMINI_LLM_MODEL,
    });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent aria-labelledby="settings-title">
        <DialogHeader>
          <DialogTitle id="settings-title">Vozes e narração</DialogTitle>
          <DialogDescription>
            Escolha o motor de voz. O modo gratuito funciona sem chave de API; recursos opcionais
            de IA salvam chaves somente neste dispositivo.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void onSave(draft, creds);
          }}
          className="space-y-6"
        >
          {/* Voice / TTS */}
          <section className="space-y-3.5">
            <h3 className="text-[15px] font-semibold">Voz</h3>

            <div className="space-y-1.5">
              <FieldLabel htmlFor="tts-provider">Provedor de narração</FieldLabel>
              <NativeSelect
                id="tts-provider"
                value={draft.ttsProvider}
                onChange={(e) =>
                  handleTtsProviderChange(e.target.value as UserAiSettings['ttsProvider'])
                }
              >
                <option value="edge">Edge Neural (gratuito, vozes PT-BR naturais)</option>
                <option value="gemini">Gemini TTS (requer chave, maior expressividade)</option>
                <option value="openai-compatible">
                  TTS local / compatível com OpenAI (Kokoro, Orpheus, VoiceStudio)
                </option>
                <option value="browser">Voz do navegador (offline do aparelho)</option>
              </NativeSelect>
            </div>

            {draft.ttsProvider === 'edge' && (
              <>
                <p className="rounded-xl bg-[var(--success-soft)] px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--success)]">
                  Gratuito e sem chave de API, com duas vozes (narrador e diálogos) e exportação de
                  audiolivro.
                </p>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <FieldLabel htmlFor="edge-voice-primary">Voz do narrador</FieldLabel>
                    <NativeSelect
                      id="edge-voice-primary"
                      value={
                        EDGE_VOICE_IDS.has(draft.voiceName) ? draft.voiceName : DEFAULT_EDGE_VOICE
                      }
                      onChange={(e) => setDraft({ ...draft, voiceName: e.target.value })}
                    >
                      {EDGE_NEURAL_VOICES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label} — {v.tone}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>

                  <div className="space-y-1.5">
                    <FieldLabel htmlFor="edge-voice-secondary">Voz para diálogos</FieldLabel>
                    <NativeSelect
                      id="edge-voice-secondary"
                      value={
                        draft.secondaryVoiceName === '' ||
                        EDGE_VOICE_IDS.has(draft.secondaryVoiceName)
                          ? draft.secondaryVoiceName
                          : DEFAULT_EDGE_SECONDARY_VOICE
                      }
                      onChange={(e) => setDraft({ ...draft, secondaryVoiceName: e.target.value })}
                    >
                      <option value="">Mesma voz do narrador</option>
                      {EDGE_NEURAL_VOICES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label} — {v.tone}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                </div>
              </>
            )}

            {needsGeminiKey && (
              <div className="space-y-1.5">
                <FieldLabel htmlFor="gemini-api-key">Chave da API do Gemini</FieldLabel>
                <Input
                  id="gemini-api-key"
                  type="password"
                  autoComplete="off"
                  placeholder={
                    hasServerGeminiKey
                      ? 'Opcional (servidor já possui chave padrão)'
                      : 'Cole sua chave AIza…'
                  }
                  value={creds.geminiApiKey}
                  onChange={(e) => setCreds({ ...creds, geminiApiKey: e.target.value })}
                />
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <span className="text-xs text-[var(--muted)]">
                    Salva apenas neste dispositivo (nunca na nuvem).
                  </span>
                  <Button
                    id="discover-gemini-models-btn"
                    variant="link"
                    size="sm"
                    disabled={loadingModels}
                    onClick={() => void handleDiscoverGeminiModels()}
                  >
                    {loadingModels && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    <span>Carregar modelos da chave</span>
                  </Button>
                </div>
              </div>
            )}

            {draft.ttsProvider === 'gemini' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <FieldLabel htmlFor="gemini-tts-model">Modelo Gemini TTS</FieldLabel>
                    <NativeSelect
                      id="gemini-tts-model"
                      value={draft.ttsModel}
                      onChange={(e) => setDraft({ ...draft, ttsModel: e.target.value })}
                    >
                      {ttsModelOptions.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>

                  <div className="space-y-1.5">
                    <FieldLabel htmlFor="gemini-voice-primary">Voz do narrador</FieldLabel>
                    <NativeSelect
                      id="gemini-voice-primary"
                      value={GEMINI_VOICE_IDS.has(draft.voiceName) ? draft.voiceName : 'Aoede'}
                      onChange={(e) => setDraft({ ...draft, voiceName: e.target.value })}
                    >
                      {GEMINI_VOICES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label} — {v.tone}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <FieldLabel htmlFor="gemini-voice-secondary">Voz para diálogos</FieldLabel>
                  <NativeSelect
                    id="gemini-voice-secondary"
                    value={
                      draft.secondaryVoiceName === '' ||
                      GEMINI_VOICE_IDS.has(draft.secondaryVoiceName)
                        ? draft.secondaryVoiceName
                        : 'Charon'
                    }
                    onChange={(e) => setDraft({ ...draft, secondaryVoiceName: e.target.value })}
                  >
                    <option value="">Mesma voz do narrador</option>
                    {GEMINI_VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label} — {v.tone}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              </div>
            )}

            {draft.ttsProvider === 'openai-compatible' && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <FieldLabel htmlFor="custom-tts-url">URL base do servidor TTS (/v1)</FieldLabel>
                  <Input
                    id="custom-tts-url"
                    type="url"
                    placeholder="https://meu-tts.trycloudflare.com/v1"
                    value={draft.customTtsBaseUrl}
                    onChange={(e) => setDraft({ ...draft, customTtsBaseUrl: e.target.value })}
                  />
                  <p className="text-xs leading-relaxed text-[var(--muted)]">
                    Compatível com VoiceStudio, Kokoro-FastAPI, Orpheus-FastAPI ou OpenAI. Para uso
                    no celular, exponha via Cloudflare Tunnel ou Tailscale Funnel.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <FieldLabel htmlFor="custom-tts-model">Modelo</FieldLabel>
                    <Input
                      id="custom-tts-model"
                      value={draft.ttsModel}
                      onChange={(e) => setDraft({ ...draft, ttsModel: e.target.value })}
                      placeholder="kokoro / gpt-4o-mini-tts"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <FieldLabel htmlFor="custom-tts-voice">Voz</FieldLabel>
                    <Input
                      id="custom-tts-voice"
                      value={draft.voiceName}
                      onChange={(e) => setDraft({ ...draft, voiceName: e.target.value })}
                      placeholder="pf_dora / Aoede"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <FieldLabel htmlFor="custom-tts-key">API key do servidor (opcional)</FieldLabel>
                  <Input
                    id="custom-tts-key"
                    type="password"
                    autoComplete="off"
                    value={creds.customTtsApiKey}
                    onChange={(e) => setCreds({ ...creds, customTtsApiKey: e.target.value })}
                  />
                </div>
              </div>
            )}

            {draft.ttsProvider !== 'browser' && (
              <Button
                variant="secondary"
                size="sm"
                disabled={testingKind !== null}
                onClick={() => void handleTest('tts')}
              >
                {testingKind === 'tts' && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                <span>Testar voz</span>
              </Button>
            )}
          </section>

          {/* Direction / LLM */}
          <section className="space-y-3.5 border-t border-[var(--line)] pt-5">
            <h3 className="text-[15px] font-semibold">Direção de entonação</h3>

            <div className="flex items-center justify-between gap-4 rounded-xl bg-[var(--fill)] px-3.5 py-3">
              <div className="min-w-0">
                <label htmlFor="toggle-ai-direction" className="text-sm font-medium cursor-pointer">
                  Análise de diálogos e pausas por IA
                </label>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">
                  Opcional. Sem ela, o modo gratuito já separa narrador e diálogos automaticamente.
                </p>
              </div>
              <Switch
                id="toggle-ai-direction"
                checked={directionEnabled}
                onCheckedChange={handleToggleDirection}
              />
            </div>

            {directionEnabled && (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <FieldLabel htmlFor="llm-provider">Motor do diretor</FieldLabel>
                    <NativeSelect
                      id="llm-provider"
                      value={draft.llmProvider}
                      onChange={(e) =>
                        handleLlmProviderChange(e.target.value as UserAiSettings['llmProvider'])
                      }
                    >
                      <option value="gemini">Gemini (requer chave)</option>
                      <option value="ollama">Ollama (local / gratuito)</option>
                      <option value="none">Desativado</option>
                    </NativeSelect>
                  </div>

                  {draft.llmProvider === 'gemini' && (
                    <div className="space-y-1.5">
                      <FieldLabel htmlFor="gemini-llm-model">Modelo Gemini</FieldLabel>
                      <NativeSelect
                        id="gemini-llm-model"
                        value={draft.llmModel}
                        onChange={(e) => setDraft({ ...draft, llmModel: e.target.value })}
                      >
                        {llmModelOptions.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </NativeSelect>
                    </div>
                  )}

                  {draft.llmProvider === 'ollama' && (
                    <div className="space-y-1.5">
                      <FieldLabel htmlFor="ollama-model">Modelo Ollama</FieldLabel>
                      <Input
                        id="ollama-model"
                        value={draft.llmModel}
                        onChange={(e) => setDraft({ ...draft, llmModel: e.target.value })}
                        placeholder="llama3.2 / qwen2.5:7b"
                      />
                    </div>
                  )}
                </div>

                {draft.llmProvider === 'ollama' && (
                  <div className="space-y-1.5">
                    <FieldLabel htmlFor="ollama-base-url">URL do servidor Ollama</FieldLabel>
                    <Input
                      id="ollama-base-url"
                      type="url"
                      value={draft.ollamaBaseUrl}
                      onChange={(e) => setDraft({ ...draft, ollamaBaseUrl: e.target.value })}
                      placeholder="https://meu-ollama.trycloudflare.com"
                    />
                    <p className="text-xs leading-relaxed text-[var(--muted)]">
                      Exponha a porta 11434 via Cloudflare Tunnel ou Tailscale Funnel para uso remoto.
                    </p>
                  </div>
                )}

                <div className="space-y-1.5">
                  <FieldLabel htmlFor="narration-style">Estilo global de narração</FieldLabel>
                  <Textarea
                    id="narration-style"
                    rows={2}
                    maxLength={240}
                    value={draft.narrationStyle}
                    onChange={(e) => setDraft({ ...draft, narrationStyle: e.target.value })}
                  />
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  disabled={testingKind !== null}
                  onClick={() => void handleTest('llm')}
                >
                  {testingKind === 'llm' && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  )}
                  <span>Testar diretor</span>
                </Button>
              </>
            )}
          </section>

          {testResult && (
            <div
              role="status"
              className={cn(
                'rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed',
                testResult.ok
                  ? 'bg-[var(--success-soft)] text-[var(--success)]'
                  : 'bg-[var(--danger-soft)] text-[var(--danger)]'
              )}
            >
              {testResult.detail}
            </div>
          )}

          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button id="settings-save-btn" type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{saving ? 'Salvando…' : 'Salvar'}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
