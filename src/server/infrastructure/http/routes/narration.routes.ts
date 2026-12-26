import { Router } from 'express';
import type { NarrationSegment } from '../../../../shared/domain/book.js';
import { ValidationError } from '../../../../shared/domain/errors.js';
import {
  DEFAULT_GEMINI_LLM_MODEL,
  DEFAULT_GEMINI_TTS_MODEL,
  type LlmProviderId,
  type TtsProviderId,
} from '../../../../shared/domain/settings.js';
import type { DirectNarrationUseCase } from '../../../application/use-cases/direct-narration.use-case.js';
import type { SynthesizeSpeechUseCase } from '../../../application/use-cases/synthesize-speech.use-case.js';
import { GeminiDirectorAdapter } from '../../ai/gemini-director.adapter.js';
import type { AiProviderFactory } from '../../ai/provider-factory.js';
import type { AuthenticatedRequest } from '../middleware/auth.middleware.js';

export function createNarrationRouter(deps: {
  directNarrationUseCase: DirectNarrationUseCase;
  synthesizeSpeechUseCase: SynthesizeSpeechUseCase;
  providerFactory: AiProviderFactory;
}): Router {
  const router = Router();

  router.get('/gemini-models', async (req, res, next) => {
    try {
      const apiKey = req.header('x-gemini-api-key')?.trim() || process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        throw new ValidationError('Informe sua chave da API do Gemini para carregar os modelos disponíveis na sua conta.');
      }
      const discovered = await GeminiDirectorAdapter.listAvailableModels(apiKey);
      res.json(discovered);
    } catch (error) {
      next(error);
    }
  });

  router.post('/direct', async (req, res, next) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const body = req.body as {
        provider?: LlmProviderId;
        model?: string;
        ollamaBaseUrl?: string;
        language?: string;
        bookTitle?: string;
        globalStyle?: string;
        segments?: NarrationSegment[];
      };

      const director = deps.providerFactory.createLlmDirector(body.provider ?? 'gemini', {
        ollamaBaseUrl: body.ollamaBaseUrl,
        credentials: {
          geminiApiKey: req.header('x-gemini-api-key'),
          ollamaApiKey: req.header('x-ollama-api-key'),
        },
      });

      const cues = await deps.directNarrationUseCase.execute({
        userKey: authReq.clientKey,
        director,
        segments: body.segments ?? [],
        language: body.language ?? 'pt-BR',
        bookTitle: body.bookTitle ?? 'Livro',
        globalStyle: body.globalStyle ?? '',
        model: body.model ?? DEFAULT_GEMINI_LLM_MODEL,
      });

      res.json({ cues });
    } catch (error) {
      next(error);
    }
  });

  router.post('/synthesize', async (req, res, next) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const body = req.body as {
        provider?: TtsProviderId;
        model?: string;
        voiceName?: string;
        customTtsBaseUrl?: string;
        text?: string;
        language?: string;
        styleHint?: string;
        globalStyle?: string;
        speaker?: 'narrator' | 'dialogue';
        speed?: number;
      };

      const synthesizer = deps.providerFactory.createTtsSynthesizer(body.provider ?? 'gemini', {
        customTtsBaseUrl: body.customTtsBaseUrl,
        credentials: {
          geminiApiKey: req.header('x-gemini-api-key'),
          customTtsApiKey: req.header('x-custom-tts-api-key'),
        },
      });

      const result = await deps.synthesizeSpeechUseCase.execute({
        userKey: authReq.clientKey,
        synthesizer,
        text: body.text ?? '',
        voiceName: body.voiceName ?? 'Aoede',
        model: body.model ?? DEFAULT_GEMINI_TTS_MODEL,
        language: body.language ?? 'pt-BR',
        styleHint: body.styleHint,
        globalStyle: body.globalStyle,
        speaker: body.speaker,
        speed: body.speed,
      });

      res.setHeader('Content-Type', result.mimeType);
      res.setHeader('X-VoxLibro-Model', result.resolvedModel);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(result.audioBuffer);
    } catch (error) {
      next(error);
    }
  });

  router.post('/test-provider', async (req, res, next) => {
    try {
      const body = req.body as {
        kind: 'tts' | 'llm';
        provider: string;
        model?: string;
        voiceName?: string;
        ollamaBaseUrl?: string;
        customTtsBaseUrl?: string;
      };

      const credentials = {
        geminiApiKey: req.header('x-gemini-api-key'),
        customTtsApiKey: req.header('x-custom-tts-api-key'),
        ollamaApiKey: req.header('x-ollama-api-key'),
      };

      if (body.kind === 'llm') {
        const director = deps.providerFactory.createLlmDirector(body.provider as LlmProviderId, {
          ollamaBaseUrl: body.ollamaBaseUrl,
          credentials,
        });
        const report = await director.testConnection(body.model ?? DEFAULT_GEMINI_LLM_MODEL);
        res.json(report);
        return;
      }

      const synthesizer = deps.providerFactory.createTtsSynthesizer(body.provider as TtsProviderId, {
        customTtsBaseUrl: body.customTtsBaseUrl,
        credentials,
      });
      const report = await synthesizer.testConnection(
        body.model ?? DEFAULT_GEMINI_TTS_MODEL,
        body.voiceName ?? 'Aoede'
      );
      res.json(report);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
