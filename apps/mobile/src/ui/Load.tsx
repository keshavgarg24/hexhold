import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ApiError } from '../api/client';
import { ErrorState } from './base';

/**
 * One way to show data that arrives later: a skeleton shaped like the result while it loads,
 * a plain explanation with a retry when it fails, and the real content when it is here.
 */
export function Load<T>({
  query,
  skeleton,
  children,
}: { query: UseQueryResult<T>; skeleton: ReactNode; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) {
    const message =
      query.error instanceof ApiError ? query.error.message : 'Something went wrong. Try again.';
    return <ErrorState message={message} onRetry={() => void query.refetch()} />;
  }
  return <>{skeleton}</>;
}
