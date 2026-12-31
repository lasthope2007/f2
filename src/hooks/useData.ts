import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppStore } from '../store/appStore';

/**
 * Run an async query and re-run it whenever the database changes.
 * Queries must be idempotent reads.
 */
export function useData<T>(loader: () => Promise<T>, deps: unknown[] = []): {
  data: T;
  loading: boolean;
  error: string | null;
  reload: () => void;
} {
  const version = useAppStore((s) => s.version);
  const [data, setData] = useState<T>(undefined as unknown as T);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const run = useCallback(async () => {
    const my = ++seq.current;
    try {
      setLoading(true);
      const result = await loader();
      if (my === seq.current) {
        setData(result);
        setError(null);
      }
    } catch (e) {
      if (my === seq.current) setError(e instanceof Error ? e.message : 'خطا در دریافت اطلاعات');
    } finally {
      if (my === seq.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);

  useEffect(() => {
    void run();
  }, [run]);

  return { data, loading, error, reload: run };
}

/** Run a mutation and show a Persian toast on error/success. */
export function useAction() {
  const toast = useAppStore((s) => s.toast);
  const bump = useAppStore((s) => s.bump);
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async <T,>(fn: () => Promise<T>, successMessage?: string): Promise<T | undefined> => {
      setBusy(true);
      try {
        const result = await fn();
        bump();
        if (successMessage) toast(successMessage, 'success');
        // void operations still report success so callers can close dialogs
        return (result === undefined ? (true as unknown as T) : result);
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'عملیات ناموفق بود.';
        toast(msg || 'عملیات ناموفق بود.', 'error');
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [toast, bump]
  );

  return { run, busy };
}
