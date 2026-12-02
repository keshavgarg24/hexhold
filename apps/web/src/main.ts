import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/figtree';
import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import { game } from './lib/state/game.svelte';
import { startConnection } from './lib/state/socket';

const url = new URL(location.href);
const invite = url.searchParams.get('banner')?.toUpperCase();
if (invite && /^[A-Z0-9]{6}$/.test(invite)) {
  game.invite = invite;
  url.searchParams.delete('banner');
  history.replaceState(null, '', url);
}

const roomCode = url.searchParams.get('join')?.toUpperCase();
if (roomCode && /^[A-Z0-9]{8}$/.test(roomCode)) {
  game.roomInvite = roomCode;
  url.searchParams.delete('join');
  history.replaceState(null, '', url);
}

startConnection();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .register('/sw.js')
    .catch((error: Error) => console.warn('Offline caching is off', error));
}

export default mount(App, { target: document.getElementById('app') as HTMLElement });
