// Development only: lets a worker thread load TypeScript. The build compiles the worker instead.
import { register } from 'tsx/esm/api';

register();
await import('./networkWorker.ts');
