import { useEffect } from 'react';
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
    if (status === 'in' && token) connect(token);
    else disconnect();
    return disconnect;
  }, [status]);
}
