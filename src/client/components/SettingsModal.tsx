import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  RefreshCw,
  Server,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import {
  DEFAULT_EDGE_SECONDARY_VOICE,
  DEFAULT_EDGE_VOICE,
  DEFAULT_GEMINI_LLM_MODEL,
  DEFAULT_GEMINI_TTS_MODEL,
  EDGE_NEURAL_VOICES,
  GEMINI_LLM_MODELS,
  GEMINI_TTS_MODELS,
  GEMINI_VOICES,
  type LocalSecretCredentials,
  type UserAiSettings,
} from '../../shared/domain/settings';
import { fetchAvailableGeminiModels, testAiProvider } from '../services/api-client';

interface SettingsModalProps {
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

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <div className="modal-panel">
        <div className="modal-header">
          <h2 id="settings-title">Vozes, Entonação e Motores de IA</h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Fechar configurações"
          >
            <X size={20} />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void onSave(draft, creds);
          }}
        >
          <div className="form-section">
            <h3>
              <Volume2 size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Motor de Voz (Text-to-Speech)
            </h3>

            <div className="field">
              <label htmlFor="tts-provider">Provedor de Narração</label>
              <select
                id="tts-provider"
                value={draft.ttsProvider}
                onChange={(e) =>
                  handleTtsProviderChange(e.target.value as UserAiSettings['ttsProvider'])
                }
              >
                <option value="edge">
                  Edge Neural TTS (Gratuito · R$ 0,00 · Vozes PT-BR naturais)
                </option>
                <option value="gemini">
                  Gemini TTS Remoto (Atuação dramática e máxima entonação)
                </option>
                <option value="openai-compatible">
                  TTS Local / Customizado (VoiceStudio, Kokoro-FastAPI, Orpheus, OpenAI)
                </option>
                <option value="browser">Voz do Navegador (Offline do aparelho)</option>
              </select>
            </div>

            {draft.ttsProvider === 'edge' && (
              <>
                <div className="alert-banner alert-success" style={{ marginBottom: 14 }}>
                  <span>
                    <strong>Modo Gratuito (R$ 0,00 ilimitado):</strong> usa vozes neurais naturais
                    sem chave de API, com suporte a duas vozes (narrador + diálogos) e exportação
                    completa de audiolivros.
                  </span>
                </div>

                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="edge-voice-primary">Voz Principal (Narrador)</label>
                    <select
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
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="edge-voice-secondary">Voz Secundária para Diálogos</label>
                    <select
                      id="edge-voice-secondary"
                      value={
                        draft.secondaryVoiceName === '' ||
                        EDGE_VOICE_IDS.has(draft.secondaryVoiceName)
                          ? draft.secondaryVoiceName
                          : DEFAULT_EDGE_SECONDARY_VOICE
                      }
                      onChange={(e) => setDraft({ ...draft, secondaryVoiceName: e.target.value })}
                    >
                      <option value="">Usar a mesma voz do narrador</option>
                      {EDGE_NEURAL_VOICES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label} — {v.tone}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </>
            )}

            {(draft.ttsProvider === 'gemini' || draft.llmProvider === 'gemini') && (
              <div className="field">
                <label htmlFor="gemini-api-key">
                  <KeyRound size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  Sua Chave da API do Gemini (Google AI Studio)
                </label>
                <input
                  id="gemini-api-key"
                  type="password"
                  autoComplete="off"
                  placeholder={
                    hasServerGeminiKey
                      ? 'Opcional (servidor já possui chave padrão)'
                      : 'Cole aqui sua chave AIza...'
                  }
                  value={creds.geminiApiKey}
                  onChange={(e) => setCreds({ ...creds, geminiApiKey: e.target.value })}
                />
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    marginTop: 4,
                  }}
                >
                  <span className="field-hint">
                    Salva apenas neste dispositivo (nunca no banco). Cada usuário usa a própria cota.
                  </span>
                  <button
                    id="discover-gemini-models-btn"
                    type="button"
                    className="btn btn-ghost"
                    style={{ fontSize: '0.78rem', padding: '5px 10px' }}
                    disabled={loadingModels}
                    onClick={() => void handleDiscoverGeminiModels()}
                  >
                    {loadingModels ? (
                      <Loader2 size={14} className="spinner" />
                    ) : (
                      <RefreshCw size={14} />
                    )}
                    <span>Carregar modelos da minha chave</span>
                  </button>
                </div>
              </div>
            )}

            {draft.ttsProvider === 'gemini' && (
              <>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="gemini-tts-model">Modelo Gemini TTS</label>
                    <select
                      id="gemini-tts-model"
                      value={draft.ttsModel}
                      onChange={(e) => setDraft({ ...draft, ttsModel: e.target.value })}
                    >
                      {ttsModelOptions.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="gemini-voice-primary">Voz Principal (Narrador)</label>
                    <select
                      id="gemini-voice-primary"
                      value={GEMINI_VOICE_IDS.has(draft.voiceName) ? draft.voiceName : 'Aoede'}
                      onChange={(e) => setDraft({ ...draft, voiceName: e.target.value })}
                    >
                      {GEMINI_VOICES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label} — {v.tone}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="gemini-voice-secondary">Voz Secundária para Diálogos</label>
                  <select
                    id="gemini-voice-secondary"
                    value={
                      draft.secondaryVoiceName === '' ||
                      GEMINI_VOICE_IDS.has(draft.secondaryVoiceName)
                        ? draft.secondaryVoiceName
                        : 'Charon'
                    }
                    onChange={(e) => setDraft({ ...draft, secondaryVoiceName: e.target.value })}
                  >
                    <option value="">Usar a mesma voz do narrador</option>
                    {GEMINI_VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label} — {v.tone}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {draft.ttsProvider === 'openai-compatible' && (
              <>
                <div className="field">
                  <label htmlFor="custom-tts-url">
                    <Server size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                    URL Base do Servidor TTS (OpenAI-compatible /v1)
                  </label>
                  <input
                    id="custom-tts-url"
                    type="url"
                    placeholder="https://meu-tts.trycloudflare.com/v1"
                    value={draft.customTtsBaseUrl}
                    onChange={(e) => setDraft({ ...draft, customTtsBaseUrl: e.target.value })}
                  />
                  <span className="field-hint">
                    Compatível com VoiceStudio, Kokoro-FastAPI, Orpheus-FastAPI ou OpenAI. Para usar
                    pelo celular na nuvem, exponha seu PC via Cloudflare Tunnel ou Tailscale Funnel.
                  </span>
                </div>

                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="custom-tts-model">Modelo</label>
                    <input
                      id="custom-tts-model"
                      type="text"
                      value={draft.ttsModel}
                      onChange={(e) => setDraft({ ...draft, ttsModel: e.target.value })}
                      placeholder="kokoro / omnivoice / gpt-4o-mini-tts"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="custom-tts-voice">Nome da Voz</label>
                    <input
                      id="custom-tts-voice"
                      type="text"
                      value={draft.voiceName}
                      onChange={(e) => setDraft({ ...draft, voiceName: e.target.value })}
                      placeholder="pf_dora / Aoede"
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="custom-tts-key">API Key do Servidor TTS (opcional)</label>
                  <input
                    id="custom-tts-key"
                    type="password"
                    autoComplete="off"
                    value={creds.customTtsApiKey}
                    onChange={(e) => setCreds({ ...creds, customTtsApiKey: e.target.value })}
                  />
                </div>
              </>
            )}

            {draft.ttsProvider !== 'browser' && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={testingKind !== null}
                onClick={() => void handleTest('tts')}
              >
                {testingKind === 'tts' ? (
                  <Loader2 size={15} className="spinner" />
                ) : (
                  <CheckCircle2 size={15} />
                )}
                <span>Testar Voz / Conexão TTS</span>
              </button>
            )}
          </div>

          <div className="form-section">
            <h3>
              <Sparkles size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Diretor de Entonação e Diálogos (LLM)
            </h3>

            <div className="toggle-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                  Direção inteligente de emoção e pausas
                </div>
                <div className="field-hint">
                  Identifica falas de personagens e orienta a prosódia de cada trecho antes da voz.
                </div>
              </div>
              <input
                id="toggle-ai-direction"
                type="checkbox"
                checked={draft.enableDirection}
                onChange={(e) => setDraft({ ...draft, enableDirection: e.target.checked })}
                style={{ width: 20, height: 20, accentColor: 'var(--accent)' }}
              />
            </div>

            <div className="form-grid">
              <div className="field">
                <label htmlFor="llm-provider">Motor do Diretor</label>
                <select
                  id="llm-provider"
                  value={draft.llmProvider}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      llmProvider: e.target.value as UserAiSettings['llmProvider'],
                      llmModel:
                        e.target.value === 'ollama' ? 'llama3.2' : DEFAULT_GEMINI_LLM_MODEL,
                    })
                  }
                >
                  <option value="gemini">Gemini (Remoto)</option>
                  <option value="ollama">Ollama (Local / Túnel)</option>
                  <option value="none">Desativado</option>
                </select>
              </div>

              {draft.llmProvider === 'gemini' && (
                <div className="field">
                  <label htmlFor="gemini-llm-model">Modelo Gemini</label>
                  <select
                    id="gemini-llm-model"
                    value={draft.llmModel}
                    onChange={(e) => setDraft({ ...draft, llmModel: e.target.value })}
                  >
                    {llmModelOptions.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {draft.llmProvider === 'ollama' && (
                <div className="field">
                  <label htmlFor="ollama-model">Modelo Ollama</label>
                  <input
                    id="ollama-model"
                    type="text"
                    value={draft.llmModel}
                    onChange={(e) => setDraft({ ...draft, llmModel: e.target.value })}
                    placeholder="llama3.2 / qwen2.5:7b / gemma3"
                  />
                </div>
              )}
            </div>

            {draft.llmProvider === 'ollama' && (
              <div className="field">
                <label htmlFor="ollama-base-url">URL do Servidor Ollama</label>
                <input
                  id="ollama-base-url"
                  type="url"
                  value={draft.ollamaBaseUrl}
                  onChange={(e) => setDraft({ ...draft, ollamaBaseUrl: e.target.value })}
                  placeholder="https://meu-ollama.trycloudflare.com"
                />
                <span className="field-hint">
                  Para o app hospedado alcançar seu Ollama local, exponha a porta 11434 via
                  Cloudflare Tunnel ou Tailscale Funnel.
                </span>
              </div>
            )}

            <div className="field">
              <label htmlFor="narration-style">Estilo Global de Narração</label>
              <textarea
                id="narration-style"
                rows={2}
                maxLength={240}
                value={draft.narrationStyle}
                onChange={(e) => setDraft({ ...draft, narrationStyle: e.target.value })}
              />
            </div>

            {draft.llmProvider !== 'none' && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={testingKind !== null}
                onClick={() => void handleTest('llm')}
              >
                {testingKind === 'llm' ? (
                  <Loader2 size={15} className="spinner" />
                ) : (
                  <CheckCircle2 size={15} />
                )}
                <span>Testar Conexão do Diretor</span>
              </button>
            )}
          </div>

          {testResult && (
            <div
              className={`alert-banner ${testResult.ok ? 'alert-success' : 'alert-danger'}`}
              role="status"
            >
              <span>{testResult.detail}</span>
            </div>
          )}

          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancelar
            </button>
            <button
              id="settings-save-btn"
              type="submit"
              className="btn btn-primary"
              disabled={saving}
            >
              {saving ? <Loader2 size={16} className="spinner" /> : null}
              <span>{saving ? 'Salvando...' : 'Salvar Configurações'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
