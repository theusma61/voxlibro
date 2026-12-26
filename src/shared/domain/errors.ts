export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly retryable: boolean;

  constructor(message: string, statusCode = 500, code = 'INTERNAL_ERROR', retryable = false) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.retryable = retryable;
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super(message, 400, 'VALIDATION_ERROR', false);
    this.name = 'ValidationError';
  }
}

export class AuthenticationError extends AppError {
  constructor(message = 'Autenticação necessária para acessar este recurso.') {
    super(message, 401, 'UNAUTHENTICATED', false);
    this.name = 'AuthenticationError';
  }
}

export class ProviderError extends AppError {
  constructor(message: string, statusCode = 502, retryable = true) {
    super(message, statusCode, 'AI_PROVIDER_ERROR', retryable);
    this.name = 'ProviderError';
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Muitas requisições simultâneas. Aguarde alguns segundos e tente novamente.') {
    super(message, 429, 'RATE_LIMITED', true);
    this.name = 'RateLimitError';
  }
}
