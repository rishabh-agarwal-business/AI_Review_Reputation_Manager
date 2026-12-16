import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Command-line scripts don't start the Nest app, so nothing reads apps/api/.env for them.
 * Load it here when it exists (locally). On the server the variables already come from Docker.
 */
const file = resolve(__dirname, '../../.env');
if (existsSync(file)) process.loadEnvFile(file);
