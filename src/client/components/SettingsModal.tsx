import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Loader2, Play, Square, X } from 'lucide-react';
import {
  DEFAULT_EDGE_SECONDARY_VOICE,
  DEFAULT_EDGE_VOICE,
  DEFAULT_GEMINI_LLM_MODEL,
  DEFAULT_GEMINI_TTS_MODEL,
  EDGE_NEURAL_VOICES,
  GEMINI_LLM_MODELS,
  GEMINI_TTS_MODELS,
  GEMINI_VOICES,
  NARRATION_STYLE_PRESETS,
  VOICE_PREVIEW_SCENES,
  findVoiceOption,
  isDirectionEnabled,
  type LocalSecretCredentials,
  type TtsProviderId,
  type UserAiSettings,
  type VoiceLocaleGroup,
  type VoiceOption,
} from '../../shared/domain/settings';
import { cn } from '@/lib/utils';
import { useVoicePreview, type SceneRole } from '../hooks/useVoicePreview';
import { getShortVoiceName } from '../lib/format';
import { fetchAvailableGeminiModels, testAiProvider } from '../services/api-client';
import { VoiceCastingStage } from './VoiceCastingStage';
import { VoiceCatalogCard } from './VoiceCatalogCard';
import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { FieldLabel, Input, NativeSelect, Textarea } from './ui/input';
import { SegmentedControl } from './ui/segmented-control';
import { Switch } from './ui/switch';

export type SettingsModalTab = 'voices' | 'direction';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsModalTab;
  settings: UserAiSettings;
  credentials: LocalSecretCredentials;
  hasServerGeminiKey: boolean;
  saving: boolean;
  onClose: () => void;
  onSave: (nextSettings: UserAiSettings, nextCreds: LocalSecretCredentials) => Promise<void>;
}

const EDGE_VOICE_IDS = new Set(EDGE_NEURAL_VOICES.map((v) => v.id));
const GEMINI_VOICE_IDS = new Set(GEMINI_VOICES.map((v) => v.id));

const PROVIDER_CARDS: readonly {
  id: TtsProviderId;
  label: string;
  hint: string;
}[] = [
  { id: 'edge', label: 'Edge Neural', hint: 'Gratuito · PT-BR' },
  { id: 'gemini', label: 'Gemini TTS', hint: 'Expressivo · API' },
  { id: 'openai-compatible', label: 'TTS local', hint: 'Servidor /v1' },
  { id: 'browser', label: 'Navegador', hint: 'Offline' },
] as const;

type EdgeLocaleFilter = 'all' | Exclude<VoiceLocaleGroup, 'multi'>;

const EDGE_LOCALE_FILTERS: readonly { id: EdgeLocaleFilter; label: string }[] = [
  { id: 'all', label: 'Todas' },
  { id: 'pt-BR', label: 'PT-BR' },
  { id: 'pt-PT', label: 'PT-PT' },
  { id: 'en-US', label: 'EN-US' },
  { id: 'es-ES', label: 'ES-ES' },
] as const;

function readBrowserVoices(): VoiceOption[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const raw = window.speechSynthesis.getVoices();
  const sorted = [...raw].sort((a, b) => {
    const score = (v: SpeechSynthesisVoice) => {
      const lang = v.lang.toLowerCase();
      if (lang.startsWith('pt-br')) return 0;
      if (lang.startsWith('pt')) return 1;
      if (lang.startsWith('en')) return 2;
      if (lang.startsWith('es')) return 3;
      return 4;
    };
    const diff = score(a) - score(b);
    return diff !== 0 ? diff : a.name.localeCompare(b.name);
  });

  return sorted.slice(0, 16).map((v) => {
    const lowerLang = v.lang.toLowerCase();
    const locale: VoiceLocaleGroup = lowerLang.startsWith('pt-br')
      ? 'pt-BR'
      : lowerLang.startsWith('pt')
        ? 'pt-PT'
        : lowerLang.startsWith('en')
          ? 'en-US'
          : lowerLang.startsWith('es')
            ? 'es-ES'
            : 'multi';
    const sampleText = lowerLang.startsWith('en')
      ? 'The evening train slowed down as the city lights began to shimmer across the river.'
      : lowerLang.startsWith('es')
        ? 'Aquella noche de verano, las páginas del viejo cuaderno volvieron a cobrar vida.'
        : 'Uma noite destas, vindo da cidade, encontrei no trem um rapaz que eu conhecia de vista.';

    return {
      id: v.voiceURI || v.name,
      label: v.name,
      shortName: v.name.replace(/\s*\([^)]*\)\s*$/, '').trim() || v.name,
      locale,
      localeLabel: v.lang || 'Local',
      tone: v.localService ? 'Voz offline do aparelho' : 'Voz do navegador',
      recommendedFor: `Idioma ${v.lang || 'padrão do sistema'}`,
      sampleText,
    };
  });
}

