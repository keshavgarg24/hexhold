import { useEffect } from 'react';
import { AppState } from 'react-native';
import { currentToken } from '../api/client';
import { useSession } from '../state/session';
import { toast } from '../ui/Toast';
import { connect, disconnect } from './socket';
import { notifier } from './store';

notifier.toast = toast;

/** Keeps the live connection open exactly while someone is signed in. */
export function useGameConnection() {
  const status = useSession((s) => s.status);
  useEffect(() => {
    const token = currentToken();
    if (status !== 'in' || !token) {
      disconnect();
      return;
    }
    connect(token);
    // In the background the connection is dropped, so the server knows to send notifications instead.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') connect(token);
      else if (state === 'background') disconnect();
    });
    return () => {
      sub.remove();
      disconnect();
    };
  }, [status]);
}
