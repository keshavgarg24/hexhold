import { toast } from '../ui/Toast';
import { send } from './socket';
import { useGame } from './store';

const offline = () => toast('Still reconnecting. Try again in a moment.', 'bad');

/** Every move is decided by the server, which answers with the new cells or the reason it said no. */
export function claim(cell: string) {
  if (!send({ type: 'move', cell })) offline();
}
export function sweep(cell: string) {
  if (!send({ type: 'sweep', cell })) offline();
}
export function buildDepot(cell: string) {
  if (!send({ type: 'depot', cell })) offline();
}
export function findLandfall() {
  useGame.setState({ landfall: null });
  if (!send({ type: 'landfall' })) offline();
}
