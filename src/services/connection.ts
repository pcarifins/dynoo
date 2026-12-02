export const connectionDeadline = 8000;
export const retryDelays = [1000, 2500];

export function connectionFailure(error: unknown) {
  const code = (error as { code?: string } | null)?.code;
  if (code === 'permission-denied') return { retry: false, message: 'Firestore denied the staff profile read. Ask your administrator to verify the project, database, and deployed staff rules.' };
  if (code === 'unauthenticated') return { retry: false, message: 'Firestore could not authenticate this session. Sign out and sign in again.' };
  if (code === 'unavailable' || code === 'deadline-exceeded' || code === 'cancelled') return {
    retry: true, message: 'Firestore did not respond. Check your network and reconnect. If this persists, ask your administrator to enable long polling.',
  };
  return { retry: false, message: 'Firestore could not verify access. Ask your administrator to check the project configuration and service status.' };
}
