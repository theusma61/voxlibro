import { ValidationError } from '../../../shared/domain/errors.js';
import type { LlmProviderId, TtsProviderId } from '../../../shared/domain/settings.js';
import type { ILlmDirectorPort } from '../../domain/ports/llm-director.port.js';
import type { ITtsSynthesizerPort } from '../../domain/ports/tts-synthesizer.port.js';
import { EdgeTtsAdapter } from './edge-tts.adapter.js';
import { GeminiDirectorAdapter } from './gemini-director.adapter.js';
import { GeminiTtsAdapter } from './gemini-tts.adapter.js';
import { OllamaDirectorAdapter } from './ollama-director.adapter.js';
import { OpenAiCompatibleTtsAdapter } from './openai-tts.adapter.js';

export interface ProviderCredentialsContext {
  geminiApiKey?: string;
  customTtsApiKey?: string;
  ollamaApiKey?: string;
}

export class AiProviderFactory {
  public createTtsSynthesizer(
    provider: TtsProviderId,
    options: { customTtsBaseUrl?: string; credentials: ProviderCredentialsContext }
  ): ITtsSynthesizerPort {
    if (provider === 'edge') {
      return new EdgeTtsAdapter();
    }

    if (provider === 'gemini') {
      const key = options.credentials.geminiApiKey?.trim() || process.env.GEMINI_API_KEY?.trim();
      if (!key) {
        throw new ValidationError(
          'Chave da API do Gemini não configurada. Abra Configurações e cole sua chave do Google AI Studio (ou selecione Edge Neural Gratuito).'
        );
      }
      return new GeminiTtsAdapter(key);
    }

    if (provider === 'openai-compatible') {
      if (!options.customTtsBaseUrl?.trim()) {
        throw new ValidationError('Informe a URL do seu servidor TTS local/remoto em Configurações.');
      }
      return new OpenAiCompatibleTtsAdapter(
        options.customTtsBaseUrl,
        options.credentials.customTtsApiKey
      );
    }

    throw new ValidationError('O modo "Voz do Navegador" roda diretamente no seu dispositivo.');
  }

  public createLlmDirector(
    provider: LlmProviderId,
    options: { ollamaBaseUrl?: string; credentials: ProviderCredentialsContext }
  ): ILlmDirectorPort {
    if (provider === 'gemini') {
      const key = options.credentials.geminiApiKey?.trim() || process.env.GEMINI_API_KEY?.trim();
      if (!key) {
        throw new ValidationError(
          'Configure sua chave do Gemini em Configurações para usar a Direção de Entonação por IA.'
        );
      }
      return new GeminiDirectorAdapter(key);
    }

    if (provider === 'ollama') {
      if (!options.ollamaBaseUrl?.trim()) {
        throw new ValidationError('Informe a URL do Ollama em Configurações.');
      }
      return new OllamaDirectorAdapter(options.ollamaBaseUrl, options.credentials.ollamaApiKey);
    }

    throw new ValidationError('Direção de narração por LLM está desativada.');
  }
}
