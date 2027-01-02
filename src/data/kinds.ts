import { nameKey, isStool } from '../utils/insights';

/** What to ask once one is logged, and words to start with until there are words of their own. */
const KINDS: [string, string, string[]][] = [
  ['Snacks', 'What was the snack?', ['chips', 'fruit', 'nuts', 'cookies', 'yogurt', 'chocolate']],
  ['Meals', 'What did you eat?', ['breakfast', 'lunch', 'dinner']],
  ['Coffees', 'What kind of coffee?', ['black', 'latte', 'espresso', 'iced', 'decaf']],
  ['Teas', 'What kind of tea?', ['green', 'black', 'herbal', 'chai']],
  ['Sodas', 'Which soda?', ['cola', 'diet', 'ginger ale', 'energy drink']],
  ['Alcohol', 'What did you drink?', ['beer', 'wine', 'cocktail', 'spirits']],
  ['Sweets', 'What was it?', ['chocolate', 'candy', 'ice cream', 'cake', 'cookies']],
  ['Takeout', 'What did you order?', ['pizza', 'burger', 'chinese', 'thai', 'mexican']],
  ['Meals out', 'Where did you eat?', []],
  ['Meals cooked', 'What did you cook?', []],
  ['Fruit and veg', 'Which ones?', ['apple', 'banana', 'berries', 'salad', 'vegetables']],
  ['Pills', 'Which one?', ['vitamins', 'painkiller', 'allergy']],
  ['Headaches', 'What may have set it off?', ['stress', 'little sleep', 'screens', 'no water']],
  ['Doctor visits', 'What was it for?', ['checkup', 'dentist', 'eyes']],
  ['Laundry', 'What was in it?', ['clothes', 'towels', 'sheets', 'darks', 'whites']],
  ['Cleaning', 'What did you clean?', ['kitchen', 'bathroom', 'bedroom', 'floors']],
  ['Grocery trips', 'Where?', []],
  ['Experiments', 'Which experiment?', []],
  ['Presentations', 'What was it about?', []],
  ['Meetings', 'Who or what was it with?', ['team', 'lab', 'one on one']],
  ['Papers read', 'What was it about?', []],
  ['Classes', 'Which class?', []],
  ['Exams', 'Which exam?', []],
  ['Homework', 'For which class?', []],
  ['Study sessions', 'What did you study?', []],
  ['Job applications', 'Where did you apply?', []],
  ['Interviews', 'Who with?', []],
  ['Drives', 'Where to?', ['work', 'home', 'errands']],
  ['Rides', 'What did you take?', ['bus', 'train', 'taxi', 'bike']],
  ['Flights', 'Where to?', []],
  ['Movies', 'Which movie?', []],
  ['Episodes', 'Which show?', []],
  ['Games played', 'Which game?', []],
  ['Books finished', 'Which book?', []],
  ['Dates', 'What did you do?', ['dinner', 'movie', 'walk']],
  ['Time with friends', 'Who with?', []],
  ['Hugs', 'Who with?', []], ['Kisses', 'Who with?', []],
  ['Calls', 'Who with?', ['mom', 'dad', 'friend', 'work']],
  ['Arguments', 'What was it about?', []],
  ['Worries', 'What about?', ['work', 'money', 'health', 'family']],
  ['Cries', 'What about?', []], ['Laughs', 'What about?', []],
  ['Impulse buys', 'What did you buy?', ['clothes', 'food', 'gadget', 'online']],
];
const BY = new Map(KINDS.map(([name, ask, ideas]) => [nameKey(name), { ask, ideas }]));
/** One pee is like the next, so nothing is asked. Poops have shapes of their own to pick from. */
const PLAIN = new Set(['Pees', 'Farts', 'Sneezes', 'Hot flashes', 'Night wakings', 'Naps', 'Sex', 'Showers', 'Hair washes', 'Flossing', 'Haircuts', 'Teeth brushed', 'Stretches', 'Walks', 'Dishes', 'Vacuuming', 'Trash out', 'Beds made', 'Sheets changed', 'Plants watered', 'Dog walks', 'Pet feeds', 'Diapers', 'Feeds', 'Emails sent', 'Gas fill-ups', 'Prayers', 'Cigarettes', 'Vapes', 'Swear words', 'Phone checks'].map(nameKey));

export interface Kind { ask: string; ideas: string[] }
/** The question for something that is counted. Undefined where there is nothing worth asking, unless they say what it was anyway (`used`). */
export function kindOf(name: string, used = false): Kind | undefined {
  const key = nameKey(name), known = BY.get(key);
  return known ?? (!used && (PLAIN.has(key) || isStool(name)) ? undefined : { ask: 'What was it?', ideas: [] });
}
