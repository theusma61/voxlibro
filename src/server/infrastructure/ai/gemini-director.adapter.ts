import type { DirectedSegmentCue } from '../../../shared/domain/book.js';
import { ProviderError } from '../../../shared/domain/errors.js';
import {
  DEFAULT_GEMINI_LLM_MODEL,
  migrateLegacyGeminiModel,
} from '../../../shared/domain/settings.js';
import type { DirectNarrationRequest, ILlmDirectorPort } from '../../domain/ports/llm-director.port.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const FALLBACK_LLM_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-4-neon',
] as const;

export interface DiscoveredGeminiModels {
  ttsModels: Array<{ id: string; label: string }>;
  llmModels: Array<{ id: string; label: string }>;
}

export class GeminiDirectorAdapter implements ILlmDirectorPort {
  public readonly providerName = 'gemini';

  constructor(private readonly apiKey: string) {}

  public async directSegments(request: DirectNarrationRequest): Promise<DirectedSegmentCue[]> {
    const modelsToTry = this.buildModelFallbackOrder(request.model);
    const prompt = this.buildPrompt(request);
    let lastError: ProviderError | null = null;

    for (const model of modelsToTry) {
      const response = await fetch(`${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.35,
            responseMimeType: 'application/json',
          },
        }),
        signal: AbortSignal.timeout(45_000),
      });

      if (response.status === 404) {
        const errBody = await response.text().catch(() => '');
        lastError = new ProviderError(
          `Modelo Gemini "${model}" indisponível (${extractErrorMessage(errBody)}).`,
          404,
          false
        );
        continue;
      }

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        throw new ProviderError(
          `Gemini Director retornou erro (${response.status}): ${extractErrorMessage(errBody)}`,
          response.status === 429 ? 429 : 502,
          response.status === 429 || response.status >= 500
        );
      }

      const payload = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '[]';

      return parseDirectorResponse(rawText, request);
    }

    throw (
      lastError ??
      new ProviderError('Nenhum modelo Gemini de texto respondeu. Atualize a lista de modelos em Configurações.', 502, false)
    );
  }

  public async testConnection(model: string): Promise<{ ok: boolean; detail: string }> {
    const modelsToTry = this.buildModelFallbackOrder(model);
    let lastErr = 'Erro desconhecido';

    for (const targetModel of modelsToTry) {
      const response = await fetch(
        `${GEMINI_API_BASE}/${encodeURIComponent(targetModel)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': this.apiKey,
          },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'Responda apenas: OK' }] }],
            generationConfig: { maxOutputTokens: 8 },
          }),
          signal: AbortSignal.timeout(15_000),
        }
      );

      if (response.status === 404) {
        const errBody = await response.text().catch(() => '');
        lastErr = `${targetModel}: ${extractErrorMessage(errBody)}`;
        continue;
      }

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        return {
          ok: false,
          detail: `Erro ${response.status}: ${extractErrorMessage(errBody)}`,
        };
      }

      return { ok: true, detail: `Conectado ao ${targetModel} com sucesso.` };
    }

    return { ok: false, detail: `Modelo indisponível (${lastErr}).` };
  }

  public static async listAvailableModels(apiKey: string): Promise<DiscoveredGeminiModels> {
    const response = await fetch(`${GEMINI_API_BASE}?pageSize=100`, {
      headers: { 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new ProviderError(
        `Não foi possível listar modelos da sua conta Gemini (${response.status}): ${extractErrorMessage(errBody)}`,
        response.status === 401 || response.status === 403 ? 401 : 502,
        false
      );
    }

    const data = (await response.json()) as {
      models?: Array<{
        name?: string;
        displayName?: string;
        supportedGenerationMethods?: string[];
      }>;
    };

    const ttsModels: Array<{ id: string; label: string }> = [];
    const llmModels: Array<{ id: string; label: string }> = [];

    for (const entry of data.models ?? []) {
      const rawName = entry.name ?? '';
      const id = rawName.replace(/^models\//, '');
      const methods = entry.supportedGenerationMethods ?? [];
      if (!id.startsWith('gemini-') || !methods.includes('generateContent')) continue;
      if (id.includes('embedding') || id.includes('imagen') || id.includes('veo') || id.includes('image')) {
        continue;
      }

      const label = entry.displayName ? `${entry.displayName} (${id})` : id;
      if (id.includes('-tts')) {
        ttsModels.push({ id, label });
      } else if (!id.includes('live') && !id.includes('transcribe') && !id.includes('2.5')) {
        llmModels.push({ id, label });
      }
    }

    return { ttsModels, llmModels };
  }

  private buildModelFallbackOrder(requestedModel?: string): string[] {
    const migrated = migrateLegacyGeminiModel('llm', requestedModel || DEFAULT_GEMINI_LLM_MODEL);
    const ordered: string[] = [migrated];
    for (const candidate of FALLBACK_LLM_MODELS) {
      if (!ordered.includes(candidate)) ordered.push(candidate);
    }
    return ordered;
  }

  private buildPrompt(request: DirectNarrationRequest): string {
    const items = request.segments.map((s) => ({ id: s.id, text: s.text }));
    return [
      `Você é um diretor profissional de audiolivros em ${request.language}.`,
      `Livro: "${request.bookTitle}". Estilo desejado: ${request.globalStyle}.`,
      'Analise cada segmento abaixo e devolva um array JSON (mesmo número de itens, mesma ordem) com:',
      '- "id": string (mesmo id de entrada)',
      '- "speaker": "narrator" ou "dialogue" (use "dialogue" quando for fala direta de personagem)',
      '- "speakerName": string opcional com o nome do personagem se identificável',
      '- "styleHint": instrução breve em português (até 140 caracteres) descrevendo emoção, ritmo, tom e ênfase para o narrador TTS',
      '- "pauseAfterMs": número entre 180 e 900 indicando a pausa natural após o trecho',
      'Retorne APENAS o array JSON válido, sem markdown nem texto extra.',
      JSON.stringify(items),
    ].join('\n');
  }
}

export function parseDirectorResponse(
  rawText: string,
  request: DirectNarrationRequest
): DirectedSegmentCue[] {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '');

  let parsed: unknown = [];
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\[[\s\S]*\]/);
    if (match) {
      try {
        parsed = JSON.parse(match[0]);
      } catch {
        parsed = [];
      }
    }
  }

  const byId = new Map<string, Record<string, unknown>>();
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (item && typeof item === 'object' && typeof (item as Record<string, unknown>).id === 'string') {
        byId.set((item as Record<string, unknown>).id as string, item as Record<string, unknown>);
      }
    }
  }

  return request.segments.map((seg) => {
    const match = byId.get(seg.id);
    const speaker = match?.speaker === 'dialogue' ? 'dialogue' : seg.speaker;
    const styleHint =
      typeof match?.styleHint === 'string' && match.styleHint.trim().length > 0
        ? match.styleHint.trim().slice(0, 220)
        : speaker === 'dialogue'
          ? 'Fala expressiva de diálogo com naturalidade e emoção coerente ao contexto.'
          : 'Narração fluida, clara e envolvente com ritmo equilibrado.';
    const rawPause = typeof match?.pauseAfterMs === 'number' ? match.pauseAfterMs : 360;
    const pauseAfterMs = Math.max(150, Math.min(1200, Math.round(rawPause)));
    const speakerName =
      typeof match?.speakerName === 'string' && match.speakerName.trim().length > 0
        ? match.speakerName.trim().slice(0, 60)
        : undefined;

    return {
      id: seg.id,
      speaker,
      ...(speakerName ? { speakerName } : {}),
      styleHint,
      pauseAfterMs,
    };
  });
}

export function extractErrorMessage(body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string }; message?: string };
    return parsed.error?.message || parsed.message || body.slice(0, 180) || 'Erro desconhecido';
  } catch {
    return body.slice(0, 180) || 'Erro desconhecido';
  }
}
