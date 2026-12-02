export function approvedStaging(project: unknown, origin: string, database?: string) {
  return project === 'dynodyn-staging' && origin === 'https://dynodyn-staging.pages.dev' &&
    ['', '(default)'].includes(database?.trim() ?? '');
}

export function manualStaging(env: Record<string, string | undefined> = import.meta.env, origin = location.origin) {
  return env.VITE_DYNODYN_MANUAL_ACCESS === 'true' &&
    approvedStaging(env.VITE_FIREBASE_PROJECT_ID, origin, env.VITE_FIREBASE_FIRESTORE_DATABASE_ID);
}

export function firestoreTransport(flag: string | undefined) {
  return flag === 'true'
    ? { experimentalForceLongPolling: true, experimentalAutoDetectLongPolling: false }
    : { experimentalAutoDetectLongPolling: true };
}
