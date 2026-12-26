import { GoogleAuthProvider, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth } from './firebase';

export interface SignInOutcome {
  user: User | null;
  needsStandaloneWindow: boolean;
  standaloneUrl: string;
  errorMessage?: string;
}

export function getStandaloneBrowserUrl(): string {
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') {
    url.hostname = 'localhost';
  }
  return url.toString();
}

export function isEmbeddedPreviewFrame(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function normalizeLocalhostUrlIfNeeded(): boolean {
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') {
    url.hostname = 'localhost';
    window.location.replace(url.toString());
    return true;
  }
  return false;
}

export async function signInWithGooglePopup(): Promise<SignInOutcome> {
  if (normalizeLocalhostUrlIfNeeded()) {
    return {
      user: null,
      needsStandaloneWindow: false,
      standaloneUrl: getStandaloneBrowserUrl(),
    };
  }

  const standaloneUrl = getStandaloneBrowserUrl();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const result = await signInWithPopup(auth, provider);
    return {
      user: result.user,
      needsStandaloneWindow: false,
      standaloneUrl,
    };
  } catch (error: unknown) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code: unknown }).code)
        : '';

    const popupRestricted =
      isEmbeddedPreviewFrame() ||
      code === 'auth/popup-blocked' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      code === 'auth/unauthorized-domain';

    return {
      user: null,
      needsStandaloneWindow: popupRestricted,
      standaloneUrl,
      errorMessage:
        code === 'auth/unauthorized-domain'
          ? 'Domínio ainda propagando na autenticação. Aguarde alguns instantes e recarregue ou abra em uma nova aba.'
          : 'Não foi possível concluir o login na janela pop-up. Abra o app diretamente no navegador para entrar com sua conta Google.',
    };
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}
