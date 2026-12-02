import { energyStats, regenerate } from '@hexhold/shared';
import { useEffect, useState } from 'react';
import { rulesOf, useGame } from './store';

/** Energy as it is right now, refilling second by second between the server's updates. */
export function useEnergy() {
  const self = useGame((s) => s.self);
  const room = useGame((s) => s.room);
  const skew = useGame((s) => s.skew);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (!self) return null;
  const rules = rulesOf(room);
  const { max, regenMs } = energyStats(rules, self.stats.wonders);
  const current = regenerate(rules, self.energy, self.stats.wonders, now + skew);
  const progress = current.value >= max || !regenMs ? 0 : Math.min(1, (now + skew - current.at) / regenMs);
  return {
    value: current.value,
    max,
    progress,
    supplies: self.supplies,
    spendable: current.value + self.supplies,
  };
}
