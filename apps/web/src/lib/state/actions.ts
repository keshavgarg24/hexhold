import { DEPOT_REFUSAL_TEXT, REFUSAL_TEXT, evaluateDepot } from '@hexhold/shared';
import { game } from './game.svelte';
import { send } from './socket';
import { HOME_ZOOM, flyTo, ui } from './ui.svelte';

export function act(cell: string) {
  const move = game.preview(cell);
  if (!move) return;
  if (!move.ok) game.notify(REFUSAL_TEXT[move.reason], 'bad');
  else if (game.myFocus) game.notify('The map is quiet while you focus.', 'info');
  else if ((game.energy?.spendable ?? 0) < move.cost)
    game.notify(`You need ${move.cost} energy for that.`, 'bad');
  else if (!send({ type: 'move', cell })) game.notify('Still reconnecting. Try again in a moment.', 'bad');
}

export function depotCheck(cell: string) {
  const me = game.me;
  if (!me || !game.self) return null;
  return evaluateDepot({
    rules: game.rules,
    cell,
    playerId: me.id,
    at: (c) => game.cells.get(c),
    isCapital: !!game.capitalOwner(cell),
    cellsHeld: game.self.stats.cells,
    depots: game.self.depots,
  });
}

export function buildDepot(cell: string) {
  const check = depotCheck(cell);
  if (!check) return;
  if (!check.ok) game.notify(DEPOT_REFUSAL_TEXT[check.reason], 'bad');
  else if ((game.energy?.spendable ?? 0) < check.cost)
    game.notify(`A depot costs ${check.cost} energy.`, 'bad');
  else send({ type: 'depot', cell });
}

export function flare(cell: string) {
  if (send({ type: 'flare', cell })) ui.flaring = false;
}

export function goHome() {
  if (game.me?.capital) flyTo(game.me.capital, HOME_ZOOM);
  else game.notify('Found your capital first.', 'info');
}

export function findLandfall() {
  game.landfall = null;
  send({ type: 'landfall', invite: game.invite ?? undefined });
}

export function sweep(cell: string) {
  const plan = game.previewSweep(cell);
  if (!plan) return;
  if ((game.energy?.spendable ?? 0) < plan.cost) game.notify(`That sweep needs ${plan.cost} energy.`, 'bad');
  else send({ type: 'sweep', cell });
}
