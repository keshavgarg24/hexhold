import { config } from 'zod';

// The site's security policy forbids building code from text, so validation must not try to.
config({ jitless: true });
