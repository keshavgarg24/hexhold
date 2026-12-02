import { useEffect, useRef } from 'react';
import type { HostInstance } from 'react-native';
import { useTour } from '../state/tour';

/** Marks a control so the tour can light it up. Put the returned ref on a View. */
export function useTourTarget(id: string) {
  const ref = useRef<HostInstance>(null);
  const register = useTour((s) => s.register);
  useEffect(() => register(id, ref), [id, register]);
  return ref;
}
