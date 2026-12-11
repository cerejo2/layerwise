/**
 * Writes the Showroom's poses (apps/web/src/showroom/shelf.json) and the landing page's story
 * (apps/web/src/landing/story.json) with the real engine. Run it after changing the engine when
 * shelf.test.ts or story.test.ts says they're stale.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { computeStory } from '../apps/web/src/landing/story';
import { computeShelf } from '../apps/web/src/showroom/shelf';

const out = resolve(import.meta.dirname, '../apps/web/src/showroom/shelf.json');
const shelf = computeShelf();
const options = { ...(await resolveConfig(out)), filepath: out };
writeFileSync(out, await format(JSON.stringify(shelf), options));
for (const e of shelf)
  console.log(`${e.id.padEnd(13)} ${e.pose.padEnd(10)} ${e.supportBefore} → ${e.supportAfter} mm³`);
console.log(`Wrote ${out}`);

const storyOut = resolve(import.meta.dirname, '../apps/web/src/landing/story.json');
const story = computeStory();
writeFileSync(
  storyOut,
  await format(JSON.stringify(story), { ...(await resolveConfig(storyOut)), filepath: storyOut }),
);
for (const p of story.poses)
  console.log(
    `${p.key.padEnd(13)} ${p.support} mm³ · ${p.height} mm · along the load: ${p.alongLoad}`,
  );
console.log(`${story.tried} orientations · ${story.material} · wrote ${storyOut}`);
