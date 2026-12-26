import { Gauge, Loader2, Pause, Play, SkipBack, SkipForward, Square } from 'lucide-react';
import type { BookRecord, ChapterRecord } from '../../shared/domain/book';
import type { TtsProviderId } from '../../shared/domain/settings';
import type { ReaderPlayerState } from '../hooks/useReaderPlayer';

interface AudioPlayerBarProps {
  book: BookRecord;
  chapters: ChapterRecord[];
  player: ReaderPlayerState;
  activeProvider: TtsProviderId;
  activeVoice: string;
}

export function AudioPlayerBar({
  book,
  chapters,
  player,
  activeProvider,
  activeVoice,
}: AudioPlayerBarProps) {
  const chapter = chapters[player.chapterIndex];
  const totalSegmentsInChapter = chapter?.segments.length ?? 0;

  const shortVoice = activeVoice
    .replace(/^[a-z]{2}-[A-Z]{2}-/, '')
    .replace(/(Multilingual)?Neural$/, '');

  const providerLabel =
    activeProvider === 'edge'
      ? `Edge Neural (Grátis) · ${shortVoice}`
      : activeProvider === 'gemini'
        ? `Gemini · ${activeVoice}`
        : activeProvider === 'openai-compatible'
          ? `TTS Local/Custom · ${activeVoice}`
          : 'Voz do Navegador';

  return (
    <div className="player-dock" role="region" aria-label="Controles de narração">
      <div className="player-dock-inner">
        <div className="player-now-playing">
          <div className="player-book-title">{chapter?.title ?? book.title}</div>
          <div className="player-status-line">
            <span>
              Trecho {Math.min(player.segmentIndex + 1, Math.max(1, totalSegmentsInChapter))} de{' '}
              {totalSegmentsInChapter}
            </span>
            <span>•</span>
            <span>{providerLabel}</span>
            {activeProvider !== 'browser' && player.bufferedAheadCount > 0 && (
              <>
                <span>•</span>
                <span style={{ color: 'var(--success)', fontWeight: 600 }}>
                  +{player.bufferedAheadCount} pronto{player.bufferedAheadCount > 1 ? 's' : ''}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="player-controls">
          <button
            id="player-prev-segment"
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={() => player.stepSegment(-1)}
            aria-label="Trecho anterior"
            title="Trecho anterior"
          >
            <SkipBack size={20} />
          </button>

          <button
            id="player-toggle-play"
            type="button"
            className="play-fab"
            onClick={player.togglePlayPause}
            aria-label={player.status === 'playing' ? 'Pausar narração' : 'Iniciar narração'}
          >
            {player.status === 'loading' ? (
              <Loader2 size={22} className="spinner" />
            ) : player.status === 'playing' ? (
              <Pause size={22} />
            ) : (
              <Play size={22} style={{ marginLeft: 2 }} />
            )}
          </button>

          <button
            id="player-next-segment"
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={() => player.stepSegment(1)}
            aria-label="Próximo trecho"
            title="Próximo trecho"
          >
            <SkipForward size={20} />
          </button>
        </div>

        <div className="player-extras">
          <button
            id="player-speed-cycle"
            type="button"
            className="speed-chip"
            onClick={player.cyclePlaybackRate}
            title="Alterar velocidade de leitura"
          >
            {player.playbackRate.toFixed(2).replace(/\.00$/, '.0')}x
          </button>

          <button
            id="player-lockscreen-speed-toggle"
            type="button"
            className="speed-chip"
            onClick={player.toggleLockScreenSpeed}
            style={
              player.lockScreenSpeedEnabled
                ? { borderColor: 'var(--accent)', color: 'var(--accent)' }
                : undefined
            }
            title={
              player.lockScreenSpeedEnabled
                ? 'Tela bloqueada: botões ⏪ / ⏩ ajustam velocidade (-/+). Clique para usar apenas troca de trechos.'
                : 'Tela bloqueada: apenas troca de trechos. Clique para ativar controle de velocidade nos botões ⏪ / ⏩.'
            }
          >
            <Gauge size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            {player.lockScreenSpeedEnabled ? 'Tela bloq.: Vel.' : 'Tela bloq.: Trecho'}
          </button>

          {player.status !== 'idle' && (
            <button
              id="player-stop"
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={player.stop}
              aria-label="Parar narração"
              title="Parar"
            >
              <Square size={16} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
