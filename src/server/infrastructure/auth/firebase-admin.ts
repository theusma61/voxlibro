import fs from 'node:fs';
import path from 'node:path';
import { getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { AuthenticationError } from '../../../shared/domain/errors.js';
import type { IAuthVerifierPort, VerifiedUser } from '../../domain/ports/auth-verifier.port.js';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

let cachedConfig: FirebaseAppletConfig | null = null;

function loadAppletConfig(): FirebaseAppletConfig {
  if (cachedConfig) return cachedConfig;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf-8');
  cachedConfig = JSON.parse(raw) as FirebaseAppletConfig;
  return cachedConfig;
}

export function getFirebaseAdminApp(): App {
  const existing = getApps();
  if (existing.length > 0) return existing[0];
  const config = loadAppletConfig();
  return initializeApp({ projectId: config.projectId });
}

export function getAdminFirestore(): Firestore {
  const app = getFirebaseAdminApp();
  const config = loadAppletConfig();
  return config.firestoreDatabaseId
    ? getFirestore(app, config.firestoreDatabaseId)
    : getFirestore(app);
}

export class FirebaseAuthVerifier implements IAuthVerifierPort {
  public async verifyBearerToken(authorizationHeader?: string): Promise<VerifiedUser | null> {
    if (!authorizationHeader) return null;
    const match = authorizationHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      throw new AuthenticationError('Cabeçalho de autorização inválido.');
    }

    const idToken = match[1].trim();
    if (!idToken) {
      throw new AuthenticationError('Token de autenticação ausente.');
    }

    try {
      const app = getFirebaseAdminApp();
      const decoded = await getAuth(app).verifyIdToken(idToken);
      return {
        uid: decoded.uid,
        email: decoded.email,
        name: typeof decoded.name === 'string' ? decoded.name : undefined,
      };
    } catch {
      throw new AuthenticationError('Sessão expirada ou inválida. Faça login novamente com o Google.');
    }
  }
}
