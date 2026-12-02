import { getApps, initializeApp } from 'firebase/app';
import { firestoreTransport } from './deployment';
import { getAuth } from 'firebase/auth';
import { initializeFirestore, memoryLocalCache } from 'firebase/firestore';

type PublicEnvironment = Record<string, string | undefined>;

const fields = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  appId: 'VITE_FIREBASE_APP_ID',
  databaseId: 'VITE_FIREBASE_FIRESTORE_DATABASE_ID',
} as const;

export function readFirebaseConfig(env: PublicEnvironment) {
  const value = (name: string) => env[name]?.trim() ?? '';
  const databaseId = value(fields.databaseId) || '(default)';
  const options = {
    apiKey: value(fields.apiKey),
    authDomain: value(fields.authDomain),
    projectId: value(fields.projectId),
    appId: value(fields.appId),
  };
  const invalid = [
    !/^AIza[\w-]{35}$/.test(options.apiKey) && fields.apiKey,
    !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]+$/i.test(options.authDomain) && fields.authDomain,
    !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(options.projectId) && fields.projectId,
    !/^1:\d+:web:[a-f0-9]+$/i.test(options.appId) && fields.appId,
    (databaseId !== '(default)' && !/^[a-z][a-z0-9-]{2,61}[a-z0-9]$/.test(databaseId)) && fields.databaseId,
  ].filter(Boolean);
  if (invalid.length) throw new Error(`Missing or invalid Firebase configuration: ${invalid.join(', ')}. Set the build variables and rebuild DynoDyn.`);
  return { options, databaseId };
}

function createFirebase() {
  const { options, databaseId } = readFirebaseConfig(import.meta.env ?? {});
  if (options.projectId !== 'dynodyn-staging' || databaseId !== '(default)') throw new Error('This release requires the dedicated staging project and default database.');
  const app = getApps().find((entry) => entry.name === '[DEFAULT]') ?? initializeApp(options);
  if (app.options.projectId !== options.projectId || app.options.appId !== options.appId ||
      app.options.authDomain !== options.authDomain || app.options.apiKey !== options.apiKey) {
    throw new Error('The running Firebase app does not match this build. Reload DynoDyn.');
  }
  const settings = { localCache: memoryLocalCache(), ...firestoreTransport(import.meta.env.VITE_FIRESTORE_FORCE_LONG_POLLING) };
  return {
    auth: getAuth(app),
    db: databaseId === '(default)'
      ? initializeFirestore(app, settings)
      : initializeFirestore(app, settings, databaseId),
  };
}

let firebase: ReturnType<typeof createFirebase> | undefined;

export function getFirebase() {
  return firebase ??= createFirebase();
}
