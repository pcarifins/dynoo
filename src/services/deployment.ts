export function approvedStaging(project: unknown, origin: string, database?: string) {
  return project === 'dynodyn-staging' && origin === 'https://dynodyn-staging.pages.dev' &&
    ['', '(default)'].includes(database?.trim() ?? '');
}

export function demoEnabled(env: Record<string, string | undefined>, origin: string) {
  return env.VITE_DYNODYN_DEMO_MODE === 'true' &&
    approvedStaging(env.VITE_FIREBASE_PROJECT_ID, origin, env.VITE_FIREBASE_FIRESTORE_DATABASE_ID);
}

export function firestoreTransport(flag: string | undefined) {
  return flag === 'true'
    ? { experimentalForceLongPolling: true, experimentalAutoDetectLongPolling: false }
    : { experimentalAutoDetectLongPolling: true };
}
