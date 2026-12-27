import { Loader2, Play, Square } from 'lucide-react';
import type { VoiceOption } from '../../shared/domain/settings';
import { cn } from '@/lib/utils';

interface VoiceCatalogCardProps {
  voice: VoiceOption;
  isNarrator: boolean;
  isDialogue: boolean;
  isSelectedForActiveRole: boolean;
  showLocaleBadge?: boolean;
  previewStatus: 'idle' | 'loading' | 'playing';
  activeRoleLabel: string;
  onSelect: () => void;
  onPreview: () => void;
}

export function VoiceCatalogCard({
  voice,
  isNarrator,
  isDialogue,
  isSelectedForActiveRole,
  showLocaleBadge = false,
  previewStatus,
  activeRoleLabel,
  onSelect,
  onPreview,
}: VoiceCatalogCardProps) {
  const isPlaying = previewStatus === 'playing';
  const isLoading = previewStatus === 'loading';
  const isPreviewActive = isPlaying || isLoading;

  return (
    <div
      className={cn(
        'flex items-stretch rounded-2xl border bg-[var(--surface)] transition-[border-color,background-color] duration-150',
        isSelectedForActiveRole
          ? 'voice-card-selected'
          : 'border-[var(--line)] hover:border-[var(--line-strong)]'
      )}
    >
      <button
        id={`voice-card-${voice.id}`}
        type="button"
        aria-pressed={isSelectedForActiveRole}
        aria-label={`Selecionar ${voice.shortName} para ${activeRoleLabel}`}
        onClick={onSelect}
        className="flex-1 min-w-0 rounded-l-2xl px-3.5 py-3 text-left transition-colors hover:bg-[var(--fill)]/55 cursor-pointer"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[14.5px] font-semibold leading-tight text-[var(--fg)]">
            {voice.shortName}
          </span>

          {isPlaying && (
            <span className="voice-eq text-[var(--accent)]" aria-hidden="true">
              <span className="voice-eq-bar" />
              <span className="voice-eq-bar" />
              <span className="voice-eq-bar" />
            </span>
          )}

          {showLocaleBadge && (
            <span className="rounded-md bg-[var(--fill)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--muted)]">
              {voice.locale}
            </span>
          )}

          {isNarrator && (
            <span className="rounded-full bg-[var(--highlight-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
              Narrador
            </span>
          )}

          {isDialogue && (
            <span className="rounded-full bg-[var(--fill-strong)] px-2 py-0.5 text-[11px] font-semibold text-[var(--fg)]">
              Diálogos
            </span>
          )}
        </div>

        <p className="mt-1 text-[13px] leading-snug text-[var(--fg)]/85">{voice.tone}</p>
        <p className="mt-0.5 text-xs leading-snug text-[var(--muted)]">{voice.recommendedFor}</p>
      </button>

      <div className="flex items-center pr-3 pl-1">
        <button
          id={`voice-preview-${voice.id}`}
          type="button"
          onClick={onPreview}
          aria-pressed={isPreviewActive}
          aria-label={
            isPreviewActive
              ? `Parar prévia de ${voice.shortName}`
              : `Ouvir prévia de ${voice.shortName}`
          }
          title={isPreviewActive ? 'Parar prévia' : `Ouvir ${voice.shortName}`}
          className={cn(
            'grid h-9 w-9 shrink-0 place-items-center rounded-full transition-[transform,background-color,color] duration-150 active:scale-95 cursor-pointer',
            isPreviewActive
              ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
              : 'bg-[var(--fill)] text-[var(--fg)] hover:bg-[var(--fill-strong)]'
          )}
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : isPlaying ? (
            <Square className="h-3 w-3 fill-current" aria-hidden="true" />
          ) : (
            <Play className="h-3.5 w-3.5 fill-current ml-0.5" aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
}
