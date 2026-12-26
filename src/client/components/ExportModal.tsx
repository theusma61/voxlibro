import { useRef, useState } from 'react';
import { CheckCircle2, Download, FileAudio, X } from 'lucide-react';
import type { BookRecord, ChapterRecord } from '../../shared/domain/book';
import type { LocalSecretCredentials, UserAiSettings } from '../../shared/domain/settings';
import {
  buildAudioCacheKey,
  getCachedAudioBlob,
  putCachedAudioBlob,
} from '../audio/audio-cache';
import {
  compileAudiobookWav,
  formatCueSheet,
  formatTimestamp,
  type ExportAudioClip,
} from '../audio/wav-compiler';
import { synthesizeSegmentAudio } from '../services/api-client';

interface ExportModalProps {
  book: BookRecord;
  chapters: ChapterRecord[];
  settings: UserAiSettings;
  credentials: LocalSecretCredentials;
  hasServerGeminiKey: boolean;
  onClose: () => void;
}

export function ExportModal({
  book,
  chapters,
  settings,
  credentials,
  hasServerGeminiKey,
  onClose,
}: ExportModalProps) {
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(
    () => new Set(chapters.map((c) => c.index))
  );
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0, label: '' });
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    audioUrl: string;
    cueText: string;
    durationSeconds: number;
    fileName: string;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const toggleChapter = (index: number) => {
    setSelectedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const canExportWithAi =
    settings.ttsProvider === 'edge' ||
    settings.ttsProvider === 'openai-compatible' ||
    (settings.ttsProvider === 'gemini' &&
      (Boolean(credentials.geminiApiKey.trim()) || hasServerGeminiKey));

  const startExport = async () => {
    if (!canExportWithAi) {
      setError(
        'Para exportar um arquivo de audiolivro, selecione Edge Neural (gratuito), Gemini TTS (com chave da API) ou um servidor TTS compatível em Configurações.'
      );
      return;
    }

    const chosenChapters = chapters.filter((c) => selectedIndices.has(c.index));
    if (chosenChapters.length === 0) {
      setError('Selecione ao menos um capítulo para exportar.');
      return;
    }

    const totalSegments = chosenChapters.reduce((sum, ch) => sum + ch.segments.length, 0);
    setExporting(true);
    setError(null);
    if (result?.audioUrl) URL.revokeObjectURL(result.audioUrl);
    setResult(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const clips: ExportAudioClip[] = [];
      let completed = 0;

      for (const ch of chosenChapters) {
        for (let segIdx = 0; segIdx < ch.segments.length; segIdx += 1) {
          if (controller.signal.aborted) throw new Error('Exportação cancelada.');

          const seg = ch.segments[segIdx];
          setProgress({
            done: completed,
            total: totalSegments,
            label: `${ch.title} — trecho ${segIdx + 1}/${ch.segments.length}`,
          });

          const voice =
            seg.speaker === 'dialogue' && settings.secondaryVoiceName
              ? settings.secondaryVoiceName
              : settings.voiceName;

          const cacheKey = buildAudioCacheKey({
            bookId: book.id,
            segmentId: seg.id,
            provider: settings.ttsProvider,
            model: settings.ttsModel,
            voiceName: voice,
            styleHint: seg.styleHint,
          });

          let blob = await getCachedAudioBlob(cacheKey);
          if (!blob) {
            blob = await synthesizeSegmentAudio({
              segment: seg,
              language: book.language,
              settings,
              credentials,
              signal: controller.signal,
            });
            void putCachedAudioBlob(cacheKey, book.id, blob);
          }

          clips.push({
            blob,
            pauseAfterMs: segIdx === ch.segments.length - 1 ? 850 : seg.pauseAfterMs ?? 320,
            chapterTitle: segIdx === 0 ? ch.title : undefined,
          });

          completed += 1;
          setProgress({
            done: completed,
            total: totalSegments,
            label: `${ch.title} — trecho ${segIdx + 1}/${ch.segments.length}`,
          });
        }
      }

      setProgress({
        done: totalSegments,
        total: totalSegments,
        label: 'Unificando capítulos em audiolivro WAV...',
      });

      const compiled = await compileAudiobookWav(clips);
      const audioUrl = URL.createObjectURL(compiled.wavBlob);
      const safeName = book.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 60);

      setResult({
        audioUrl,
        cueText: formatCueSheet(book.title, compiled.chapterMarkers),
        durationSeconds: compiled.durationSeconds,
        fileName: `${safeName || 'audiolivro'}.wav`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao exportar audiolivro.');
    } finally {
      setExporting(false);
      abortRef.current = null;
    }
  };

  const downloadCueFile = () => {
    if (!result) return;
    const blob = new Blob([result.cueText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = result.fileName.replace(/\.wav$/i, '-capitulos.txt');
    a.click();
    URL.revokeObjectURL(url);
  };

  const pct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="export-title">
      <div className="modal-panel">
        <div className="modal-header">
          <h2 id="export-title">Exportar Audiolivro</h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
            aria-label="Fechar exportação"
          >
            <X size={20} />
          </button>
        </div>

        <p style={{ marginTop: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Trechos já ouvidos são reaproveitados automaticamente do cache do seu dispositivo para
          economizar sua cota de IA e acelerar a geração.
        </p>

        {error && (
          <div className="alert-banner alert-danger" role="alert">
            <span>{error}</span>
          </div>
        )}

        <div className="form-section">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 10,
            }}
          >
            <h3 style={{ margin: 0 }}>Capítulos ({selectedIndices.size}/{chapters.length})</h3>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ fontSize: '0.78rem', padding: '4px 8px' }}
              disabled={exporting}
              onClick={() =>
                setSelectedIndices(
                  selectedIndices.size === chapters.length
                    ? new Set()
                    : new Set(chapters.map((c) => c.index))
                )
              }
            >
              {selectedIndices.size === chapters.length ? 'Desmarcar todos' : 'Selecionar todos'}
            </button>
          </div>

          <div
            style={{
              maxHeight: 220,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              padding: 8,
              background: 'var(--bg-page)',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border)',
            }}
          >
            {chapters.map((ch) => (
              <label
                key={ch.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  fontSize: '0.86rem',
                  cursor: 'pointer',
                  padding: '4px 6px',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <input
                    type="checkbox"
                    disabled={exporting}
                    checked={selectedIndices.has(ch.index)}
                    onChange={() => toggleChapter(ch.index)}
                    style={{ accentColor: 'var(--accent)' }}
                  />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {ch.title}
                  </span>
                </span>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', flexShrink: 0 }}>
                  {ch.segments.length} trechos
                </span>
              </label>
            ))}
          </div>
        </div>

        {exporting && (
          <div style={{ marginTop: 14 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.8rem',
                marginBottom: 6,
                color: 'var(--text-secondary)',
              }}
            >
              <span>{progress.label}</span>
              <span>{pct}%</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}

        {result && (
          <div className="alert-banner alert-success" style={{ flexDirection: 'column', marginTop: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
              <CheckCircle2 size={18} />
              <span>
                Audiolivro pronto ({formatTimestamp(result.durationSeconds)})!
              </span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 8 }}>
              <a
                href={result.audioUrl}
                download={result.fileName}
                className="btn btn-primary"
                style={{ textDecoration: 'none' }}
              >
                <Download size={16} />
                <span>Baixar Áudio (.wav)</span>
              </a>
              <button type="button" className="btn btn-secondary" onClick={downloadCueFile}>
                <FileAudio size={16} />
                <span>Baixar Índice de Capítulos (.txt)</span>
              </button>
            </div>
          </div>
        )}

        <div className="modal-footer">
          {exporting ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => abortRef.current?.abort()}
            >
              Cancelar geração
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Fechar
              </button>
              <button
                id="export-start-btn"
                type="button"
                className="btn btn-primary"
                onClick={() => void startExport()}
              >
                <Download size={16} />
                <span>Gerar Audiolivro</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
