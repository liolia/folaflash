import { useCallback, useEffect, useRef, useState } from 'react';
import { checkConnection } from '../platform/network';
import { libraryText as l } from '../i18n/library';

export function useConnection() {
  const [status, setStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const pending = useRef(false);
  const mounted = useRef(false);
  const refresh = useCallback(async () => {
    if (pending.current) return;
    pending.current = true;
    try {
      const online = await checkConnection();
      if (mounted.current) setStatus(online ? 'online' : 'offline');
    } finally { pending.current = false; }
  }, []);
  useEffect(() => {
    mounted.current = true;
    const onOnline = () => { void refresh(); };
    const onOffline = () => setStatus('offline');
    void refresh();
    window.addEventListener('focus', onOnline);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    const interval = window.setInterval(onOnline, 60_000);
    return () => {
      mounted.current = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', onOnline);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [refresh]);
  return { status, refresh };
}

export function ConnectionBanner({ status, onRetry }: { status: 'checking' | 'online' | 'offline'; onRetry: () => void }) {
  return <aside className={`connection-banner ${status}`} aria-live="polite">
    <span><strong>{status === 'online' ? l.online : status === 'offline' ? l.offline : l.checking}</strong>{status === 'online' ? ` · ${l.localStorage}` : status === 'offline' ? ` · ${l.offlineHelp}` : ''}</span>
    {status === 'offline' && <button type="button" className="text-button" onClick={onRetry}>{l.checkAgain}</button>}
  </aside>;
}
