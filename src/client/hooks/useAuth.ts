import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../firebase/firebase';
import {
  getStandaloneBrowserUrl,
  isEmbeddedPreviewFrame,
  normalizeLocalhostUrlIfNeeded,
  signInWithGooglePopup,
  signOutUser,
} from '../firebase/auth-service';

export interface AuthState {
  user: User | null;
  loading: boolean;
  authNotice: string | null;
  needsStandaloneWindow: boolean;
  standaloneUrl: string;
  signIn: () => Promise<User | null>;
  signOut: () => Promise<void>;
  clearNotice: () => void;
}

export function useAuth(): AuthState {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [needsStandaloneWindow, setNeedsStandaloneWindow] = useState(false);
  const [standaloneUrl, setStandaloneUrl] = useState<string>(() => getStandaloneBrowserUrl());

  useEffect(() => {
    normalizeLocalhostUrlIfNeeded();
    setStandaloneUrl(getStandaloneBrowserUrl());
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setLoading(false);
      if (nextUser) {
        setAuthNotice(null);
        setNeedsStandaloneWindow(false);
      }
    });
    return () => unsub();
  }, []);

  const signIn = useCallback(async (): Promise<User | null> => {
    setAuthNotice(null);
    const outcome = await signInWithGooglePopup();
    setStandaloneUrl(outcome.standaloneUrl);
    if (outcome.user) {
      setUser(outcome.user);
      setNeedsStandaloneWindow(false);
      return outcome.user;
    }
    if (outcome.needsStandaloneWindow || isEmbeddedPreviewFrame()) {
      setNeedsStandaloneWindow(true);
    }
    if (outcome.errorMessage) {
      setAuthNotice(outcome.errorMessage);
    }
    return null;
  }, []);

  const signOut = useCallback(async () => {
    await signOutUser();
    setAuthNotice(null);
  }, []);

  const clearNotice = useCallback(() => {
    setAuthNotice(null);
    setNeedsStandaloneWindow(false);
  }, []);

  return {
    user,
    loading,
    authNotice,
    needsStandaloneWindow,
    standaloneUrl,
    signIn,
    signOut,
    clearNotice,
  };
}
