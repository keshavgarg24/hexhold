import Constants from 'expo-constants';

/** Where the server lives. Set EXPO_PUBLIC_API_URL to try the app against a server on your own network. */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'https://hexhold.online').replace(/\/$/, '');
export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';
export const PUBLIC_ROOM_ID = 'world';
export const WORLD_URL = `${API_URL}/world`;
