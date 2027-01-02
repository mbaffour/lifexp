/**
 * What people do all day, as they say it, and the one name it is counted under. Only what is over:
 * "did the laundry" is counted, "do the laundry" stays a plan. A name with a number ("2 loads of
 * laundry") is counted too. Words after it, such as "at lab meeting", are kept as a note.
 */
export interface Everyday { name: string; unit: string; count: number; note: string; /** Which one it was, and the note without it. */ what?: string; rest?: string; kept: RegExp }
/** Name, unit, how it is said once it is done, its name beside a number, and what a habit or metric of one's own may call it. */
type Row = [name: string, unit: string, done: string, noun: string, kept: string];
const ROWS: Row[] = [
  // Body
  ['Poops', 'times', '(?:pooped|poo[e]?d|pood|(?:took|had|did) (?:poops?|poos?|dump|shit|crap))', 'poops?|poos?|bowel movements?', 'poop|stool|bowel'],
  ['Pees', 'times', '(?:peed|urinated|(?:took|had|did|went) (?:pees?|wees?|piss))', 'pees?|wees?', '^pee'],
  ['Bathroom trips', 'trips', 'went to (?:bathroom|restroom|toilet|washroom|loo)', 'bathroom trips?', 'bathroom trip|toilet trip'],
  ['Sex', 'times', '(?:(?:had )?sex|made love)', 'sex', '^sex'],
  ['Masturbation', 'times', '(?:masturbated|jerked off|wanked)', 'masturbation', 'masturbat'],
  ['Farts', 'times', '(?:farted|passed gas)', 'farts?', '^fart'],
  ['Sneezes', 'times', 'sneezed', 'sneezes', '^sneez'],
  ['Burps', 'times', 'burped', 'burps', '^burp'],
  ['Headaches', 'times', '(?:got|had|woke up with) (?:bad )?(?:headaches?|migraines?)', 'headaches|migraines', 'headache|migraine'],
  ['Throwing up', 'times', '(?:threw up|vomited|puked)', 'vomits', 'throwing up|vomit'],
  ['Period starts', 'times', '(?:(?:got|started) period|period (?:started|came))', 'period starts', 'period'],
  ['Night wakings', 'times', 'woke up (?:in|during) (?:middle of )?night', 'night wakings?', 'night waking'],
  ['Naps', 'naps', '(?:napped|(?:took|had) (?:quick |short |long |power )?naps?)', 'naps?', '^nap'],
  // Food and drink
  ['Takeout', 'times', '(?:ordered|got|had|ate) (?:takeout|takeaways?|delivery|doordash|uber eats|food delivered)|ordered (?<what>pizzas?|chinese|thai|indian|mexican|sushi|burgers?|wings)', 'takeouts?|takeaways?', 'takeout|takeaway'],
  ['Meals out', 'meals', '(?:ate|dined|had (?:breakfast|brunch|lunch|dinner)) out', 'meals out', 'meals? out|eating out|restaurant'],
  ['Meals cooked', 'meals', '(?:cooked(?: (?:breakfast|brunch|lunch|dinner|supper|meals?|food))?|made (?:breakfast|brunch|lunch|dinner|supper)|meal prepped)', 'meals cooked', 'cook'],
  ['Meals', 'meals', '(?:ate|(?:ate|had|finished) (?:breakfast|brunch|lunch|dinner|supper|meals?|food))', 'meals?', '^(?:meals?|eating|times eaten|ate)$'],
  ['Snacks', 'times', '(?:snacked|(?:had|ate) snacks?)', 'snacks', '^snack'],
  ['Coffees', 'cups', '(?:had|drank|got|grabbed|made) (?:cups? of )?(?:coffees?|(?<what>(?:iced )?(?:lattes?|espressos?|cappuccinos?|mochas?|americanos?|cold brews?)))', '(?:cups? of )?coffees?', 'coffee'],
  ['Teas', 'cups', '(?:had|drank|made) (?:cups? of )?teas?', 'cups? of tea|teas', '^teas?$'],
  ['Sodas', 'drinks', '(?:had|drank) (?:cans? of )?(?:sodas?|(?<what>cokes?|pepsi|sprites?|fanta))', 'sodas?|cokes?', 'soda'],
  ['Alcohol', 'drinks', '(?:had|drank) (?:(?:glass(?:es)?|bottles?|cans?|pints?|shots?) of )?(?:alcohol|alcoholic drinks?|(?<what>beers?|(?:red |white )?wines?|cocktails?|whiske?y|vodka|tequila|ciders?|shots?|margaritas?))', 'beers?|cocktails?|(?:glass(?:es)? of )?wines?|glass(?:es)? of wine', 'alcohol|^beers?$|^wine$'],
  // Care
  ['Showers', 'showers', '(?:showered|bathed|(?:took|had) (?:hot |cold |quick )?(?:showers?|baths?))', 'showers?|baths?', 'shower'],
  ['Teeth brushed', 'times', 'brushed (?:teeth|tooth)', 'teeth brushings?', 'teeth|tooth'],
  ['Work days', 'days', '(?:went to|got to) (?:the )?(?:work|office|lab)', 'work ?days?', '^work ?days?$'],
  ['Journaling', 'times', '(?:journall?ed|wrote in (?:my |the )?journal)', 'journal entr(?:y|ies)', 'journal'],
  ['Flossing', 'times', 'flossed(?: teeth)?', 'flossings?', 'floss'],
  ['Hair washes', 'times', '(?:washed|shampooed) hair', 'hair washe?s?', 'hair wash|wash.* hair'],
  ['Shaves', 'times', 'shaved(?: (?:face|legs|beard|head))?', 'shaves', 'shav'],
  ['Haircuts', 'times', '(?:got|had) (?:haircuts?|hair cut|hair done)', 'haircuts', 'haircut'],
  ['Nails cut', 'times', '(?:cut|clipped|trimmed|did) (?:finger|toe)?nails', 'nail cuts', 'nails?'],
  ['Pills', 'pills', '(?:took|had) (?:meds|medicines?|medications?|pills?|tablets?|vitamins?|supplements?|antibiotics?|ibuprofen|advil|tylenol|aspirin|melatonin|painkillers?|zyrtec|claritin|benadryl|paracetamol)', 'pills?|tablets?', 'pills?|medic|vitamin|\\bmeds'],
  ['Doctor visits', 'visits', '(?:went to|saw|visited|had) (?:doctors?|dr|dentist|therapist|gp|physio|optometrist|eye doctor)(?: appointment)?', 'doctor visits?', 'doctor|dentist'],
  // Home
  ['Laundry', 'loads', '(?:(?:did|washed|ran|finished|put on|done) (?:loads?(?: of (?:laundry|washing|clothes))?|laundry|washing|clothes)|laundry done)', 'loads?(?: of)? (?:laundry|washing|clothes)|loads', 'laundry'],
  ['Dishes', 'times', '(?:(?:did|washed) (?:dishes|washing up)|(?:ran|loaded|unloaded|emptied) dishwasher)', 'dishes done', '^(?:do(?:ne)?(?: the)? )?dishes|dishwash'],
  ['Vacuuming', 'times', '(?:vacuumed|hoovered)(?: (?<what>.+))?', 'vacuumings', 'vacuum|hoover'],
  ['Trash out', 'times', '(?:(?:took|put) out (?:trash|rubbish|garbage|bins?|recycling)|took (?:trash|rubbish|garbage|bins?|recycling) out|emptied (?:trash|rubbish|garbage|bins?))', 'trash runs?', 'trash|rubbish|garbage|bins? out'],
  ['Beds made', 'times', 'made beds?', 'beds made', 'bed made|beds made|make.* bed'],
  ['Sheets changed', 'times', '(?:changed|washed) (?:bed ?)?(?:sheets|bedding)', 'sheet changes?', 'sheets|bedding'],
  ['Plants watered', 'times', 'watered (?:plants?|garden|flowers)', 'plant waterings?', 'plants'],
  ['Cleaning', 'times', '(?:cleaned|mopped|swept|dusted|scrubbed|tidied)(?: up)?(?: (?<what>.+))?', 'cleanings?', '^clean|^tidy'],
  ['Grocery trips', 'trips', '(?:went (?:grocery|food) shopping|(?:bought|got|did) (?:groceries|(?:grocery|food) shopping|food shop)|went to (?:grocery store|supermarket))', 'grocery (?:trips?|runs?)', 'grocer'],
  ['Dog walks', 'walks', '(?:walked|took out) dogs?', 'dog walks?', 'dog'],
  ['Pet feeds', 'feeds', 'fed (?:cats?|dogs?|pets?|fish|birds?)', 'pet feeds', 'feed.* (?:cat|dog|pet)|pet feed'],
  ['Diapers', 'times', 'changed (?:diapers?|nappy|nappies)', 'diapers?|nappies|nappy', 'diaper|napp(?:y|ies)'],
  ['Feeds', 'feeds', '(?:fed (?:baby|son|daughter)|breastfed|nursed(?: baby)?)', 'feeds', '^feeds?$'],
  // Work and study
  ['Experiments', 'times', '(?:ran|did|set up|started|finished|completed|repeated) (?:experiments?|(?<what>pcrs?|qpcrs?|gels?|westerns?(?: blots?)?|(?:[a-z]+ )?assays?|elisas?|transfections?|cell cultures?|trials?))', 'experiments?|assays?', 'experiment'],
  ['Presentations', 'times', '(?:gave (?:[a-z]+ ){1,3}(?:talk|presentation|lecture)|(?:gave|did|had|delivered|finished) (?:presentations?|talks?|speech|speeches|pitch|seminar|poster)|presented(?: (?<what>.+))?)', 'presentations?', 'presentation|^talks'],
  ['Meetings', 'meetings', '(?:had|attended|went to|joined|led|ran|finished|sat through) (?:(?<what>zoom|team|lab|work|staff|client|group) )?meetings?', 'meetings?', 'meeting'],
  ['Emails sent', 'emails', '(?:sent|answered|wrote|replied to) (?:e-?mails?)', 'emails sent', 'e-?mails?'],
  ['Papers read', 'papers', 'read (?:papers?|(?:journal |research )?articles?)', 'papers read', 'papers?'],
  ['Classes', 'classes', '(?:went to|attended|had|taught|sat through) (?:class|classes|lectures?|seminars?)', 'classes|lectures', '^class|lecture'],
  ['Exams', 'exams', '(?:took|had|sat|wrote|finished) (?:exams?|quiz|quizzes|midterms?|finals?)', 'exams', '^exam'],
  ['Homework', 'times', '(?:did|finished|submitted|turned in) (?:homeworks?|assignments?)', 'assignments', 'homework|assignment'],
  ['Study sessions', 'times', 'studied', 'study sessions?', 'stud(?:y|ies)'],
  ['Job applications', 'applications', '(?:applied (?:to|for) (?:jobs?|positions?|internships?|(?<what>.+))|(?:sent|submitted) (?:job )?applications?)', '(?:job )?applications', 'application'],
  ['Interviews', 'interviews', '(?:had|did) (?:job )?interviews?', 'interviews', 'interview'],
  // People and mind
  ['Time with friends', 'times', '(?:hung out|met up|caught up|(?:hung out with|met up with|caught up with|saw|met|visited|talked to) friends?)', 'friends? hangouts?', 'friends?'],
  ['Dates', 'dates', '(?:went on|had) dates?(?: night)?', 'date nights?', '^dates?$|date night'],
  ['Calls', 'calls', '(?:(?:had|made|took|got) (?:phone |video )?calls?|(?:called|phoned|facetimed|rang) (?<what>.+))', '(?:phone |video )calls', '^(?:phone )?calls?$'],
  ['Hugs', 'hugs', '(?:hugged(?: (?<what>.+))?|(?:gave|got|had) hugs?)', 'hugs', '^hug'],
  ['Kisses', 'kisses', '(?:kissed(?: (?<what>.+))?|(?:gave|got) kiss(?:es)?)', 'kisses', '^kiss'],
  ['Arguments', 'times', '(?:argued|fought|(?:had|got into|got in) (?:arguments?|fights?))', 'arguments', 'argument'],
  ['Cries', 'times', 'cried', 'cries', '^(?:cries|cry)'],
  ['Laughs', 'times', 'laughed', 'laughs', '^laugh'],
  ['Prayers', 'times', 'prayed', 'prayers', '^pray'],
  ['Worship', 'times', 'went to (?:church|mosque|temple|synagogue|mass)', 'church visits?', 'worship|church|mosque|temple|synagogue'],
  // Moving
  ['Push-ups', 'push-ups', 'did push[- ]?ups', 'push[- ]?ups?', 'push[- ]?up'],
  ['Sit-ups', 'sit-ups', 'did sit[- ]?ups', 'sit[- ]?ups?', 'sit[- ]?up'],
  ['Pull-ups', 'pull-ups', 'did pull[- ]?ups', 'pull[- ]?ups?', 'pull[- ]?up'],
  ['Squats', 'squats', 'did squats', 'squats?', '^squat'],
  ['Runs', 'runs', '(?:ran|jogged|went (?:for|on) (?:runs?|jogs?)|went (?:running|jogging))', 'runs', '^(?:runs?|running|jogging)$'],
  ['Walks', 'walks', '(?:walked|went (?:for|on) walks?|(?:took|had) walks?|went walking)', 'walks', '\\bwalks?$'],
  ['Stretches', 'times', 'stretched', 'stretches', '^stretch'],
  // Out and about
  ['Gas fill-ups', 'times', '(?:(?:got|bought|pumped) (?:gas|petrol)|filled up(?: (?:car|tank|gas))?)', 'fill-?ups', 'gas|petrol|fuel'],
  ['Drives', 'drives', 'drove(?: (?<what>home|back|there))?', 'drives', '^(?:drives?|driving)$'],
  ['Rides', 'rides', 'took (?<what>bus|train|subway|metro|tram|uber|lyft|taxi|cab)', '(?:bus|train|uber|taxi) rides?', '^rides?$|bus|train rides?'],
  ['Flights', 'flights', '(?:flew|took flights?)', 'flights', 'flight'],
  // Fun
  ['Movies', 'movies', '(?:(?:watched|saw) (?:movies?|films?)|went to (?:movies|cinema))', 'movies|films', 'movie|film'],
  ['Episodes', 'episodes', 'watched (?:episodes?|shows?|tv)', 'episodes', 'episode'],
  ['Games played', 'games', '(?:played (?:(?:video|board) )?games?|gamed)', 'games played', '^(?:video )?gam(?:es?|ing)'],
  ['Books finished', 'books', 'finished (?:reading )?books?', 'books finished', 'books'],
  ['Cigarettes', 'cigarettes', '(?:smoked(?: (?:cigarettes?|cigs?))?|had (?:cigarettes?|cigs?|smoke))', 'cigarettes?|cigs?', 'cigarette|smok'],
  ['Vapes', 'times', 'vaped', 'vapes', '^vap'],
];
const KNOWN = ROWS.map(([name, unit, done, noun, kept]) => ({ name, unit, done: new RegExp(`^${done}$`), noun: new RegExp(`^(?:${noun})$`), kept: new RegExp(kept, 'i') }));

