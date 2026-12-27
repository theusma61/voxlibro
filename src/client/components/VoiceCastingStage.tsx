import { ArrowLeftRight, Loader2, Play, Square } from 'lucide-react';
import { VOICE_PREVIEW_SCENES } from '../../shared/domain/settings';
import type { PreviewPlaybackStatus, SceneRole } from '../hooks/useVoicePreview';
import { cn } from '@/lib/utils';
import { Button } from './ui/button';
import { Input } from './ui/input';

interface VoiceCastingStageProps {
  activeRole: SceneRole;
  narratorLabel: string;
  narratorTone?: string;
  dialogueLabel: string;
  dialogueTone?: string;
  usesSameVoice: boolean;
  canSwap: boolean;
  selectedSceneId: string;
  customPhrase: string;
  activePreviewId: string | null;
  activeSceneRole: SceneRole | null;
  previewStatus: PreviewPlaybackStatus;
  onSelectRole: (role: SceneRole) => void;
  onSwapVoices: () => void;
  onSelectSceneId: (sceneId: string) => void;
  onCustomPhraseChange: (value: string) => void;
  onPlayScene: () => void;
  onPlayCustomPhrase: () => void;
}

export function VoiceCastingStage({
  activeRole,
  narratorLabel,
  narratorTone,
  dialogueLabel,
  dialogueTone,
  usesSameVoice,
  canSwap,
  selectedSceneId,
  customPhrase,
  activePreviewId,
  activeSceneRole,
  previewStatus,
  onSelectRole,
  onSwapVoices,
  onSelectSceneId,
  onCustomPhraseChange,
  onPlayScene,
  onPlayCustomPhrase,
}: VoiceCastingStageProps) {
  const isCustomMode = selectedSceneId === 'custom';
  const currentScene =
    VOICE_PREVIEW_SCENES.find((s) => s.id === selectedSceneId) ?? VOICE_PREVIEW_SCENES[0];

  const isSceneActive = activePreviewId === 'scene' && previewStatus !== 'idle';
  const isCustomActive = activePreviewId === 'custom-phrase' && previewStatus !== 'idle';
  const isPrimaryPlayActive = isCustomMode ? isCustomActive : isSceneActive;
  const isLoading = isPrimaryPlayActive && previewStatus === 'loading';
  const isPlaying = isPrimaryPlayActive && previewStatus === 'playing';

  return (
    <div className="rounded-2xl bg-[var(--fill)] p-3 sm:p-3.5 space-y-3">
      {/* Interactive role casting slots */}
      <div
        role="group"
        aria-label="Elenco de vozes da leitura"
        className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 sm:gap-2"
      >
        <button
          id="role-slot-narrator"
          type="button"
          aria-pressed={activeRole === 'narrator'}
          onClick={() => onSelectRole('narrator')}
          className={cn(
            'min-w-0 rounded-xl border px-3 py-2.5 text-left transition-[background-color,border-color,box-shadow] duration-150 cursor-pointer',
            activeRole === 'narrator'
              ? 'border-[var(--accent)] bg-[var(--surface)] shadow-[var(--seg-shadow)]'
              : 'border-transparent bg-[var(--surface)]/55 hover:bg-[var(--surface)]'
          )}
        >
          <div className="flex items-center justify-between gap-1">
            <span
              className={cn(
                'text-xs font-medium',
                activeRole === 'narrator' ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
              )}
            >
              Narrador
            </span>
            {activeSceneRole === 'narrator' && isPlaying && (
              <span className="voice-eq text-[var(--accent)]" aria-hidden="true">
                <span className="voice-eq-bar" />
                <span className="voice-eq-bar" />
                <span className="voice-eq-bar" />
              </span>
            )}
          </div>
          <div className="mt-0.5 truncate text-sm font-semibold text-[var(--fg)]">
            {narratorLabel}
          </div>
          {narratorTone && (
            <div className="truncate text-xs text-[var(--muted)]">{narratorTone}</div>
          )}
        </button>

        <Button
          id="swap-voices-btn"
          variant="ghost"
          size="icon-sm"
          disabled={!canSwap}
          onClick={onSwapVoices}
          aria-label="Inverter voz do narrador e dos diálogos"
          title="Inverter vozes"
          className="h-8 w-8 rounded-full bg-[var(--surface)]/75 hover:bg-[var(--surface)]"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>

        <button
          id="role-slot-dialogue"
          type="button"
          aria-pressed={activeRole === 'dialogue'}
          onClick={() => onSelectRole('dialogue')}
          className={cn(
            'min-w-0 rounded-xl border px-3 py-2.5 text-left transition-[background-color,border-color,box-shadow] duration-150 cursor-pointer',
            activeRole === 'dialogue'
              ? 'border-[var(--accent)] bg-[var(--surface)] shadow-[var(--seg-shadow)]'
              : 'border-transparent bg-[var(--surface)]/55 hover:bg-[var(--surface)]'
          )}
        >
          <div className="flex items-center justify-between gap-1">
            <span
              className={cn(
                'text-xs font-medium',
                activeRole === 'dialogue' ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
              )}
            >
              Diálogos
            </span>
            {activeSceneRole === 'dialogue' && isPlaying && (
              <span className="voice-eq text-[var(--accent)]" aria-hidden="true">
                <span className="voice-eq-bar" />
                <span className="voice-eq-bar" />
                <span className="voice-eq-bar" />
              </span>
            )}
          </div>
          <div className="mt-0.5 truncate text-sm font-semibold text-[var(--fg)]">
            {usesSameVoice ? 'Mesma voz' : dialogueLabel}
          </div>
          <div className="truncate text-xs text-[var(--muted)]">
            {usesSameVoice ? `Segue ${narratorLabel}` : dialogueTone || 'Falas de personagens'}
          </div>
        </button>
      </div>

      {/* Interactive live scene audition */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label="Cena de teste" className="flex flex-wrap items-center gap-1">
            {VOICE_PREVIEW_SCENES.map((scene) => {
              const active = selectedSceneId === scene.id;
              return (
                <button
                  key={scene.id}
                  id={`scene-preset-${scene.id}`}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectSceneId(scene.id)}
                  className={cn(
                    'rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                    active
                      ? 'bg-[var(--highlight-bg)] text-[var(--accent)]'
                      : 'text-[var(--muted)] hover:bg-[var(--fill)] hover:text-[var(--fg)]'
                  )}
                >
                  {scene.label}
                </button>
              );
            })}
            <button
              id="scene-preset-custom"
              type="button"
              aria-pressed={isCustomMode}
              onClick={() => onSelectSceneId('custom')}
              className={cn(
                'rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                isCustomMode
                  ? 'bg-[var(--highlight-bg)] text-[var(--accent)]'
                  : 'text-[var(--muted)] hover:bg-[var(--fill)] hover:text-[var(--fg)]'
              )}
            >
              Frase livre
            </button>
          </div>

          <Button
            id="preview-scene-btn"
            variant={isPrimaryPlayActive ? 'default' : 'tinted'}
            size="sm"
            onClick={isCustomMode ? onPlayCustomPhrase : onPlayScene}
            disabled={isCustomMode && !customPhrase.trim()}
            className="h-8 gap-1.5 px-3"
          >
            {isLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : isPlaying ? (
              <Square className="h-3 w-3 fill-current" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            )}
            <span>
              {isLoading
                ? 'Gerando…'
                : isPlaying
                  ? 'Parar'
                  : isCustomMode
                    ? `Ouvir (${activeRole === 'narrator' ? narratorLabel : usesSameVoice ? narratorLabel : dialogueLabel})`
                    : 'Ouvir cena'}
            </span>
          </Button>
        </div>

        {isCustomMode ? (
          <div className="space-y-1.5">
            <Input
              id="custom-preview-phrase"
              value={customPhrase}
              maxLength={220}
              onChange={(e) => onCustomPhraseChange(e.target.value)}
              placeholder="Digite um trecho para ouvir na voz selecionada…"
              aria-label="Frase personalizada para prévia de voz"
              className="h-9 text-[13px]"
            />
            <p className="text-xs text-[var(--muted)]">
              Lida pela voz de{' '}
              <span className="font-medium text-[var(--fg)]">
                {activeRole === 'narrator' ? 'Narrador' : 'Diálogos'}
              </span>{' '}
              ({activeRole === 'narrator' ? narratorLabel : usesSameVoice ? narratorLabel : dialogueLabel}).
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            <div
              className={cn(
                'rounded-lg px-2.5 py-1.5 transition-colors',
                isSceneActive && activeSceneRole === 'narrator' && 'bg-[var(--highlight-bg)]'
              )}
            >
              <div className="text-[11px] font-medium text-[var(--muted)]">
                Narrador · {narratorLabel}
              </div>
              <p className="font-editorial text-[14px] sm:text-[14.5px] leading-relaxed text-[var(--fg)]">
                {currentScene.narratorText}
              </p>
            </div>

            <div
              className={cn(
                'rounded-lg px-2.5 py-1.5 transition-colors',
                isSceneActive && activeSceneRole === 'dialogue' && 'bg-[var(--highlight-bg)]'
              )}
            >
              <div className="text-[11px] font-medium text-[var(--muted)]">
                Diálogos · {usesSameVoice ? narratorLabel : dialogueLabel}
              </div>
              <p className="font-editorial text-[14px] sm:text-[14.5px] leading-relaxed text-[var(--fg)]">
                {currentScene.dialogueText}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
