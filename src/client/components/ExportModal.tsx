import { useRef, useState } from 'react';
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
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';

interface ExportModalProps {
  open: boolean;
  book: BookRecord;
  chapters: ChapterRecord[];
  settings: UserAiSettings;
  credentials: LocalSecretCredentials;
  hasServerGeminiKey: boolean;
  onClose: () => void;
}

export function ExportModal({
  open,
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
        'Para exportar um arquivo de audiolivro, selecione um provedor de voz em Vozes e narração.'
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
        label: 'Unificando capítulos em audiolivro WAV…',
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

  const handleClose = () => {
    abortRef.current?.abort();
    onClose();
  };

  const pct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && handleClose()}>
      <DialogContent aria-labelledby="export-title">
        <DialogHeader>
          <DialogTitle id="export-title">Exportar audiolivro</DialogTitle>
          <DialogDescription>
            Trechos já ouvidos são reaproveitados do cache deste dispositivo para acelerar a
            geração.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl bg-[var(--danger-soft)] px-3.5 py-2.5 text-[13px] text-[var(--danger)]"
          >
            {error}
          </div>
        )}

        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[14px] font-semibold tabular-nums">
              Capítulos ({selectedIndices.size}/{chapters.length})
            </h3>
            <Button
              variant="link"
              size="sm"
              disabled={exporting || chapters.length === 0}
              onClick={() =>
                setSelectedIndices(
                  selectedIndices.size === chapters.length
                    ? new Set()
                    : new Set(chapters.map((c) => c.index))
                )
              }
            >
              {selectedIndices.size === chapters.length ? 'Desmarcar todos' : 'Selecionar todos'}
            </Button>
          </div>

          <div className="max-h-[240px] overflow-y-auto thin-scroll rounded-xl border border-[var(--line)] bg-[var(--bg)] p-2 space-y-1">
            {chapters.length === 0 ? (
              <p className="px-2 py-4 text-center text-sm text-[var(--muted)]">
                Carregando capítulos…
              </p>
            ) : (
              chapters.map((ch) => (
                <label
                  key={ch.id}
                  className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 text-sm hover:bg-[var(--fill)] cursor-pointer transition-colors"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Checkbox
                      disabled={exporting}
                      checked={selectedIndices.has(ch.index)}
                      onCheckedChange={() => toggleChapter(ch.index)}
                    />
                    <span className="truncate">{ch.title}</span>
                  </span>
                  <span className="shrink-0 text-xs text-[var(--muted)] tabular-nums">
                    {ch.segments.length} trechos
                  </span>
                </label>
              ))
            )}
          </div>
        </div>

        {exporting && (
          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs text-[var(--muted)] tabular-nums">
              <span className="truncate">{progress.label}</span>
              <span className="shrink-0">{pct}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--fill-strong)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-200"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}

        {result && (
          <div className="mt-4 space-y-3 rounded-xl bg-[var(--success-soft)] p-3.5 text-[var(--success)]">
            <div className="text-sm font-semibold tabular-nums">
              Audiolivro pronto ({formatTimestamp(result.durationSeconds)})
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <a href={result.audioUrl} download={result.fileName}>
                  Baixar áudio (.wav)
                </a>
              </Button>
              <Button variant="secondary" onClick={downloadCueFile}>
                Baixar índice (.txt)
              </Button>
            </div>
          </div>
        )}

        <DialogFooter>
          {exporting ? (
            <Button variant="secondary" onClick={() => abortRef.current?.abort()}>
              Cancelar geração
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={handleClose}>
                Fechar
              </Button>
              <Button
                id="export-start-btn"
                disabled={chapters.length === 0}
                onClick={() => void startExport()}
              >
                Gerar audiolivro
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
