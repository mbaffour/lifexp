import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const assets = (await readdir('dist/assets')).sort().map(name => 'assets/'+name);
const hash = createHash('sha256');
for (const asset of ['index.html','manifest.webmanifest','sw.js',...assets]) hash.update(await readFile('dist/'+asset));
const sw = await readFile('dist/sw.js','utf8');
await writeFile('dist/sw.js', sw.replace('__BUILD_ID__',hash.digest('hex').slice(0,16)).replace('/* BUILD_ASSETS */',assets.map(a=>JSON.stringify(a)).join(', ')));
