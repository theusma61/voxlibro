import path from 'node:path';
import express, { type Express } from 'express';
import { MultiUserConcurrencyLimiter } from './application/services/concurrency-limiter.js';
import { DirectNarrationUseCase } from './application/use-cases/direct-narration.use-case.js';
import { ParseDocumentUseCase } from './application/use-cases/parse-document.use-case.js';
import { SynthesizeSpeechUseCase } from './application/use-cases/synthesize-speech.use-case.js';
import { AiProviderFactory } from './infrastructure/ai/provider-factory.js';
import { FirebaseAuthVerifier } from './infrastructure/auth/firebase-admin.js';
import { createOptionalAuthMiddleware } from './infrastructure/http/middleware/auth.middleware.js';
import { errorHandlerMiddleware } from './infrastructure/http/middleware/error.middleware.js';
import { createRateLimitMiddleware } from './infrastructure/http/middleware/rate-limit.middleware.js';
import { createDocumentsRouter } from './infrastructure/http/routes/documents.routes.js';
import { createNarrationRouter } from './infrastructure/http/routes/narration.routes.js';
import { EpubDocumentParser } from './infrastructure/parsers/epub-parser.js';
import { PdfDocumentParser } from './infrastructure/parsers/pdf-parser.js';
import { TextDocumentParser } from './infrastructure/parsers/text-parser.js';

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Composition Root (Dependency Injection)
  const authVerifier = new FirebaseAuthVerifier();
  const providerFactory = new AiProviderFactory();

  // Tuned for 2+ concurrent users with rolling lookahead prefetch: 10 global, 4 per user
  const aiConcurrencyLimiter = new MultiUserConcurrencyLimiter({
    maxGlobal: 10,
    maxPerUser: 4,
    queueTimeoutMs: 30_000,
  });

  const parseDocumentUseCase = new ParseDocumentUseCase([
    new EpubDocumentParser(),
    new PdfDocumentParser(),
    new TextDocumentParser(),
  ]);
  const directNarrationUseCase = new DirectNarrationUseCase(aiConcurrencyLimiter);
  const synthesizeSpeechUseCase = new SynthesizeSpeechUseCase(aiConcurrencyLimiter);

  const authMiddleware = createOptionalAuthMiddleware(authVerifier);
  const aiRateLimiter = createRateLimitMiddleware({ windowMs: 60_000, maxRequests: 100 });
  const parseRateLimiter = createRateLimitMiddleware({ windowMs: 60_000, maxRequests: 15 });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      hasServerGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
      concurrency: aiConcurrencyLimiter.getStats(),
    });
  });

  app.use('/api/documents', authMiddleware, parseRateLimiter, createDocumentsRouter(parseDocumentUseCase));
  app.use(
    '/api/narration',
    authMiddleware,
    aiRateLimiter,
    createNarrationRouter({
      directNarrationUseCase,
      synthesizeSpeechUseCase,
      providerFactory,
    })
  );

  // Serve built PWA frontend
  const clientDistDir = path.resolve(process.cwd(), 'dist/client');
  app.use(express.static(clientDistDir, { index: false }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint não encontrado.' } });
      return;
    }
    res.sendFile(path.join(clientDistDir, 'index.html'), (err) => {
      if (err) next(err);
    });
  });

  app.use(errorHandlerMiddleware);
  return app;
}
