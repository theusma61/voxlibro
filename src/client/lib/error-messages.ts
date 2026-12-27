/**
 * Converts technical errors (Firestore JSON payloads, network failures, upstream 5xx)
 * into concise, jargon-free Portuguese messages suitable for end users.
 */
export function formatFriendlyError(error: unknown, fallback: string): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : '';

  let message = raw.trim();
  if (!message) return fallback;

  // Unwrap structured FirestoreErrorInfo JSON strings thrown by handleFirestoreError
  if (message.startsWith('{') && message.endsWith('}')) {
    try {
      const parsed = JSON.parse(message) as { error?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        message = parsed.error.trim();
      } else {
        return fallback;
      }
    } catch {
      return fallback;
    }
  }

  const lower = message.toLowerCase();

  if (
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions')
  ) {
    return 'Não foi possível salvar agora. Tente sair e entrar novamente com sua conta Google.';
  }

  if (lower.includes('unauthenticated') || lower.includes('auth/user-token-expired')) {
    return 'Sua sessão expirou. Entre novamente com sua conta Google.';
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('client is offline') ||
    lower.includes('unavailable') ||
    lower.includes('load failed')
  ) {
    return 'Sem conexão no momento. Verifique sua internet e tente novamente.';
  }

  if (lower.includes('resource-exhausted') || lower.includes('too many requests') || lower.includes('429')) {
    return 'Muitas solicitações seguidas. Aguarde alguns segundos e tente novamente.';
  }

  if (lower.includes('deadline-exceeded') || lower.includes('timeout') || lower.includes('timed out')) {
    return 'A resposta demorou mais do que o esperado. Tente novamente em instantes.';
  }

  if (
    lower.includes('edge neural tts') ||
    lower.includes('erro http 502') ||
    lower.includes('erro http 503') ||
    lower.includes('erro http 504') ||
    lower.includes('erro http 500')
  ) {
    return 'A voz online oscilou neste momento. Tente novamente ou escolha outra voz em Vozes e narração.';
  }

  // Strip lingering Firebase SDK prefixes like "FirebaseError: ..."
  if (/^firebase(?:error)?:/i.test(message)) {
    return fallback;
  }

  return message;
}
