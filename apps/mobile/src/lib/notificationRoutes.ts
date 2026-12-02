/** Where a tapped notification should take you. A lock screen never says more than this. */
export const routeFor = (data: unknown): '/focus/running' | '/(tabs)/chat' | null => {
  const kind = (data as { kind?: string } | null)?.kind;
  return kind === 'checkin' ? '/focus/running' : kind === 'message' ? '/(tabs)/chat' : null;
};
