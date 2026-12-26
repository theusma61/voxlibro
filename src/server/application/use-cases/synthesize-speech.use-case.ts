import { ValidationError } from '../../../shared/domain/errors.js';
import { LIMITS } from '../../../shared/validation/schemas.js';
import type {
  ITtsSynthesizerPort,
  SynthesizeSpeechRequest,
  SynthesizeSpeechResult,
} from '../../domain/ports/tts-synthesizer.port.js';
import type { MultiUserConcurrencyLimiter } from '../services/concurrency-limiter.js';

export interface SynthesizeSpeechUseCaseInput extends SynthesizeSpeechRequest {
  userKey: string;
  synthesizer: ITtsSynthesizerPort;
}

export class SynthesizeSpeechUseCase {
  constructor(private readonly limiter: MultiUserConcurrencyLimiter) {}

  public async execute(input: SynthesizeSpeechUseCaseInput): Promise<SynthesizeSpeechResult> {
    const text = input.text.trim();
    if (!text) {
      throw new ValidationError('Texto vazio não pode ser sintetizado.');
    }
    if (text.length > LIMITS.MAX_SEGMENT_TEXT) {
      throw new ValidationError(`Trecho muito longo (máximo ${LIMITS.MAX_SEGMENT_TEXT} caracteres por segmento).`);
    }

    return this.limiter.run(input.userKey, () =>
      input.synthesizer.synthesize({
        text,
        voiceName: input.voiceName,
        model: input.model,
        language: input.language || 'pt-BR',
        styleHint: input.styleHint,
        globalStyle: input.globalStyle,
        speaker: input.speaker,
        speed: input.speed,
      })
    );
  }
}
