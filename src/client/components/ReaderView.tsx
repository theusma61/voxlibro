import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  List,
  Loader2,
  Minus,
  Plus,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { BookRecord, ChapterRecord } from '../../shared/domain/book';
import type { ReaderTheme } from '../../shared/domain/settings';
import type { ReaderPlayerState } from '../hooks/useReaderPlayer';

interface ReaderViewProps {
  book: BookRecord;
  chapters: ChapterRecord[];
  player: ReaderPlayerState;
  theme: ReaderTheme;
  fontSize: number;
  directingChapter: boolean;
  onChangeTheme: (theme: ReaderTheme) => void;
  onChangeFontSize: (size: number) => void;
  onDirectCurrentChapter: () => void;
  onOpenExport: () => void;
}

export function ReaderView({
  book,
  chapters,
  player,
  theme,
  fontSize,
  directingChapter,
  onChangeTheme,
  onChangeFontSize,
  onDirectCurrentChapter,
  onOpenExport,
}: ReaderViewProps) {
  const [showMobileChapters, setShowMobileChapters] = useState(false);
  const [showDirectorCues, setShowDirectorCues] = useState(true);
  const activeSegmentRef = useRef<HTMLDivElement | null>(null);

  const activeChapter = chapters[player.chapterIndex];

  // Auto-scroll smoothly to the currently spoken segment
  useEffect(() => {
    if (player.status === 'playing' || player.status === 'loading') {
      activeSegmentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [player.chapterIndex, player.segmentIndex, player.status]);

  if (!activeChapter) {
    return (
      <div className="alert-banner alert-info">
        <span>Carregando capítulos de {book.title}...</span>
      </div>
    );
  }

  return (
    <div className="reader-layout">
      <aside
        className={`chapter-sidebar ${showMobileChapters ? '' : 'mobile-hidden'}`}
        aria-label="Índice de capítulos"
      >
        <div className="chapter-sidebar-header">
          <h2 className="chapter-sidebar-title">Capítulos ({chapters.length})</h2>
        </div>
        <ul className="chapter-list">
          {chapters.map((ch) => (
            <li key={ch.id}>
              <button
                type="button"
                className={`chapter-item ${ch.index === player.chapterIndex ? 'is-active' : ''}`}
                onClick={() => {
                  player.selectChapter(ch.index);
                  setShowMobileChapters(false);
                }}
              >
                <span className="chapter-item-name">{ch.title}</span>
                {ch.directed && (
                  <Sparkles size={13} style={{ flexShrink: 0, opacity: 0.85 }} aria-label="Dirigido por IA" />
                )}
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <article className="reader-canvas" aria-label="Texto do livro">
        <div className="reader-toolbar">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <button
              id="reader-toggle-chapters"
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowMobileChapters((prev) => !prev)}
            >
              <List size={15} />
              <span>Capítulos</span>
            </button>

            <button
              id="reader-direct-chapter"
              type="button"
              className="btn btn-secondary"
              disabled={directingChapter}
              onClick={onDirectCurrentChapter}
              title="Analisa diálogos, pausas e emoções deste capítulo com Gemini ou Ollama"
            >
              {directingChapter ? (
                <Loader2 size={15} className="spinner" />
              ) : (
                <Sparkles size={15} />
              )}
              <span>
                {directingChapter
                  ? 'Dirigindo entonação...'
                  : activeChapter.directed
                    ? 'Redirigir entonação'
                    : 'Dirigir entonação (IA)'}
              </span>
            </button>

            <button
              id="reader-open-export"
              type="button"
              className="btn btn-secondary"
              onClick={onOpenExport}
            >
              <Download size={15} />
              <span>Exportar Audiolivro</span>
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div className="theme-pills" role="group" aria-label="Tema de leitura">
              {(['paper', 'sepia', 'ink'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`theme-pill ${theme === t ? 'is-active' : ''}`}
                  onClick={() => onChangeTheme(t)}
                >
                  {t === 'paper' ? 'Papel' : t === 'sepia' ? 'Sépia' : 'Noite'}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn btn-ghost btn-icon"
              aria-label="Diminuir fonte"
              onClick={() => onChangeFontSize(Math.max(14, fontSize - 1))}
            >
              <Minus size={15} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              aria-label="Aumentar fonte"
              onClick={() => onChangeFontSize(Math.min(28, fontSize + 1))}
            >
              <Plus size={15} />
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 8,
          }}
        >
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>
            {book.title} • {book.author}
          </span>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ fontSize: '0.76rem', padding: '4px 8px' }}
            onClick={() => setShowDirectorCues((v) => !v)}
          >
            {showDirectorCues ? 'Ocultar notas de direção' : 'Mostrar notas de direção'}
          </button>
        </div>

        <h1 className="reader-chapter-heading">{activeChapter.title}</h1>

        <div className="segment-list">
          {activeChapter.segments.map((seg, idx) => {
            const isCurrent = idx === player.segmentIndex;
            const isCached = player.cachedSegmentIds.has(seg.id);
            return (
              <div
                key={seg.id}
                ref={isCurrent ? activeSegmentRef : null}
                role="button"
                tabIndex={0}
                className={`segment-block ${isCurrent ? 'is-current' : ''} ${
                  seg.speaker === 'dialogue' ? 'is-dialogue' : ''
                }`}
                style={{ fontSize: `${fontSize}px` }}
                onClick={() => player.playSegment(player.chapterIndex, idx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    player.playSegment(player.chapterIndex, idx);
                  }
                }}
              >
                {showDirectorCues && (seg.speaker === 'dialogue' || seg.styleHint || isCached || isCurrent) && (
                  <div className="segment-cue-bar">
                    {isCurrent && (
                      <span className="cue-tag cue-tag-dialogue">
                        <Volume2 size={11} />
                        {player.status === 'loading' ? 'Sintetizando...' : 'Lendo agora'}
                      </span>
                    )}
                    {seg.speaker === 'dialogue' && (
                      <span className="cue-tag cue-tag-dialogue">
                        {seg.speakerName ? `Diálogo · ${seg.speakerName}` : 'Diálogo'}
                      </span>
                    )}
                    {isCached && (
                      <span className="cue-tag cue-tag-cached" title="Salvo em cache neste dispositivo">
                        <CheckCircle2 size={11} /> Offline
                      </span>
                    )}
                    {seg.styleHint && <span className="cue-hint">{seg.styleHint}</span>}
                  </div>
                )}
                <span>{seg.text}</span>
              </div>
            );
          })}
        </div>
      </article>
    </div>
  );
}
