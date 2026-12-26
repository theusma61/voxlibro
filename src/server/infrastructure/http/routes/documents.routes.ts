import { Router } from 'express';
import multer from 'multer';
import { ValidationError } from '../../../../shared/domain/errors.js';
import { LIMITS } from '../../../../shared/validation/schemas.js';
import type { ParseDocumentUseCase } from '../../../application/use-cases/parse-document.use-case.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LIMITS.MAX_UPLOAD_BYTES, files: 1 },
});

export function createDocumentsRouter(parseDocumentUseCase: ParseDocumentUseCase): Router {
  const router = Router();

  router.post('/parse', upload.single('file'), async (req, res, next) => {
    try {
      if (!req.file) {
        throw new ValidationError('Nenhum arquivo foi enviado. Escolha um EPUB, PDF, TXT ou Markdown.');
      }

      const originalName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
      const languageHint =
        typeof req.body?.language === 'string' && req.body.language.trim()
          ? req.body.language.trim()
          : 'pt-BR';

      const parsed = await parseDocumentUseCase.execute({
        buffer: req.file.buffer,
        fileName: originalName,
        languageHint,
      });

      res.json(parsed);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
