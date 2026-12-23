import { resolve } from 'node:path';
import { generate } from './agent.mjs';

const root = process.argv[2];
if (!root) throw new Error('Usage: node copy-to-agent.mjs <agent directory containing app.json> [--update]');
console.log(await generate(resolve(root), {update:process.argv.includes('--update')}));
