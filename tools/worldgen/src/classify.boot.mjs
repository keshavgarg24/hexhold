// Lets the worker thread load TypeScript.
import { register } from 'tsx/esm/api';

register();
await import('./classify.ts');
