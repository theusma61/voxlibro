import { useRef, useState } from 'react';
import { BookOpen, FileUp, Headphones, Loader2, Sparkles, Trash2 } from 'lucide-react';
import type { BookRecord } from '../../shared/domain/book';
import { SAMPLE_BOOK } from '../../shared/domain/sample-book';

interface LibraryViewProps {
  books: BookRecord[];
  isSignedIn: boolean;
  uploading: boolean;
  onUploadFile: (file: File) => void;
  onOpenBook: (book: BookRecord) => void;
  onDeleteBook: (book: BookRecord) => void;
  onOpenSettings: () => void;
}

export function LibraryView({
  books,
  isSignedIn,
  uploading,
  onUploadFile,
  onOpenBook,
  onDeleteBook,
  onOpenSettings,
}: LibraryViewProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (file) onUploadFile(file);
  };

  const renderBookCard = (book: BookRecord, isSample: boolean) => {
    const progressPct =
      book.chapterCount > 0
        ? Math.min(100, Math.round(((book.currentChapterIndex + 1) / book.chapterCount) * 100))
        : 0;
    const estMinutes = Math.max(1, Math.round(book.totalWords / 155));

    return (
      <article key={book.id} className="book-card">
        <div className="book-card-top">
          <div
            className="book-spine"
            style={{
              background: `linear-gradient(155deg, hsl(${book.coverHue}, 48%, 34%), hsl(${book.coverHue}, 52%, 22%))`,
            }}
            aria-hidden="true"
          >
            <span className="book-spine-format">{book.sourceFormat}</span>
            <Headphones size={16} style={{ opacity: 0.85 }} />
          </div>

          <div className="book-meta">
            <h3 className="book-title">{book.title}</h3>
            <p className="book-author">{book.author}</p>
            <div className="book-stats" style={{ marginTop: 8 }}>
              <span>{book.chapterCount} cap.</span>
              <span>•</span>
              <span>~{estMinutes} min</span>
              {isSample && (
                <>
                  <span>•</span>
                  <span style={{ color: 'var(--accent)', fontWeight: 600 }}>Demo</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="progress-track" aria-label={`Progresso ${progressPct}%`}>
          <div className="progress-fill" style={{ width: `${progressPct}%` }} />
        </div>

        <div className="book-card-footer">
          <button
            id={`open-book-${book.id}`}
            type="button"
            className="btn btn-primary"
            onClick={() => onOpenBook(book)}
            style={{ flex: 1 }}
          >
            <BookOpen size={16} />
            <span>{book.currentSegmentIndex > 0 ? 'Continuar ouvindo' : 'Ler e ouvir'}</span>
          </button>
          {!isSample && (
            <button
              id={`delete-book-${book.id}`}
              type="button"
              className="btn btn-ghost btn-icon btn-danger-ghost"
              onClick={() => onDeleteBook(book)}
              aria-label={`Remover ${book.title}`}
              title="Remover livro"
            >
              <Trash2 size={17} />
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <section aria-label="Biblioteca de livros">
      <div className="library-hero">
        <div>
          <h1>Seus livros, narrados com emoção real.</h1>
          <p>
            Importe arquivos EPUB, PDF, TXT ou Markdown. Ouça no celular com destaque sincronizado,
            direção de entonação por IA (Gemini ou Ollama) e exportação para audiolivro completo.
          </p>
        </div>
        <button
          id="hero-configure-ai"
          type="button"
          className="btn btn-secondary"
          onClick={onOpenSettings}
        >
          <Sparkles size={16} />
          <span>Configurar Gemini / Ollama</span>
        </button>
      </div>

      <div
        className={`upload-zone ${dragging ? 'is-dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
      >
        <div className="upload-zone-info">
          <div className="upload-icon-wrap" aria-hidden="true">
            {uploading ? <Loader2 size={22} className="spinner" /> : <FileUp size={22} />}
          </div>
          <div>
            <h2>{uploading ? 'Processando e organizando capítulos...' : 'Importar novo livro'}</h2>
            <p>
              Arraste um arquivo <strong>.epub</strong>, <strong>.pdf</strong>, <strong>.txt</strong> ou{' '}
              <strong>.md</strong> (até 20 MB).{' '}
              {!isSignedIn && 'Entraremos com sua conta Google ao salvar na sua biblioteca.'}
            </p>
          </div>
        </div>

        <div className="upload-actions">
          <input
            ref={inputRef}
            id="book-file-input"
            type="file"
            accept=".epub,.pdf,.txt,.md,.markdown"
            style={{ display: 'none' }}
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            id="btn-choose-book-file"
            type="button"
            className="btn btn-primary"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? <Loader2 size={16} className="spinner" /> : <FileUp size={16} />}
            <span>{uploading ? 'Importando...' : 'Escolher arquivo'}</span>
          </button>
        </div>
      </div>

      {books.length > 0 && (
        <div style={{ marginBottom: 34 }}>
          <div className="section-heading">
            <h2>Sua Biblioteca ({books.length})</h2>
          </div>
          <div className="book-grid">{books.map((b) => renderBookCard(b, false))}</div>
        </div>
      )}

      <div>
        <div className="section-heading">
          <h2>Experimente Agora (Texto Literário Demonstrativo)</h2>
        </div>
        <div className="book-grid">{renderBookCard(SAMPLE_BOOK, true)}</div>
      </div>
    </section>
  );
}
