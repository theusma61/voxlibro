import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { AppError } from '../../../../shared/domain/errors.js';

export function errorHandlerMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'O arquivo enviado ultrapassa o limite máximo de 20 MB.'
        : `Erro ao receber arquivo: ${err.message}`;
    res.status(400).json({ error: { code: 'UPLOAD_ERROR', message, retryable: false } });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        retryable: err.retryable,
      },
    });
    return;
  }

  console.error('[VoxLibro Server Error]', err);
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Erro interno inesperado ao processar sua solicitação.',
      retryable: true,
    },
  });
}
