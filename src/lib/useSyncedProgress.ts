import { useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { useUser } from '@clerk/react';
import type { UserResource } from '@clerk/shared/types';
import { loadProgress, type Progress } from './progress';

type SyncedProgress = {
  user: UserResource | null | undefined;
  isLoaded: boolean;
  progress: Progress;
  setProgress: Dispatch<SetStateAction<Progress>>;
};

/**
 * Progress state that starts from localStorage and re-syncs (merging cloud
 * with local) once Clerk resolves or the signed-in user changes. Uses the
 * render-time state-adjustment pattern instead of an effect so there is no
 * extra commit with stale progress.
 */
export function useSyncedProgress(): SyncedProgress {
  const { user, isLoaded } = useUser();
  const [progress, setProgress] = useState<Progress>(() => loadProgress(undefined));
  const [syncedKey, setSyncedKey] = useState<string | null>(null);

  const key = isLoaded ? (user?.id ?? 'anon') : null;
  if (key !== null && key !== syncedKey) {
    setSyncedKey(key);
    setProgress(loadProgress(user ?? undefined));
  }

  return { user, isLoaded, progress, setProgress };
}
