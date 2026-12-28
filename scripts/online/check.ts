/**
 * Checks a real Supabase project from the outside, the way the app uses it: "npm run online:check". Two accounts with random
 * names are made and deleted again. ONLINE_URL and ONLINE_KEY choose another project than the one in src/config/online.ts.
 */
import { ONLINE } from '../../src/config/online.ts';
import { contract } from '../../tests/online/contract.ts';

const url = process.env.ONLINE_URL || ONLINE.url;
const key = process.env.ONLINE_KEY || ONLINE.key;
const { steps, tidy } = contract({ url, key, fetch });

console.log(`Checking ${url}`);
let failed = 0;
for (const { name, run } of steps) {
  const from = performance.now();
  try {
    await run();
    console.log(`ok      ${name} (${Math.round(performance.now() - from)} ms)`);
  } catch (e) {
    failed++;
    console.log(`FAILED  ${name}\n        ${e instanceof Error ? e.message : String(e)}`);
  }
}
await tidy();
console.log(failed ? `${failed} of ${steps.length} checks failed` : `All ${steps.length} checks passed`);
process.exitCode = failed ? 1 : 0;
