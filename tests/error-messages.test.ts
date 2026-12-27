import { describe, expect, it } from 'vitest';
import { formatFriendlyError } from '../src/client/lib/error-messages.js';

describe('formatFriendlyError', () => {
  it('unwraps structured Firestore JSON errors into friendly Portuguese text', () => {
    const rawJson = JSON.stringify({
      error: 'FirebaseError: Missing or insufficient permissions.',
      operationType: 'create',
      path: 'books/123',
      authInfo: { userId: 'u1' },
    });

    expect(formatFriendlyError(new Error(rawJson), 'Erro genérico')).toBe(
      'Não foi possível salvar agora. Tente sair e entrar novamente com sua conta Google.'
    );
  });

  it('maps network and offline errors cleanly', () => {
    expect(formatFriendlyError(new TypeError('Failed to fetch'), 'Falha')).toBe(
      'Sem conexão no momento. Verifique sua internet e tente novamente.'
    );
  });

  it('removes technical TTS jargon on upstream 502 errors', () => {
    const msg = formatFriendlyError(new Error('Erro HTTP 502'), 'Falha');
    expect(msg).not.toMatch(/edge|gemini|http/i);
    expect(msg).toContain('Vozes e narração');
  });

  it('preserves user-facing Portuguese validation errors verbatim', () => {
    const msg = 'O arquivo excede o limite de 20 MB.';
    expect(formatFriendlyError(new Error(msg), 'Falha')).toBe(msg);
  });
});
