// What is happening in the game right now, handed to Pip with a question that asks about it.
import { PUBLIC_ROOM_ID } from '@hexhold/shared';
import type { Focus } from '../focus/focus';
import type { RoomExtras } from '../rooms/extras';
import type { Rooms } from '../rooms/rooms';

const ABOUT_NOW =
  /leader|board|rank|top|winn|first|best|online|players?|how many|busy|active|rooms?|season|streak|my |mera|meri|today|aaj|kaun|who|score|stats?|castle|focus(ed)?/i;

export const asksAboutNow = (question: string) => ABOUT_NOW.test(question);

export function liveFacts(rooms: Rooms, focus: Focus, extras: RoomExtras, season: () => number | null) {
  /** Public facts for anyone; a signed-in player also hears their own numbers, and nobody else's. */
  return async (viewer: string | null, utcOffset: number): Promise<string> => {
    const facts: string[] = [];
    const engine = await rooms.engine(PUBLIC_ROOM_ID);
    if (engine) {
      const board = engine.world.standings().slice(0, 5);
      facts.push(
        board.length
          ? `Public world leaderboard: ${board.map((e, i) => `${i + 1}. ${e.name}${e.isBanner ? ' (banner)' : ''} with ${e.score} points and ${e.cells} hexagons`).join('; ')}.`
          : 'The public world leaderboard is empty right now; nobody holds land yet.',
      );
    }
    const online = rooms.loaded().reduce((sum, e) => sum + e.hub.playersOnline, 0);
    facts.push(`Players online right now: ${online}.`);
    const ends = season();
    if (ends)
      facts.push(
        `The public season ends in about ${Math.max(1, Math.round((ends - Date.now()) / 3_600_000))} hours.`,
      );
    const listed = await rooms.directory(null, { q: '', purpose: '', sort: 'active', page: 0 });
    facts.push(
      listed.rooms.length
        ? `Busiest listed rooms: ${listed.rooms
            .slice(0, 5)
            .map((r) => `${r.name} (${r.purpose}, ${r.members} members)`)
            .join('; ')}.`
        : 'There are no listed rooms yet.',
    );
    if (viewer) {
      const [{ stats }, castles] = await Promise.all([
        focus.overview(viewer, utcOffset),
        extras.castles(viewer),
      ]);
      facts.push(
        `The person asking: ${stats.streak}-day streak (best ${stats.bestStreak}), ${stats.todayMinutes} focus minutes today, ${stats.weekMinutes} this week, ${stats.sessions} sessions in all, daily goal ${stats.dailyGoal} minutes.`,
        castles.length
          ? `Their land: ${castles.map((c) => `${c.lands} hexagons in ${c.roomName}`).join(', ')}.`
          : 'They have no castle yet.',
      );
    }
    return facts.join('\n');
  };
}
