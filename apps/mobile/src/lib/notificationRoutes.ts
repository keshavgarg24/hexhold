/** Where a tapped notification should take you. A lock screen never says more than this. */
export const routeFor = (data: unknown): string | null => {
  const { kind, room } = (data ?? {}) as { kind?: string; room?: string };
  const toRoom = room && /^[A-Za-z0-9_-]{1,40}$/.test(room) ? `/rooms/${room}` : '/(tabs)/rooms';
  switch (kind) {
    case 'checkin':
      return '/focus/running';
    case 'message':
    case 'mention':
      return '/(tabs)/chat';
    case 'request':
    case 'approved':
    case 'sprint':
      return toRoom;
    case 'follow':
      return '/(tabs)/me';
    case 'buddy':
      return '/buddies';
    case 'plan':
    case 'lastcall':
    case 'streak':
    case 'comeback':
    case 'first':
      return '/(tabs)/focus';
    case 'defend':
      return '/(tabs)/map';
    default:
      return null;
  }
};
