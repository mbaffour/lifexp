import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
try {
  const { everyday } = await server.ssrLoadModule('/src/utils/everyday.ts'), { COUNT_IDEAS } = await server.ssrLoadModule('/src/data/ideas.ts');
  const said = (text) => { const e = everyday(text); return e ? `${e.name} ${e.count}${e.note ? ` (${e.note})` : ''}` : ''; };
  const cases = {
    'did 2 loads of laundry': 'Laundry 2', 'I did the laundry': 'Laundry 1', '2 loads of laundry': 'Laundry 2', 'washed 3 loads': 'Laundry 3', 'ate': 'Meals 1', 'ate 3 times today': 'Meals 3', 'had lunch with Sam': 'Meals 1 (with Sam)', 'ate out': 'Meals out 1',
    'pooped twice': 'Poops 2', 'took a dump': 'Poops 1', 'peed': 'Pees 1', 'ran an experiment': 'Experiments 1', 'did 3 experiments': 'Experiments 3', 'ran a PCR with the new primers': 'Experiments 1 (pcr with the new primers)', 'gave a presentation at lab meeting': 'Presentations 1 (at lab meeting)',
    'gave a presentation to 30 people': 'Presentations 1 (to 30 people)', 'had a good meeting with my boss': 'Meetings 1 (with my boss)', 'called mom': 'Calls 1 (mom)', 'cleaned the bathroom': 'Cleaning 1 (bathroom)', 'a couple of beers': 'Alcohol 2 (beers)', 'had a couple of beers': 'Alcohol 2 (beers)', 'glass of wine': 'Alcohol 1 (wine)', 'had an iced latte': 'Coffees 1 (iced latte)', 'ordered pizza': 'Takeout 1 (pizza)',
    'fixed 2 bugs': 'Bugs fixed 2', 'wrote 4 reviews': 'Reviews written 4', 'drove home': 'Drives 1 (home)', 'practiced piano': 'Piano practice 1', "I've just showered.": 'Showers 1', 'sneezed x4': 'Sneezes 4',
    // Plans, amounts and what is not known are left to the rest of the box.
    'do the laundry': '', 'wash the dishes': '', 'call mom': '', 'laundry': '', 'presentation': '', 'presentation friday': '', 'took a poop at 11pm': '', 'studied 2 hours': '', 'ran 3 miles': '', 'called the meeting off': '', 'ate pasta': '', 'had pizza for lunch': '', 'meeting at 3': '', 'need 2 eggs': '', 'feed 2 cats': '', 'wrote 500 words': '', 'clean 2 rooms': '', 'watered': '', 'had 2 meetings and 3 calls': '',
  };
  const wrong = Object.entries(cases).filter(([text, want]) => said(text) !== want).map(([text, want]) => `${text}: got "${said(text)}", want "${want}"`);
  assert.deepEqual(wrong, []);
  // An idea and the words for it go by one name, so the button and the box count the same thing.
  const names = new Set(COUNT_IDEAS.flatMap(([, ideas]) => ideas.map(([name]) => name)));
  for (const [text] of Object.entries(cases).filter(([, want]) => /^(Laundry|Experiments|Presentations|Meetings|Calls|Cleaning|Showers|Poops|Pees|Meals|Alcohol)/.test(want))) assert.ok(names.has(everyday(text).name), text);
  assert.equal(names.size, COUNT_IDEAS.flatMap(([, ideas]) => ideas).length);
  console.log(`ok ${Object.keys(cases).length} everyday sentences`);
} finally { await server.close(); }
