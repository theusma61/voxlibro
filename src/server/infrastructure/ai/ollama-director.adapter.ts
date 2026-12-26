import type { DirectedSegmentCue } from '../../../shared/domain/book.js';
import { ProviderError } from '../../../shared/domain/errors.js';
import { assertSafeExternalUrl } from '../../../shared/validation/schemas.js';
import type { DirectNarrationRequest, ILlmDirectorPort } from '../../domain/ports/llm-director.port.js';
import { extractErrorMessage, parseDirectorResponse } from './gemini-director.adapter.js';

export class OllamaDirectorAdapter implements ILlmDirectorPort {
  public readonly providerName = 'ollama';
  private readonly baseUrl: string;

  constructor(baseUrl: string, private readonly apiKey?: string) {
    this.baseUrl = assertSafeExternalUrl(baseUrl, 'URL do Ollama');
  }

  public async directSegments(request: DirectNarrationRequest): Promise<DirectedSegmentCue[]> {
    const model = request.model || 'llama3.2';
    const items = request.segments.map((s) => ({ id: s.id, text: s.text }));
    const prompt = [
      `Você é um diretor de audiolivros em ${request.language}.`,
      `Livro: "${request.bookTitle}". Estilo: ${request.globalStyle}.`,
      'Para cada segmento, retorne um array JSON com: id, speaker ("narrator" ou "dialogue"), speakerName (opcional), styleHint (instrução curta de entonação em português), pauseAfterMs (200-800).',
      'Responda APENAS o array JSON.',
      JSON.stringify(items),
    ].join('\n');

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          stream: false,
          format: 'json',
          messages: [{ role: 'user', content: prompt }],
          options: { temperature: 0.3 },
        }),
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      throw new ProviderError(
        `Não foi possível alcançar o Ollama em ${this.baseUrl}. Se o app estiver hospedado na nuvem, exponha seu Ollama por um túnel seguro (Cloudflare Tunnel / Tailscale Funnel) ou use o Gemini.`,
        502,
        true
      );
    }

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new ProviderError(
        `Ollama retornou erro (${response.status}): ${extractErrorMessage(errBody)}`,
        502,
        true
      );
    }

    const payload = (await response.json()) as {
      message?: { content?: string };
      response?: string;
    };
    const rawText = payload.message?.content ?? payload.response ?? '[]';
    return parseDirectorResponse(rawText, request);
  }

  public async testConnection(model: string): Promise<{ ok: boolean; detail: string }> {
    const headers: Record<string, string> = {};
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;

    try {
      const response = await fetch(`${this.baseUrl}/api/tags`, {
        headers,
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        return { ok: false, detail: `Ollama respondeu com status ${response.status}.` };
      }
      const data = (await response.json()) as { models?: Array<{ name?: string }> };
      const available = (data.models ?? []).map((m) => m.name).filter(Boolean);
      const found = !model || available.some((name) => name?.startsWith(model));
      return {
        ok: true,
        detail: found
          ? `Ollama acessível (${available.length} modelos disponíveis).`
          : `Ollama conectado, mas o modelo "${model}" não apareceu em /api/tags (${available.slice(0, 5).join(', ')}).`,
      };
    } catch {
      return {
        ok: false,
        detail: `Não foi possível conectar ao Ollama em ${this.baseUrl}. Em ambiente hospedado, use uma URL pública via túnel (Cloudflare Tunnel/Tailscale) ou selecione Gemini.`,
      };
    }
  }
}