export function SettingsModal({
  open,
  initialTab = 'voices',
  settings,
  credentials,
  hasServerGeminiKey,
  saving,
  onClose,
  onSave,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsModalTab>(initialTab);
  const [activeRole, setActiveRole] = useState<SceneRole>('narrator');
  const [localeFilter, setLocaleFilter] = useState<EdgeLocaleFilter>('all');
  const [selectedSceneId, setSelectedSceneId] = useState<string>(VOICE_PREVIEW_SCENES[0].id);
  const [customPhrase, setCustomPhrase] = useState<string>(
    'Na varanda silenciosa, cada página parecia ganhar voz própria.'
  );
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [showCustomTtsKey, setShowCustomTtsKey] = useState(false);
  const [browserVoices, setBrowserVoices] = useState<VoiceOption[]>(() => readBrowserVoices());

  const [draft, setDraft] = useState<UserAiSettings>({ ...settings });
  const [creds, setCreds] = useState<LocalSecretCredentials>({ ...credentials });
  const [testingKind, setTestingKind] = useState<'tts' | 'llm' | null>(null);
  const [loadingModels, setLoadingModels] = useState(false);
  const [discoveredTts, setDiscoveredTts] = useState<Array<{ id: string; label: string }>>([]);
  const [discoveredLlm, setDiscoveredLlm] = useState<Array<{ id: string; label: string }>>([]);
  const [testResult, setTestResult] = useState<{ ok: boolean; detail: string } | null>(null);

  const geminiKeyInputRef = useRef<HTMLInputElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const providerVoicesRef = useRef<
    Partial<Record<TtsProviderId, { voiceName: string; secondaryVoiceName: string }>>
  >({
    [settings.ttsProvider]: {
      voiceName: settings.voiceName,
      secondaryVoiceName: settings.secondaryVoiceName,
    },
  });
  const preview = useVoicePreview();

  useEffect(() => {
    if (!open) preview.stop();
  }, [open, preview]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const refresh = () => setBrowserVoices(readBrowserVoices());
    refresh();
    window.speechSynthesis.addEventListener?.('voiceschanged', refresh);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', refresh);
    };
  }, []);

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

  const activeCatalog: readonly VoiceOption[] = useMemo(() => {
    if (draft.ttsProvider === 'edge') return EDGE_NEURAL_VOICES;
    if (draft.ttsProvider === 'gemini') return GEMINI_VOICES;
    if (draft.ttsProvider === 'browser') return browserVoices;
    return [];
  }, [browserVoices, draft.ttsProvider]);

  const filteredCatalog = useMemo(() => {
    if (draft.ttsProvider !== 'edge' || localeFilter === 'all') {
      return activeCatalog;
    }
    return activeCatalog.filter((v) => v.locale === localeFilter);
  }, [activeCatalog, draft.ttsProvider, localeFilter]);

  const edgeLocaleCounts = useMemo(() => {
    const counts: Record<EdgeLocaleFilter, number> = {
      all: EDGE_NEURAL_VOICES.length,
      'pt-BR': 0,
      'pt-PT': 0,
      'en-US': 0,
      'es-ES': 0,
    };
    for (const v of EDGE_NEURAL_VOICES) {
      if (v.locale !== 'multi') counts[v.locale] += 1;
    }
    return counts;
  }, []);

  const resolvedNarratorId = useMemo(() => {
    if (draft.ttsProvider === 'edge') {
      return EDGE_VOICE_IDS.has(draft.voiceName) ? draft.voiceName : DEFAULT_EDGE_VOICE;
    }
    if (draft.ttsProvider === 'gemini') {
      return GEMINI_VOICE_IDS.has(draft.voiceName) ? draft.voiceName : 'Aoede';
    }
    return draft.voiceName;
  }, [draft.ttsProvider, draft.voiceName]);

  const resolvedDialogueId = useMemo(() => {
    if (draft.secondaryVoiceName === '') return '';
    if (draft.ttsProvider === 'edge') {
      return EDGE_VOICE_IDS.has(draft.secondaryVoiceName)
        ? draft.secondaryVoiceName
        : DEFAULT_EDGE_SECONDARY_VOICE;
    }
    if (draft.ttsProvider === 'gemini') {
      return GEMINI_VOICE_IDS.has(draft.secondaryVoiceName) ? draft.secondaryVoiceName : 'Charon';
    }
    return draft.secondaryVoiceName;
  }, [draft.secondaryVoiceName, draft.ttsProvider]);

  const narratorMeta = useMemo(() => {
    const found =
      findVoiceOption(draft.ttsProvider, resolvedNarratorId) ||
      browserVoices.find((v) => v.id === resolvedNarratorId);
    return {
      label: found?.shortName || getShortVoiceName(resolvedNarratorId),
      tone: found?.tone,
      locale: found?.locale,
    };
  }, [browserVoices, draft.ttsProvider, resolvedNarratorId]);

  const dialogueMeta = useMemo(() => {
    if (!resolvedDialogueId) {
      return { label: 'Mesma voz', tone: undefined };
    }
    const found =
      findVoiceOption(draft.ttsProvider, resolvedDialogueId) ||
      browserVoices.find((v) => v.id === resolvedDialogueId);
    return {
      label: found?.shortName || getShortVoiceName(resolvedDialogueId),
      tone: found?.tone,
    };
  }, [browserVoices, draft.ttsProvider, resolvedDialogueId]);

  const directionEnabled = isDirectionEnabled(draft);
  const canUseGeminiNow = Boolean(creds.geminiApiKey.trim()) || hasServerGeminiKey;
  const usesSameVoice = resolvedDialogueId === '';
  const canSwapVoices = !usesSameVoice && resolvedNarratorId !== resolvedDialogueId;

  const activeStylePreset = useMemo(() => {
    const normalized = draft.narrationStyle.trim();
    return NARRATION_STYLE_PRESETS.find((p) => p.prompt.trim() === normalized) ?? null;
  }, [draft.narrationStyle]);

  const isDirty = useMemo(() => {
    return (
      draft.ttsProvider !== settings.ttsProvider ||
      draft.ttsModel !== settings.ttsModel ||
      draft.voiceName !== settings.voiceName ||
      draft.secondaryVoiceName !== settings.secondaryVoiceName ||
      draft.llmProvider !== settings.llmProvider ||
      draft.llmModel !== settings.llmModel ||
      draft.ollamaBaseUrl !== settings.ollamaBaseUrl ||
      draft.customTtsBaseUrl !== settings.customTtsBaseUrl ||
      draft.enableDirection !== settings.enableDirection ||
      draft.narrationStyle !== settings.narrationStyle ||
      creds.geminiApiKey !== credentials.geminiApiKey ||
      creds.customTtsApiKey !== credentials.customTtsApiKey ||
      creds.ollamaApiKey !== credentials.ollamaApiKey
    );
  }, [creds, credentials, draft, settings]);

  const handleTtsProviderChange = (nextProvider: TtsProviderId) => {
    preview.stop();
    preview.clearError();
    setTestResult(null);

    providerVoicesRef.current[draft.ttsProvider] = {
      voiceName: draft.voiceName,
      secondaryVoiceName: draft.secondaryVoiceName,
    };

    const remembered = providerVoicesRef.current[nextProvider];

    if (nextProvider === 'edge') {
      const candidatePrimary = remembered?.voiceName ?? draft.voiceName;
      const candidateSecondary = remembered?.secondaryVoiceName ?? draft.secondaryVoiceName;
      setDraft({
        ...draft,
        ttsProvider: 'edge',
        ttsModel: 'edge-neural',
        voiceName: EDGE_VOICE_IDS.has(candidatePrimary) ? candidatePrimary : DEFAULT_EDGE_VOICE,
        secondaryVoiceName:
          candidateSecondary === '' || EDGE_VOICE_IDS.has(candidateSecondary)
            ? candidateSecondary
            : DEFAULT_EDGE_SECONDARY_VOICE,
      });
      return;
    }

    if (nextProvider === 'gemini') {
      const candidatePrimary = remembered?.voiceName ?? draft.voiceName;
      const candidateSecondary = remembered?.secondaryVoiceName ?? draft.secondaryVoiceName;
      setDraft({
        ...draft,
        ttsProvider: 'gemini',
        ttsModel:
          draft.ttsModel && draft.ttsModel.startsWith('gemini-')
            ? draft.ttsModel
            : DEFAULT_GEMINI_TTS_MODEL,
        voiceName: GEMINI_VOICE_IDS.has(candidatePrimary) ? candidatePrimary : 'Aoede',
        secondaryVoiceName:
          candidateSecondary === '' || GEMINI_VOICE_IDS.has(candidateSecondary)
            ? candidateSecondary
            : 'Charon',
      });
      return;
    }

    if (nextProvider === 'browser') {
      const firstVoice = browserVoices[0]?.id ?? '';
      const secondVoice = browserVoices[1]?.id ?? '';
      const candidatePrimary = remembered?.voiceName ?? draft.voiceName;
      const candidateSecondary = remembered?.secondaryVoiceName ?? draft.secondaryVoiceName;
      setDraft({
        ...draft,
        ttsProvider: 'browser',
        voiceName: browserVoices.some((v) => v.id === candidatePrimary)
          ? candidatePrimary
          : firstVoice,
        secondaryVoiceName:
          candidateSecondary === '' ||
          browserVoices.some((v) => v.id === candidateSecondary)
            ? candidateSecondary
            : secondVoice,
      });
      return;
    }

    setDraft({
      ...draft,
      ttsProvider: nextProvider,
      ...(remembered
        ? {
            voiceName: remembered.voiceName,
            secondaryVoiceName: remembered.secondaryVoiceName,
          }
        : {}),
    });
  };

  const handleAssignVoice = (voiceId: string) => {
    if (activeRole === 'narrator') {
      setDraft((prev) => ({ ...prev, voiceName: voiceId }));
    } else {
      setDraft((prev) => ({ ...prev, secondaryVoiceName: voiceId }));
    }
  };

  const handleSwapVoices = () => {
    if (!canSwapVoices) return;
    preview.stop();
    setDraft((prev) => ({
      ...prev,
      voiceName: resolvedDialogueId,
      secondaryVoiceName: resolvedNarratorId,
    }));
  };

  const ensureProviderReadyForAudio = (): boolean => {
    if (draft.ttsProvider === 'gemini' && !canUseGeminiNow) {
      setTestResult({
        ok: false,
        detail: 'Informe sua chave da API do Gemini acima para ouvir prévias de voz.',
      });
      geminiKeyInputRef.current?.focus();
      return false;
    }
    if (draft.ttsProvider === 'openai-compatible' && !draft.customTtsBaseUrl.trim()) {
      setTestResult({
        ok: false,
        detail: 'Informe a URL do servidor TTS (/v1) para ouvir prévias.',
      });
      return false;
    }
    return true;
  };

  const handlePreviewVoice = (voice: VoiceOption) => {
    setTestResult(null);
    if (!ensureProviderReadyForAudio()) return;

    const previewLanguage =
      voice.locale === 'en-US'
        ? 'en-US'
        : voice.locale === 'es-ES'
          ? 'es-ES'
          : voice.locale === 'pt-PT'
            ? 'pt-PT'
            : 'pt-BR';

    void preview.playSingleVoice({
      previewId: voice.id,
      voiceName: voice.id,
      text: voice.sampleText,
      language: previewLanguage,
      speaker: activeRole,
      styleHint: activeStylePreset?.sampleDirectionNote,
      settings: draft,
      credentials: creds,
    });
  };

  const handlePlayScene = () => {
    setTestResult(null);
    if (!ensureProviderReadyForAudio()) return;
    const scene =
      VOICE_PREVIEW_SCENES.find((s) => s.id === selectedSceneId) ?? VOICE_PREVIEW_SCENES[0];

    void preview.playScene({
      narratorVoice: resolvedNarratorId,
      dialogueVoice: resolvedDialogueId || resolvedNarratorId,
      narratorText: scene.narratorText,
      narratorHint: scene.narratorHint,
      dialogueText: scene.dialogueText,
      dialogueHint: scene.dialogueHint,
      language: 'pt-BR',
      settings: draft,
      credentials: creds,
    });
  };

  const handlePlayCustomPhrase = () => {
    setTestResult(null);
    const trimmed = customPhrase.trim();
    if (!trimmed) return;
    if (!ensureProviderReadyForAudio()) return;

    const targetVoice =
      activeRole === 'dialogue' && resolvedDialogueId ? resolvedDialogueId : resolvedNarratorId;

    void preview.playSingleVoice({
      previewId: 'custom-phrase',
      voiceName: targetVoice,
      text: trimmed,
      language: 'pt-BR',
      speaker: activeRole,
      styleHint: activeStylePreset?.sampleDirectionNote,
      settings: draft,
      credentials: creds,
    });
  };

  const handlePreviewStyle = () => {
    setTestResult(null);
    if (!ensureProviderReadyForAudio()) return;

    const styleNote = activeStylePreset?.sampleDirectionNote || draft.narrationStyle.slice(0, 120);
    void preview.playSingleVoice({
      previewId: 'style-preview',
      voiceName: resolvedNarratorId,
      text: 'Uma noite destas, vindo da cidade, encontrei no trem um rapaz que eu conhecia de vista.',
      language: 'pt-BR',
      speaker: 'narrator',
      styleHint: styleNote,
      settings: draft,
      credentials: creds,
    });
  };

  const handleTest = async (kind: 'tts' | 'llm') => {
    preview.stop();
    preview.clearError();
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

  const activeRoleLabel = activeRole === 'narrator' ? 'Narrador' : 'Diálogos';
  const showInteractiveGallery =
    draft.ttsProvider === 'edge' ||
    draft.ttsProvider === 'gemini' ||
    draft.ttsProvider === 'browser';

  const statusBanner = preview.error
    ? { ok: false, detail: preview.error }
    : testResult;

  const isStylePreviewActive =
    preview.activePreviewId === 'style-preview' && preview.status !== 'idle';

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          preview.stop();
          onClose();
        }
      }}
    >
      <DialogContent
        aria-labelledby="settings-title"
        className="flex flex-col p-0 overflow-hidden max-w-[680px] max-h-[min(90dvh,820px)]"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            preview.stop();
            void onSave(draft, creds);
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          {/* Sticky Header + Tabs */}
          <div className="shrink-0 border-b border-[var(--line)] px-5 pt-5 pb-4 sm:px-6 sm:pt-6">
            <DialogHeader className="mb-3.5">
              <DialogTitle id="settings-title">Vozes e narração</DialogTitle>
              <DialogDescription>
                Escolha, combine e ouça as vozes da leitura antes de salvar.
              </DialogDescription>
            </DialogHeader>

            <SegmentedControl
              ariaLabel="Seções de vozes e narração"
              fullWidth
              value={activeTab}
              onChange={(next) => {
                setActiveTab(next);
                setTestResult(null);
                scrollBodyRef.current?.scrollTo({ top: 0 });
              }}
              options={[
                { value: 'voices', label: 'Vozes' },
                { value: 'direction', label: 'Direção e estilo' },
              ]}
            />
          </div>

          {/* Scrollable Body */}
          <div
            ref={scrollBodyRef}
            className="min-h-0 flex-1 overflow-y-auto thin-scroll px-5 py-5 sm:px-6 space-y-5"
          >
            {activeTab === 'voices' ? (
              <>
                {/* Provider selector */}
                <section aria-label="Provedor de voz" className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[14px] font-semibold text-[var(--fg)]">Motor de voz</h3>
                    {draft.ttsProvider === 'edge' && (
                      <span className="text-xs text-[var(--success)] font-medium">
                        Gratuito · sem chave de API
                      </span>
                    )}
                  </div>

                  <div
                    role="group"
                    aria-label="Selecionar provedor de narração"
                    className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-2xl bg-[var(--fill)] p-1"
                  >
                    {PROVIDER_CARDS.map((provider) => {
                      const active = draft.ttsProvider === provider.id;
                      return (
                        <button
                          key={provider.id}
                          id={`provider-option-${provider.id}`}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleTtsProviderChange(provider.id)}
                          className={cn(
                            'rounded-xl px-2.5 py-2 text-left transition-[background-color,box-shadow,color] duration-150 cursor-pointer min-w-0',
                            active
                              ? 'bg-[var(--seg-active)] text-[var(--fg)] shadow-[var(--seg-shadow)]'
                              : 'text-[var(--muted)] hover:text-[var(--fg)]'
                          )}
                        >
                          <div className="truncate text-[13px] font-semibold leading-tight">
                            {provider.label}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] opacity-80">
                            {provider.hint}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Gemini credentials & model */}
                {draft.ttsProvider === 'gemini' && (
                  <section className="rounded-2xl border border-[var(--line)] bg-[var(--bg)]/45 p-3.5 sm:p-4 space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <FieldLabel htmlFor="gemini-api-key">Chave da API do Gemini</FieldLabel>
                        <div className="relative">
                          <Input
                            ref={geminiKeyInputRef}
                            id="gemini-api-key"
                            type={showGeminiKey ? 'text' : 'password'}
                            autoComplete="off"
                            className="pr-10"
                            placeholder={
                              hasServerGeminiKey
                                ? 'Opcional (chave padrão ativa)'
                                : 'Cole sua chave AIza…'
                            }
                            value={creds.geminiApiKey}
                            onChange={(e) => setCreds({ ...creds, geminiApiKey: e.target.value })}
                          />
                          <button
                            type="button"
                            onClick={() => setShowGeminiKey((v) => !v)}
                            aria-label={showGeminiKey ? 'Ocultar chave' : 'Mostrar chave'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 grid h-7 w-7 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--fill)] hover:text-[var(--fg)] transition-colors cursor-pointer"
                          >
                            {showGeminiKey ? (
                              <EyeOff className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Eye className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>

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
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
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
                        {loadingModels && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        )}
                        <span>Carregar modelos da chave</span>
                      </Button>
                    </div>
                  </section>
                )}

                {/* Interactive Casting Stage + Voice Catalog for Edge, Gemini & Browser */}
                {showInteractiveGallery && (
                  <>
                    <VoiceCastingStage
                      activeRole={activeRole}
                      narratorLabel={narratorMeta.label}
                      narratorTone={narratorMeta.tone}
                      dialogueLabel={dialogueMeta.label}
                      dialogueTone={dialogueMeta.tone}
                      usesSameVoice={usesSameVoice}
                      canSwap={canSwapVoices}
                      selectedSceneId={selectedSceneId}
                      customPhrase={customPhrase}
                      activePreviewId={preview.activePreviewId}
                      activeSceneRole={preview.activeSceneRole}
                      previewStatus={preview.status}
                      onSelectRole={setActiveRole}
                      onSwapVoices={handleSwapVoices}
                      onSelectSceneId={(id) => {
                        preview.stop();
                        setSelectedSceneId(id);
                      }}
                      onCustomPhraseChange={setCustomPhrase}
                      onPlayScene={handlePlayScene}
                      onPlayCustomPhrase={handlePlayCustomPhrase}
                    />

                    {/* Voice gallery */}
                    <section aria-label="Catálogo de vozes" className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-[14px] font-semibold text-[var(--fg)]">
                            Escolher voz para{' '}
                            <span className="text-[var(--accent)]">{activeRoleLabel}</span>
                          </h3>
                          <p className="text-xs text-[var(--muted)]">
                            Toque no cartão para selecionar ou no botão de play para ouvir.
                          </p>
                        </div>

                        {activeRole === 'dialogue' && (
                          <button
                            id="toggle-same-dialogue-voice"
                            type="button"
                            aria-pressed={usesSameVoice}
                            onClick={() => {
                              setDraft((prev) => ({
                                ...prev,
                                secondaryVoiceName: usesSameVoice
                                  ? draft.ttsProvider === 'edge'
                                    ? DEFAULT_EDGE_SECONDARY_VOICE
                                    : draft.ttsProvider === 'gemini'
                                      ? 'Charon'
                                      : browserVoices[1]?.id || resolvedNarratorId
                                  : '',
                              }));
                            }}
                            className={cn(
                              'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                              usesSameVoice
                                ? 'border-[var(--accent)] bg-[var(--highlight-bg)] text-[var(--accent)]'
                                : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--fg)] hover:bg-[var(--fill)]'
                            )}
                          >
                            Usar mesma voz do narrador
                          </button>
                        )}
                      </div>

                      {draft.ttsProvider === 'edge' && (
                        <div
                          role="group"
                          aria-label="Filtrar vozes por idioma"
                          className="flex flex-wrap items-center gap-1.5"
                        >
                          {EDGE_LOCALE_FILTERS.map((filter) => {
                            const active = localeFilter === filter.id;
                            return (
                              <button
                                key={filter.id}
                                id={`locale-filter-${filter.id}`}
                                type="button"
                                aria-pressed={active}
                                onClick={() => setLocaleFilter(filter.id)}
                                className={cn(
                                  'rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                                  active
                                    ? 'bg-[var(--fg)] text-[var(--bg)]'
                                    : 'bg-[var(--fill)] text-[var(--muted)] hover:bg-[var(--fill-strong)] hover:text-[var(--fg)]'
                                )}
                              >
                                <span>{filter.label}</span>
                                <span className="ml-1.5 opacity-70 tabular-nums">
                                  {edgeLocaleCounts[filter.id]}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {filteredCatalog.length > 0 ? (
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          {filteredCatalog.map((voice) => {
                            const isNarrator = resolvedNarratorId === voice.id;
                            const isDialogue = !usesSameVoice && resolvedDialogueId === voice.id;
                            const isSelectedForActiveRole =
                              activeRole === 'narrator' ? isNarrator : isDialogue;
                            const cardPreviewStatus =
                              preview.activePreviewId === voice.id ? preview.status : 'idle';

                            return (
                              <VoiceCatalogCard
                                key={voice.id}
                                voice={voice}
                                isNarrator={isNarrator}
                                isDialogue={isDialogue}
                                isSelectedForActiveRole={isSelectedForActiveRole}
                                showLocaleBadge={
                                  draft.ttsProvider === 'edge' || draft.ttsProvider === 'browser'
                                }
                                previewStatus={cardPreviewStatus}
                                activeRoleLabel={activeRoleLabel}
                                onSelect={() => handleAssignVoice(voice.id)}
                                onPreview={() => handlePreviewVoice(voice)}
                              />
                            );
                          })}
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-[var(--line)] bg-[var(--fill)]/50 px-4 py-5 text-center text-sm text-[var(--muted)]">
                          {draft.ttsProvider === 'browser'
                            ? 'Nenhuma voz offline foi listada por este navegador. O VoxLibro usará a voz padrão do sistema.'
                            : 'Nenhuma voz encontrada para este filtro.'}
                        </div>
                      )}
                    </section>
                  </>
                )}

                {/* OpenAI-compatible custom TTS server */}
                {draft.ttsProvider === 'openai-compatible' && (
                  <section className="space-y-3.5 rounded-2xl border border-[var(--line)] bg-[var(--bg)]/45 p-4">
                    <div className="space-y-1.5">
                      <FieldLabel htmlFor="custom-tts-url">
                        URL base do servidor TTS (/v1)
                      </FieldLabel>
                      <Input
                        id="custom-tts-url"
                        type="url"
                        placeholder="https://meu-tts.trycloudflare.com/v1"
                        value={draft.customTtsBaseUrl}
                        onChange={(e) => setDraft({ ...draft, customTtsBaseUrl: e.target.value })}
                      />
                      <p className="text-xs leading-relaxed text-[var(--muted)]">
                        Compatível com VoiceStudio, Kokoro-FastAPI, Orpheus-FastAPI ou OpenAI. Para
                        uso no celular, exponha via Cloudflare Tunnel ou Tailscale Funnel.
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
                        <FieldLabel htmlFor="custom-tts-key">
                          API key do servidor (opcional)
                        </FieldLabel>
                        <div className="relative">
                          <Input
                            id="custom-tts-key"
                            type={showCustomTtsKey ? 'text' : 'password'}
                            autoComplete="off"
                            className="pr-10"
                            value={creds.customTtsApiKey}
                            onChange={(e) =>
                              setCreds({ ...creds, customTtsApiKey: e.target.value })
                            }
                          />
                          <button
                            type="button"
                            onClick={() => setShowCustomTtsKey((v) => !v)}
                            aria-label={showCustomTtsKey ? 'Ocultar chave' : 'Mostrar chave'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 grid h-7 w-7 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--fill)] hover:text-[var(--fg)] transition-colors cursor-pointer"
                          >
                            {showCustomTtsKey ? (
                              <EyeOff className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Eye className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <FieldLabel htmlFor="custom-tts-voice">Voz do narrador</FieldLabel>
                        <Input
                          id="custom-tts-voice"
                          value={draft.voiceName}
                          onChange={(e) => setDraft({ ...draft, voiceName: e.target.value })}
                          placeholder="pf_dora / Aoede"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <FieldLabel htmlFor="custom-tts-voice-secondary">
                          Voz para diálogos (opcional)
                        </FieldLabel>
                        <Input
                          id="custom-tts-voice-secondary"
                          value={draft.secondaryVoiceName}
                          onChange={(e) =>
                            setDraft({ ...draft, secondaryVoiceName: e.target.value })
                          }
                          placeholder="Vazio usa a mesma do narrador"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button
                        id="custom-tts-preview-btn"
                        variant="tinted"
                        size="sm"
                        onClick={() => {
                          setTestResult(null);
                          if (!ensureProviderReadyForAudio()) return;
                          void preview.playSingleVoice({
                            previewId: 'custom-server',
                            voiceName: draft.voiceName || 'pf_dora',
                            text: 'Uma noite destas, vindo da cidade, encontrei no trem um rapaz que eu conhecia de vista.',
                            language: 'pt-BR',
                            settings: draft,
                            credentials: creds,
                          });
                        }}
                      >
                        {preview.activePreviewId === 'custom-server' &&
                        preview.status === 'loading' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : preview.activePreviewId === 'custom-server' &&
                          preview.status === 'playing' ? (
                          <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                        ) : (
                          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        )}
                        <span>
                          {preview.activePreviewId === 'custom-server' &&
                          preview.status !== 'idle'
                            ? 'Parar prévia'
                            : 'Ouvir prévia'}
                        </span>
                      </Button>

                      <Button
                        id="custom-tts-test-btn"
                        variant="secondary"
                        size="sm"
                        disabled={testingKind !== null}
                        onClick={() => void handleTest('tts')}
                      >
                        {testingKind === 'tts' && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        )}
                        <span>Testar servidor</span>
                      </Button>
                    </div>
                  </section>
                )}
              </>
            ) : (
              /* Direction & Style Tab */
              <>
                {/* Narration style presets + custom instruction */}
                <section aria-label="Estilo de narração" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[14px] font-semibold text-[var(--fg)]">
                        Estilo de narração
                      </h3>
                      <p className="text-xs text-[var(--muted)]">
                        Define cadência, pausas e expressividade na direção e em vozes expressivas.
                      </p>
                    </div>

                    <Button
                      id="preview-style-btn"
                      variant={isStylePreviewActive ? 'default' : 'tinted'}
                      size="sm"
                      onClick={handlePreviewStyle}
                      className="h-8 gap-1.5"
                    >
                      {isStylePreviewActive && preview.status === 'loading' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : isStylePreviewActive && preview.status === 'playing' ? (
                        <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                      ) : (
                        <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      )}
                      <span>
                        {isStylePreviewActive ? 'Parar' : `Ouvir (${narratorMeta.label})`}
                      </span>
                    </Button>
                  </div>

                  <div
                    role="group"
                    aria-label="Estilos prontos de narração"
                    className="flex flex-wrap gap-1.5"
                  >
                    {NARRATION_STYLE_PRESETS.map((preset) => {
                      const active = activeStylePreset?.id === preset.id;
                      return (
                        <button
                          key={preset.id}
                          id={`style-preset-${preset.id}`}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            setDraft((prev) => ({ ...prev, narrationStyle: preset.prompt }))
                          }
                          className={cn(
                            'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                            active
                              ? 'border-[var(--accent)] bg-[var(--highlight-bg)] text-[var(--accent)]'
                              : 'border-[var(--line)] bg-[var(--surface)] text-[var(--fg)] hover:bg-[var(--fill)]'
                          )}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  {activeStylePreset && (
                    <p className="text-xs text-[var(--muted)]">{activeStylePreset.summary}</p>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <FieldLabel htmlFor="narration-style">Instrução de estilo</FieldLabel>
                      <span className="text-xs text-[var(--muted)] tabular-nums">
                        {draft.narrationStyle.length} / 240
                      </span>
                    </div>
                    <Textarea
                      id="narration-style"
                      rows={3}
                      maxLength={240}
                      value={draft.narrationStyle}
                      onChange={(e) => setDraft({ ...draft, narrationStyle: e.target.value })}
                      placeholder="Descreva o ritmo, a emoção e as pausas desejadas para a leitura…"
                    />
                  </div>
                </section>

                {/* AI Direction */}
                <section
                  aria-label="Direção de entonação"
                  className="space-y-3.5 border-t border-[var(--line)] pt-5"
                >
                  <div className="flex items-center justify-between gap-4 rounded-2xl bg-[var(--fill)] px-4 py-3.5">
                    <div className="min-w-0">
                      <label
                        htmlFor="toggle-ai-direction"
                        className="text-sm font-semibold cursor-pointer"
                      >
                        Análise de diálogos e pausas por IA
                      </label>
                      <p className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">
                        Opcional. Gera notas de entonação por parágrafo e separa personagens. Sem
                        ela, o modo gratuito já distingue narrador e travessões automaticamente.
                      </p>
                    </div>
                    <Switch
                      id="toggle-ai-direction"
                      checked={directionEnabled}
                      onCheckedChange={handleToggleDirection}
                    />
                  </div>

                  {/* Live editorial preview of direction notes */}
                  <div className="rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-3.5 sm:p-4">
                    <div className="text-xs text-[var(--muted)] mb-2">
                      {directionEnabled
                        ? 'Como a direção aparece no leitor'
                        : 'Leitura sem direção por IA'}
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[148px_1fr] sm:gap-4 items-baseline">
                      <div className="text-xs italic leading-snug text-[var(--muted)]">
                        {directionEnabled
                          ? activeStylePreset?.sampleDirectionNote ||
                            'Tom reflexivo, cadência pausada e íntima'
                          : 'Separação automática por travessão'}
                      </div>
                      <p className="font-editorial text-[15px] leading-relaxed text-[var(--fg)]">
                        Uma noite destas, vindo da cidade para o Engenho Novo, encontrei no trem um
                        rapaz aqui do bairro.
                      </p>
                    </div>
                  </div>

                  {directionEnabled && (
                    <div className="space-y-3.5 rounded-2xl border border-[var(--line)] bg-[var(--bg)]/45 p-4">
                      <div className="space-y-1.5">
                        <FieldLabel>Motor do diretor</FieldLabel>
                        <SegmentedControl
                          ariaLabel="Motor do diretor de entonação"
                          fullWidth
                          value={draft.llmProvider === 'ollama' ? 'ollama' : 'gemini'}
                          onChange={(next) =>
                            handleLlmProviderChange(next as UserAiSettings['llmProvider'])
                          }
                          options={[
                            { value: 'gemini', label: 'Gemini (nuvem)' },
                            { value: 'ollama', label: 'Ollama (local)' },
                          ]}
                        />
                      </div>

                      {draft.llmProvider === 'gemini' && (
                        <>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                              <FieldLabel htmlFor="direction-gemini-api-key">
                                Chave da API do Gemini
                              </FieldLabel>
                              <div className="relative">
                                <Input
                                  id="direction-gemini-api-key"
                                  type={showGeminiKey ? 'text' : 'password'}
                                  autoComplete="off"
                                  className="pr-10"
                                  placeholder={
                                    hasServerGeminiKey
                                      ? 'Opcional (chave padrão ativa)'
                                      : 'Cole sua chave AIza…'
                                  }
                                  value={creds.geminiApiKey}
                                  onChange={(e) =>
                                    setCreds({ ...creds, geminiApiKey: e.target.value })
                                  }
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowGeminiKey((v) => !v)}
                                  aria-label={showGeminiKey ? 'Ocultar chave' : 'Mostrar chave'}
                                  className="absolute right-2 top-1/2 -translate-y-1/2 grid h-7 w-7 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--fill)] hover:text-[var(--fg)] transition-colors cursor-pointer"
                                >
                                  {showGeminiKey ? (
                                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                                  ) : (
                                    <Eye className="h-4 w-4" aria-hidden="true" />
                                  )}
                                </button>
                              </div>
                            </div>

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
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={testingKind !== null}
                              onClick={() => void handleTest('llm')}
                            >
                              {testingKind === 'llm' && (
                                <Loader2
                                  className="h-3.5 w-3.5 animate-spin"
                                  aria-hidden="true"
                                />
                              )}
                              <span>Testar diretor</span>
                            </Button>

                            <Button
                              variant="link"
                              size="sm"
                              disabled={loadingModels}
                              onClick={() => void handleDiscoverGeminiModels()}
                            >
                              {loadingModels && (
                                <Loader2
                                  className="h-3.5 w-3.5 animate-spin"
                                  aria-hidden="true"
                                />
                              )}
                              <span>Carregar modelos da chave</span>
                            </Button>
                          </div>
                        </>
                      )}

                      {draft.llmProvider === 'ollama' && (
                        <>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                              <FieldLabel htmlFor="ollama-model">Modelo Ollama</FieldLabel>
                              <Input
                                id="ollama-model"
                                value={draft.llmModel}
                                onChange={(e) => setDraft({ ...draft, llmModel: e.target.value })}
                                placeholder="llama3.2 / qwen2.5:7b"
                              />
                            </div>

                            <div className="space-y-1.5">
                              <FieldLabel htmlFor="ollama-base-url">
                                URL do servidor Ollama
                              </FieldLabel>
                              <Input
                                id="ollama-base-url"
                                type="url"
                                value={draft.ollamaBaseUrl}
                                onChange={(e) =>
                                  setDraft({ ...draft, ollamaBaseUrl: e.target.value })
                                }
                                placeholder="https://meu-ollama.trycloudflare.com"
                              />
                            </div>
                          </div>

                          <p className="text-xs leading-relaxed text-[var(--muted)]">
                            Exponha a porta 11434 via Cloudflare Tunnel ou Tailscale Funnel para uso
                            remoto.
                          </p>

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
                    </div>
                  )}
                </section>
              </>
            )}

            {/* Inline status or error banner */}
            {statusBanner && (
              <div
                role={statusBanner.ok ? 'status' : 'alert'}
                className={cn(
                  'flex items-start justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed',
                  statusBanner.ok
                    ? 'bg-[var(--success-soft)] text-[var(--success)]'
                    : 'bg-[var(--danger-soft)] text-[var(--danger)]'
                )}
              >
                <span>{statusBanner.detail}</span>
                <button
                  type="button"
                  aria-label="Fechar mensagem"
                  onClick={() => {
                    setTestResult(null);
                    preview.clearError();
                  }}
                  className="shrink-0 rounded-md p-0.5 opacity-75 hover:opacity-100 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          {/* Sticky Footer */}
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] bg-[var(--surface)] px-5 py-3.5 sm:px-6">
            <div className="min-w-0 flex-1 text-xs text-[var(--muted)] truncate">
              <span className="font-medium text-[var(--fg)]">{narratorMeta.label}</span>
              {!usesSameVoice && <span> · {dialogueMeta.label}</span>}
              {isDirty && <span> · alterações pendentes</span>}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="secondary"
                onClick={() => {
                  preview.stop();
                  onClose();
                }}
              >
                Cancelar
              </Button>
              <Button id="settings-save-btn" type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>{saving ? 'Salvando…' : 'Salvar'}</span>
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