const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, once: 1, twice: 2 };
/** A number with one of these is how much, not how often. */
const MEASURED = /\d\s*(?:h|hrs?|hours?|m|mins?|minutes?|sec(?:ond)?s?|days?|weeks?|months?|years?|miles?|mi|km|kgs?|lbs?|pounds?|ml|oz|mg|g|%|am|pm|o'?clock|steps?)\b|\d[:/]\d|[$€£]/i;
const AFTER = /\s(?=(?:with|at|to|for|about|on|in|from|by|after|before|during|because|while|of|using)\s)/g;
/** Done to a number of something that has no name here: "fixed 2 bugs" is Bugs fixed. */
const MADE: Record<string, string> = { ate: 'eaten', wrote: 'written', drove: 'driven', took: 'taken', saw: 'seen', gave: 'given', ran: 'run', drank: 'drunk', sent: 'sent', bought: 'bought', made: 'made', read: 'read', sold: 'sold', found: 'found', caught: 'caught', built: 'built', taught: 'taught', met: 'met', won: 'won', lost: 'lost', drew: 'drawn', planted: 'planted' };

/** The words with their number taken out, in small letters and without "the" and "my". */
function plainly(text: string): { words: string; count?: number } | undefined {
  if (MEASURED.test(text)) return undefined;
  let count: number | undefined, twice = false;
  const take = (value: number) => { if (count !== undefined) twice = true; count = value; return ' '; };
  const words = ` ${text.toLowerCase()} `
    .replace(/\s(?:x ?(\d+)|(\d+) ?x)(?=\s)/g, (_, a, b) => take(+(a ?? b)))
    .replace(/\s(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) times(?=\s)/g, (_, n) => take(NUMBERS[n] ?? +n))
    .replace(/\s(?:a )?couple (?:of )?/g, () => `${take(2)}`)
    .replace(/\s(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|once|twice)(?: more)?(?=\s)/g, (_, n) => take(NUMBERS[n] ?? +n))
    
    .replace(/^ (?:an? )?(?=(?:glass|cup|load|can|pint|shot|bottle) of )/, () => (count === undefined ? take(1) : ' '))
    .replace(/\s(?:an?|the|my|our|some|another|his|her|their|more)(?=\s)/g, ' ').replace(/\s(?:an?|the|my|our|some|another)(?=\s)/g, ' ').replace(/\s(?:today|again|already|finally|myself|all|good|great|bad|nice|big|little|huge|boring|long|quick)(?=\s)/g, ' ').replace(/\s+/g, ' ').trim();
  return twice || (count !== undefined && (!Number.isInteger(count) || count < 1 || count > 999)) ? undefined : { words, count };
}

const upper = (text: string) => text[0].toUpperCase() + text.slice(1);
export function everyday(typed: string): Everyday | undefined {
  const text = typed.trim().replace(/[.!]+$/, '').replace(/^(?:i(?:['’]?ve| have)? )?(?:(?:just|already|finally|also) )*/i, '').replace(/\s+/g, ' ');
  if (!text || text.length > 120) return undefined;
  // "Video call with mom 40 min" was a call. Without its length it may be a plan.
  const call = text.match(/^(?:phone |video |zoom )?call with (.+ \d+ ?(?:h|hrs?|hours?|min|mins|minutes?))$/i);
  if (call) return { name: 'Calls', unit: 'calls', count: 1, note: `with ${call[1]}`, kept: /^(?:phone )?calls?$/i };
  // "Experiment failed" says it was done, and how it went.
  const went = text.match(/^(?:(?:the|my|today['’]?s) )?(?:([\p{L}-]+) )?experiments? ((?:did(?: not|n['’]?t) work|failed|worked|succeeded|went)\b.*)$/iu);
  if (went) return { name: 'Experiments', unit: 'times', count: 1, note: [went[1], went[2]].filter(Boolean).join(' '), kept: /experiment/i };
  const how = text.match(/^(failed|successful|good|bad) experiment$/i);
  if (how) return { name: 'Experiments', unit: 'times', count: 1, note: how[1].toLowerCase(), kept: /experiment/i };
  // The whole line first, then the longest beginning that says something, with the rest as a note.
  const cuts = [text.length, ...[...text.matchAll(AFTER)].map((match) => match.index).reverse()];
  for (const cut of cuts) {
    const head = plainly(text.slice(0, cut)), rest = text.slice(cut).trim();
    // A time that is still to come makes it a plan.
    if (/\b(?:\d{1,2}(?::\d\d)? ?[ap]m|tomorrow|tonight|next (?:week|month))\b/i.test(rest)) return undefined;
    if (!head?.words) continue;
    for (const row of KNOWN) {
      const match = head.words.match(row.done), named = !match && head.count !== undefined && !rest && row.noun.test(head.words);
      if (!match && !named) continue;
      const what = match?.groups?.what ?? (named && /^(?:Alcohol|Sodas)$/.test(row.name) ? head.words.replace(/^.+ of /, '') : ''), note = [what, rest].filter(Boolean).join(' ');
      // "called the meeting off" and "called in sick" are no phone calls.
      if (row.name === 'Calls' && /\b(off|in sick|out|it)\b/.test(what)) return undefined;
      // "Called mom about rent" is mom, and rent is what it was about.
      const who = /^(?:Calls|Hugs|Kisses)$/.test(row.name) ? what.match(/^(.+?) ((?:about|for|at|before|after|on|to|because|from) .+)$/) : null;
      return { name: row.name, unit: row.unit, count: head.count ?? 1, note, kept: row.kept, ...(what ? { what: /^(?:coffees|alcohol|sodas|takeout)$/i.test(row.name) ? what.replace(/s$/, '') : who?.[1] ?? what, rest: [who?.[2], rest].filter(Boolean).join(' ') } : {}) };
    }
    if (rest) continue;
    const practised = head.words.match(/^practi[cs]ed (\p{L}[\p{L} ]{1,24})$/u)?.[1];
    if (practised) return { name: `${upper(practised)} practice`, unit: 'times', count: head.count ?? 1, note: '', kept: new RegExp(`^${practised}\\b`, 'i') };
    const [, verb, thing] = (head.count !== undefined && head.words.match(/^(\p{L}+) (\p{L}[\p{L}'-]*s(?: \p{L}+s)?)$/u)) || [];
    if (!verb || (!MADE[verb] && !/^(?:did|had|got|done)$/.test(verb) && !/[^aeu]ed$|[^ue]ied$/.test(verb)) || /^(?:words?|pages?|cups?|glass(?:es)?|things?|ones?|sets?|reps?|points?)\b/.test(thing)) continue;
    const name = upper(/^(?:did|had|got|done)$/.test(verb) ? thing : `${thing} ${MADE[verb] ?? verb}`);
    return { name, unit: 'times', count: head.count!, note: '', kept: new RegExp(`^${name}$`, 'i') };
  }
  return undefined;
}
/** Who "call family" is about. */
export const isFamily = (note: string) => /\b(mom|mum|mother|dad|father|parents|sister|brother|family|grand\w+|aunt|uncle|cousin|son|daughter)\b/i.test(note);
