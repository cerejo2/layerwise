/**
 * Writes the Showroom's poses (apps/web/src/showroom/shelf.json) with the real engine.
 * Run it after changing the engine when apps/web/src/showroom/shelf.test.ts says they're stale.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { computeShelf } from '../apps/web/src/showroom/shelf';

const out = resolve(import.meta.dirname, '../apps/web/src/showroom/shelf.json');
const shelf = computeShelf();
const options = { ...(await resolveConfig(out)), filepath: out };
writeFileSync(out, await format(JSON.stringify(shelf), options));
for (const e of shelf)
  console.log(`${e.id.padEnd(13)} ${e.pose.padEnd(10)} ${e.supportBefore} → ${e.supportAfter} mm³`);
console.log(`Wrote ${out}`);
