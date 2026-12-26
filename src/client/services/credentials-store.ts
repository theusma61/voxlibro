import type { LocalSecretCredentials } from '../../shared/domain/settings';

const STORAGE_KEY = 'voxlibro.device.credentials.v1';

const EMPTY_CREDENTIALS: LocalSecretCredentials = {
  geminiApiKey: '',
  customTtsApiKey: '',
  ollamaApiKey: '',
};

/**
 * Stores BYOK API keys strictly on the local device so secrets are never written to the cloud database.
 */
export function loadDeviceCredentials(): LocalSecretCredentials {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...EMPTY_CREDENTIALS };
    const parsed = JSON.parse(raw) as Partial<LocalSecretCredentials>;
    return {
      geminiApiKey: typeof parsed.geminiApiKey === 'string' ? parsed.geminiApiKey : '',
      customTtsApiKey: typeof parsed.customTtsApiKey === 'string' ? parsed.customTtsApiKey : '',
      ollamaApiKey: typeof parsed.ollamaApiKey === 'string' ? parsed.ollamaApiKey : '',
    };
  } catch {
    return { ...EMPTY_CREDENTIALS };
  }
}

export function saveDeviceCredentials(creds: LocalSecretCredentials): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(creds));
  } catch {
    // Ignore storage quota errors in restricted private browsing modes
  }
}
