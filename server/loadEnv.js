import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const isTestProcess =
  process.env.NODE_ENV === 'test' ||
  process.execArgv.some((arg) => arg === '--test' || arg.startsWith('--test-'));

if (!isTestProcess) {
  const serverDir = path.dirname(fileURLToPath(import.meta.url));
  dotenv.config({ path: path.join(serverDir, '.env') });
}
