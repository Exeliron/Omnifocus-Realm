import { useCallback, useEffect, useRef, useState } from 'react';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';

export type UpdaterStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'up-to-date'
  | 'downloading'
  | 'installing'
  | 'error';

export interface AppUpdaterController {
  status: UpdaterStatus;
  availableVersion: string | null;
  releaseNotes: string | null;
  progressPct: number | null;
  error: string | null;
  dismissed: boolean;
  checkForUpdates: (manual?: boolean) => Promise<void>;
  installAndRestart: () => Promise<void>;
  dismiss: () => void;
}

export function useAppUpdater(): AppUpdaterController {
  const [status, setStatus] = useState<UpdaterStatus>('idle');
  const [availableVersion, setAvailableVersion] = useState<string | null>(null);
  const [releaseNotes, setReleaseNotes] = useState<string | null>(null);
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const updateRef = useRef<Update | null>(null);

  const checkForUpdates = useCallback(async (manual = false) => {
    setStatus('checking');
    setError(null);
    try {
      const update = await check();
      if (update) {
        updateRef.current = update;
        setAvailableVersion(update.version);
        setReleaseNotes(update.body ?? null);
        setStatus('available');
        setDismissed(false);
      } else {
        updateRef.current = null;
        setAvailableVersion(null);
        setReleaseNotes(null);
        setStatus(manual ? 'up-to-date' : 'idle');
      }
    } catch (err) {
      if (manual) {
        setError(err instanceof Error ? err.message : 'Could not check for updates');
        setStatus('error');
      } else {
        // Silent fail on background launch check (e.g. offline)
        setStatus('idle');
      }
    }
  }, []);

  const installAndRestart = useCallback(async () => {
    const update = updateRef.current;
    if (!update) return;
    setStatus('downloading');
    setProgressPct(0);
    setError(null);

    let downloaded = 0;
    let total = 0;
    try {
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          total = event.data.contentLength ?? 0;
          setProgressPct(0);
        } else if (event.event === 'Progress') {
          downloaded += event.data.chunkLength;
          if (total > 0) {
            setProgressPct(Math.min(100, Math.round((downloaded / total) * 100)));
          }
        } else if (event.event === 'Finished') {
          setProgressPct(100);
          setStatus('installing');
        }
      });
      await relaunch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update installation failed');
      setStatus('error');
    }
  }, []);

  // Quiet background check 3 seconds after launch
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void checkForUpdates(false);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [checkForUpdates]);

  return {
    status,
    availableVersion,
    releaseNotes,
    progressPct,
    error,
    dismissed,
    checkForUpdates,
    installAndRestart,
    dismiss: () => setDismissed(true),
  };
}
