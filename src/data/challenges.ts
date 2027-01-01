/**
 * Challenges to take on. Three kinds: one tick a day (`days`, with a different small thing each
 * day when there is a `list`), ones the logs answer by themselves (`count` or `sum`), and bingo cards.
 * Keep them safe for anyone: nothing about eating less, losing weight, going without sleep or pain.
 */
export type Group = 'Quick' | 'Move' | 'Mind' | 'Home' | 'People' | 'Create' | 'Screens' | 'Money' | 'Food and drink' | 'From your logs' | 'Bingo';
export const GROUPS: Group[] = ['Quick', 'Bingo', 'Move', 'Mind', 'People', 'Create', 'Home', 'Food and drink', 'Screens', 'Money', 'From your logs'];
/** What one day must hold for a challenge that ticks itself. */
export type Counted = 'mood' | 'sleep' | 'water' | 'note' | 'habit2' | 'focus' | 'metrics3' | 'todo' | 'plan' | 'everyHabit';
export type Summed = 'focus' | 'todos' | 'habits' | 'metrics';
export interface ChallengeIdea {
  key: string; title: string; text: string; icon: string; group: Group;
  /** Days to do, or for `sum` the amount to reach. For bingo, left out. */
  goal: number;
  list?: string[]; count?: Counted; sum?: { of: Summed; within: number; unit: string }; cells?: string[];
}

const day = (key: string, title: string, text: string, icon: string, group: Group, goal: number, list?: string[]): ChallengeIdea => ({ key, title, text, icon, group, goal: list?.length ?? goal, list });
const auto = (key: string, title: string, text: string, icon: string, goal: number, count: Counted): ChallengeIdea => ({ key, title, text, icon, group: 'From your logs', goal, count });
const total = (key: string, title: string, text: string, icon: string, goal: number, of: Summed, within: number, unit: string): ChallengeIdea => ({ key, title, text, icon, group: 'From your logs', goal, sum: { of, within, unit } });
const bingo = (key: string, title: string, text: string, icon: string, cells: string[]): ChallengeIdea => ({ key, title, text, icon, group: 'Bingo', goal: 4, cells });
/** The same thing, a little more each day. */
const climb = (days: number, from: number, step: number, words: (n: number) => string) => Array.from({ length: days }, (_, i) => words(from + i * step));

export const CHALLENGES: ChallengeIdea[] = [
  /* Quick: three to five days */
  day('bed3', 'Made bed', 'Make the bed before you leave the room.', 'BedDouble', 'Quick', 3),
  day('sky3', 'Look up', 'Stop and look at the sky for one whole minute.', 'Sun', 'Quick', 3),
  day('song5', 'Song of the day', 'Play one song you have never heard, start to end.', 'Music', 'Quick', 5),
  day('joke5', 'Joke teller', 'Tell somebody a joke. Bad ones count double in spirit.', 'Laugh', 'Quick', 5),
  day('route4', 'Another way', 'Take a different route somewhere you go all the time.', 'MapPin', 'Quick', 4),
  day('hand4', 'Wrong hand', 'Brush your teeth with the other hand.', 'Hand', 'Quick', 4),
  day('dance5', 'One-song dance', 'Dance to one whole song. Nobody has to see.', 'Music', 'Quick', 5),
  day('early3', 'First light', 'See the sun come up, or the first light of the day.', 'Sunset', 'Quick', 3),

  /* Move */
  day('walk7', 'Ten-minute walks', 'Walk for ten minutes, anywhere.', 'Footprints', 'Move', 7),
  day('stretch7', 'Morning stretch', 'Stretch for five minutes before the day starts.', 'Sun', 'Move', 7),
  day('stairs7', 'Stairs only', 'Take the stairs whenever there are some.', 'Footprints', 'Move', 7),
  day('plank14', 'Plank climb', 'Hold a plank a little longer each time. Stop if it hurts.', 'Hourglass', 'Move', 14, climb(14, 20, 5, (n) => `Hold for ${n} seconds`)),
  day('pushup14', 'Push-up ladder', 'One more than last time. Knees or wall are fine.', 'Dumbbell', 'Move', 14, climb(14, 5, 1, (n) => `${n} push-ups`)),
  day('squat14', 'Squat staircase', 'Two more than last time, as deep as feels good.', 'Dumbbell', 'Move', 14, climb(14, 10, 2, (n) => `${n} squats`)),
  day('balance7', 'Flamingo', 'Stand on one leg while the kettle boils or you brush your teeth. Then swap.', 'Activity', 'Move', 7),
  day('sampler10', 'Movement sampler', 'Ten days, ten ways to move.', 'Bike', 'Move', 10, ['Walk somewhere you would normally ride to', 'Ten minutes of stretching', 'Dance to three songs', 'Up and down the stairs five times', 'Try a beginner yoga video', 'Walk while you are on a call', 'Skip, or pretend to, for two minutes', 'Ride, swim or roll somewhere', 'Play a game that makes you run', 'The longest walk of the ten days']),
  day('park10', 'Green time', 'Spend twenty minutes outside among trees, grass or water.', 'Leaf', 'Move', 10),
  day('walk30', 'Thirty walks', 'A walk a day, any length.', 'Footprints', 'Move', 30),

  /* Mind */
  day('good7', 'Three good things', 'Name three good things before you sleep.', 'Smile', 'Mind', 7),
  day('breathe7', 'Slow breaths', 'Ten slow breaths, in through the nose.', 'Leaf', 'Mind', 7),
  day('sit14', 'Sitting still', 'A little longer each time, with nothing to do.', 'Hourglass', 'Mind', 14, climb(14, 2, 1, (n) => `Sit still for ${n} minutes`)),
  day('read7', 'Ten pages', 'Read ten pages of a real book.', 'BookOpen', 'Mind', 7),
  day('read30', 'Book month', 'Read every day, even one page.', 'BookOpen', 'Mind', 30),
  day('word14', 'Word collector', 'Learn one new word and use it in a sentence.', 'Languages', 'Mind', 14),
  day('learn7', 'Rabbit holes', 'Spend fifteen minutes learning about something you know nothing about.', 'Lightbulb', 'Mind', 7, ['An animal that lives in the deep sea', 'How something in your kitchen is made', 'A country you could not point to', 'A musical instrument you never heard of', 'How your street or town got its name', 'A great mistake in history', 'Something a child asked you, or might']),
  day('puzzle10', 'Brain snack', 'One puzzle a day: crossword, sudoku, chess, anything.', 'Brain', 'Mind', 10),
  day('noworry7', 'Worry window', 'Write your worries down once, in ten minutes, then close the book.', 'NotebookPen', 'Mind', 7),
  day('mono7', 'One thing at a time', 'Do one task from start to end with nothing else open.', 'Focus', 'Mind', 7),

  /* People */
  day('kind7', 'Kindness week', 'One small kindness a day.', 'Heart', 'People', 7, ['Tell someone what you like about them', 'Hold a door, a place or a bag for a stranger', 'Write a kind review of a place you like', 'Thank somebody who is rarely thanked', 'Send an old photo to the person in it', 'Do a chore that is not yours', 'Do something kind for yourself']),
  day('call7', 'Seven hellos', 'Call or visit one person. Messages do not count.', 'Phone', 'People', 7),
  day('thanks5', 'Thank-you notes', 'Write five people a proper thank you, one a day.', 'PenLine', 'People', 5),
  day('compliment10', 'Ten compliments', 'Give one honest compliment a day.', 'Smile', 'People', 10),
  day('ask7', 'Better questions', 'Ask somebody this, and listen to the end.', 'MessagesSquare', 'People', 7, ['What was the best part of your week?', 'What did you love doing at ten years old?', 'What is a small thing that makes your day?', 'What are you looking forward to?', 'What is the best advice you were ever given?', 'What would you do with a free year?', 'What should I ask you about more often?']),
  day('table7', 'Phones off the table', 'Eat one meal with no phone in sight.', 'UtensilsCrossed', 'People', 7),
  day('reconnect4', 'Long time no see', 'Write to four people you have not spoken to in a year.', 'MessagesSquare', 'People', 4),

  /* Create */
  day('photo7', 'Photo hunt', 'One photo a day, with a theme.', 'Camera', 'Create', 7, ['Something red', 'A shadow', 'Something older than you', 'Your view right now', 'A pattern', 'Someone laughing', 'The best light of the day']),
  day('photo30', 'A photo a day', 'One picture that says what today was like.', 'Camera', 'Create', 30),
  day('draw10', 'Bad drawings', 'Five minutes each. They are supposed to be bad.', 'Palette', 'Create', 10, ['Your breakfast', 'Your hand', 'A chair', 'An animal from memory', 'Your street', 'A friend, unflattering', 'Something flying', 'Your shoes', 'The room you are in', 'Yourself as a superhero']),
  day('write14', 'Two hundred words', 'Write two hundred words about anything.', 'PenLine', 'Create', 14),
  day('story7', 'Six-word stories', 'Tell a whole story in six words.', 'NotebookPen', 'Create', 7, ['About this morning', 'About somebody you miss', 'A mystery', 'A love story', 'About your work', 'Set in the year 3000', 'About the rest of your life']),
  day('make7', 'Make something', 'Make one thing with your hands. Food counts.', 'Sparkles', 'Create', 7),
  day('instrument14', 'Ten minutes of music', 'Play, sing or hum for ten minutes.', 'Music', 'Create', 14),

  /* Home */
  day('declutter10', 'Declutter ten', 'One small place a day, ten minutes at most.', 'Home', 'Home', 10, ['One drawer', 'Your bag or pockets', 'The fridge', 'Five pieces of clothing to give away', 'Under the bed', 'The bathroom shelf', 'Old papers', 'The entrance', 'Cables and chargers', 'The place you have been avoiding']),
  day('count15', 'Out it goes', 'On day one let go of one thing, on day two of two, and so on.', 'ShoppingBag', 'Home', 15, climb(15, 1, 1, (n) => `Let go of ${n} ${n === 1 ? 'thing' : 'things'}`)),
  day('sink7', 'Shiny sink', 'Go to bed with an empty sink.', 'Droplets', 'Home', 7),
  day('reset7', 'Ten-minute reset', 'Set a timer and tidy until it rings. Then stop.', 'Timer', 'Home', 7),
  day('fix5', 'Little repairs', 'Fix, glue, sew, oil or return one thing a day.', 'ListChecks', 'Home', 5),
  day('plants7', 'Plant parent', 'Look after something green, or meet one outside.', 'Leaf', 'Home', 7),

  /* Food and drink */
  day('veg7', 'Extra green', 'Add one more vegetable to a meal.', 'Salad', 'Food and drink', 7),
  day('rainbow6', 'Eat the rainbow', 'Eat something of each colour.', 'Salad', 'Food and drink', 6, ['Red', 'Orange', 'Yellow', 'Green', 'Blue or purple', 'White or brown']),
  day('cook7', 'Home kitchen', 'Cook one meal at home.', 'UtensilsCrossed', 'Food and drink', 7),
  day('newdish4', 'Four new dishes', 'Cook four things you have never made.', 'Pizza', 'Food and drink', 4),
  day('slow7', 'Slow meal', 'Eat one meal sitting down, without a screen.', 'UtensilsCrossed', 'Food and drink', 7),
  day('firstwater7', 'Water first', 'Drink a glass of water before your coffee or tea.', 'Droplets', 'Food and drink', 7),

  /* Screens */
  day('bedroom7', 'Phone sleeps elsewhere', 'Charge it outside the bedroom tonight.', 'Smartphone', 'Screens', 7),
  day('firsthour7', 'Slow start', 'No phone for the first half hour of the day.', 'Smartphone', 'Screens', 7),
  day('nofeed7', 'Feed-free week', 'No endless feeds today. Messages are fine.', 'Smartphone', 'Screens', 7),
  day('tidyphone7', 'Phone spring clean', 'One small clean-up a day.', 'Smartphone', 'Screens', 7, ['Delete five apps you never open', 'Turn off ten kinds of notification', 'Clear your home screen', 'Delete a hundred photos', 'Leave three groups or lists', 'Unfollow ten accounts', 'Back up what matters']),
  day('boring5', 'Bored on purpose', 'Wait in a line or ride somewhere without your phone.', 'Hourglass', 'Screens', 5),

  /* Money */
  day('nospend5', 'No-spend days', 'Five days with nothing bought but what you need.', 'WalletCards', 'Money', 5),
  day('coins14', 'Coin climb', 'Put a little more aside each day, in any currency.', 'PiggyBank', 'Money', 14, climb(14, 1, 1, (n) => `Put ${n} aside`)),
  day('packed5', 'Packed lunch', 'Bring your own lunch or coffee.', 'Coffee', 'Money', 5),
  day('moneyfix5', 'Money clean-up', 'Five small jobs that pay you back.', 'WalletCards', 'Money', 5, ['List every subscription you pay for', 'Cancel one of them', 'Sell or return one thing', 'Compare the price of one bill', 'Set up one small automatic saving']),

  /* Ticked by the logs */
  auto('moods7', 'Mood week', 'Log your mood on seven days.', 'Smile', 7, 'mood'),
  auto('moods30', 'Mood month', 'Log your mood on thirty days.', 'Smile', 30, 'mood'),
  auto('sleep7', 'Seven good nights', 'Log seven hours of sleep or more on seven days.', 'Moon', 7, 'sleep'),
  auto('water7', 'Hydration week', 'Log six cups of water on seven days.', 'Droplets', 7, 'water'),
  auto('notes7', 'Dear diary', 'Write a line about your day on seven days.', 'NotebookPen', 7, 'note'),
  auto('notes30', 'Thirty pages', 'Write a line about your day on thirty days.', 'NotebookPen', 30, 'note'),
  auto('double7', 'Double up', 'Finish two habits a day on seven days.', 'Flame', 7, 'habit2'),
  auto('clean5', 'Clean sweep', 'Finish every habit that is due, on five days.', 'BadgeCheck', 5, 'everyHabit'),
  auto('focus5', 'Deep diver', 'Track twenty-five minutes on five days.', 'Brain', 5, 'focus'),
  auto('data7', 'Data detective', 'Log three things a day on seven days.', 'LineChart', 7, 'metrics3'),
  auto('todo7', 'One less thing', 'Finish a to-do on seven days.', 'ListChecks', 7, 'todo'),
  auto('plan5', 'Tomorrow, today', 'Plan the next day on five evenings.', 'CalendarCheck', 5, 'plan'),
  total('focus300', 'Five-hour week', 'Track five hours in seven days.', 'Hourglass', 300, 'focus', 7, 'minutes'),
  total('todos20', 'Twenty down', 'Finish twenty to-dos in fourteen days.', 'ListChecks', 20, 'todos', 14, 'to-dos'),
  total('habits25', 'Habit sprint', 'Finish twenty-five habits in seven days.', 'Flame', 25, 'habits', 7, 'habits'),
  total('logs100', 'Hundred dots', 'Log a hundred metrics in thirty days.', 'LineChart', 100, 'metrics', 30, 'logs'),

  /* Bingo */
  bingo('bingo-small', 'Tiny wins bingo', 'Sixteen little things. Four in a row wins.', 'Dices', ['Drank water first thing', 'Made the bed', 'Went outside', 'Said thank you', 'Stretched', 'Read a page', 'Called someone', 'Cleared a surface', 'Ate something green', 'Took the stairs', 'Put the phone away', 'Wrote something down', 'Laughed out loud', 'Listened to an album', 'Went to bed on time', 'Did it straight away']),
  bingo('bingo-out', 'Outside bingo', 'Go and find them. Four in a row wins.', 'Footprints', ['A dog with a job', 'A cloud like an animal', 'Someone singing', 'A very old tree', 'Something blue', 'A bridge', 'A bird you can name', 'A funny sign', 'A heart shape', 'Running water', 'A cat in a window', 'A red door', 'Something growing in a crack', 'A bench with a view', 'The moon', 'A new street']),
  bingo('bingo-people', 'People bingo', 'For a friendlier fortnight. Four in a row wins.', 'UsersRound', ['Learned a name', 'Made someone laugh', 'Asked for help', 'Gave a compli\u00adment', 'Cooked for someone', 'Wrote a real letter', 'Said sorry', 'Called a relative', 'Shared a song', 'Ate with someone', 'Helped a neighbour', 'Listened without advice', 'Met an old friend', 'Said no kindly', 'Hugged someone', 'Talked to a stranger']),
  bingo('bingo-home', 'Home bingo', 'The chores, but a game. Four in a row wins.', 'Home', ['Washed the sheets', 'Emptied one drawer', 'Cleaned a mirror', 'Fixed something', 'Did all the laundry', 'Wiped the switches', 'Watered a plant', 'Gave something away', 'Cleaned the fridge', 'Swept a corner', 'Changed a light bulb', 'Sorted the post', 'Took the bins out', 'Opened every window', 'Found a lost thing', 'Cleaned your phone']),
  bingo('bingo-lazy', 'Rest day bingo', 'Doing less, properly. Four in a row wins.', 'BedDouble', ['Had a nap', 'Stayed in pyjamas', 'Had a long bath or shower', 'Watched an old favourite', 'Did nothing for ten minutes', 'Had breakfast late', 'Ignored a chore', 'Read in bed', 'Sat in the sun', 'Made a good hot drink', 'Put the phone in a drawer', 'Listened to the rain', 'Wore the soft socks', 'Ordered in', 'Went to bed early', 'Said no to a plan']),
  bingo('bingo-brave', 'Brave bingo', 'Small courage only. Four in a row wins.', 'Zap', ['Spoke first', 'Tried a new food', 'Sent the message', 'Asked a question out loud', 'Went somewhere alone', 'Sang where others could hear', 'Said what I think', 'Tried and was bad at it', 'Asked for a discount', 'Wore the bold thing', 'Danced in public', 'Shared something I made', 'Booked the appoint\u00adment', 'Changed my mind', 'Took the photo', 'Signed up for something']),
];

/** One small dare a day. Free, safe, and done in minutes. */
export const DARES = [
  'Drink a glass of water in slow motion', 'Text someone a photo of your day', 'Stand on one leg for a minute', 'Write your name with the other hand', 'Learn to say hello in a new language', 'Put one thing back where it belongs', 'Name five things you can hear', 'Do ten star jumps', 'Give your plant, pet or kettle a compliment',
  'Eat something without looking at a screen', 'Walk backwards across a room', 'Listen to the song that was big when you were twelve', 'Draw a cat in ten seconds', 'Delete ten photos', 'Find something you lost', 'Smile at three people', 'Make up a handshake', 'Look up where your name comes from', 'Write down a dream, or invent one',
  'Sit in a different chair', 'Open a window and take ten breaths', 'Say thank you to somebody by name', 'Fold something beautifully', 'Hum a tune until someone guesses it', 'Write a haiku about lunch', 'Touch a tree', 'Find a word you have never used', 'Stretch as tall as you can for thirty seconds', 'Put on a hat',
  'Spend five minutes on the thing you are putting off', 'Ask someone for their best joke', 'Describe today in three words', 'Look at a map of somewhere far away', 'Tidy for the length of one song', 'Make a paper plane and fly it', 'Count the blue things in the room', 'Send a voice message instead of typing', 'Eat a fruit', 'Wash something that is never washed',
  'Balance a spoon on your nose', 'Read a poem out loud', 'Look at the sky for one minute', 'Write a note to yourself for next month', 'Learn one fact about an octopus', 'Do your best robot dance', 'Unsubscribe from one email', 'Go outside and come back with a story', 'Cook or order something you never have', 'Turn your phone off for thirty minutes',
  'Memorise a phone number', 'Guess the time, then check', 'Rename a boring to-do so it sounds heroic', 'Hide a kind note for someone to find', 'Build a tower out of what is near you', 'Close every tab you do not need', 'Whistle, or learn to', 'Write down something you are proud of', 'Wear two different socks', 'Look up an old friend',
  'Say good morning to yourself in the mirror', 'Invent a holiday for today', 'Tell someone why they matter to you', 'Walk for five minutes with no destination', 'Draw your day as a graph', 'Try a tongue twister three times', 'Drop something off to give away', 'Learn the name of a star', 'Take the prettiest photo you can of something ugly', 'Do nothing for two minutes',
  'Learn what the building next door used to be', 'Make your bed like a hotel', 'Smell five different things', 'Write a five-star review of your sofa', 'Ask a question you were shy to ask', 'Juggle two things, then three', 'Plan a perfect day off', 'Find your pulse and count it', 'Listen to a birdsong and name the bird', 'Make a drink look fancy',
  'Write a limerick about your week', 'Move one thing in your room', 'Call someone for no reason', 'Cross one tiny thing off your list', 'Spell your full name backwards', 'Do a wall sit for thirty seconds', 'Find the oldest thing you own', 'Notice three good things on your way', 'Learn a card trick, or start to', 'Pick a word for tomorrow',
  'Say yes to something small', 'Make a playlist of five songs', 'Watch something grow, boil or melt', 'Write down what you would tell your younger self', 'Wave at a train, bus or boat', 'Find a face in an object', 'Clean your glasses or your screen', 'Try to draw a perfect circle', 'Taste something with your eyes closed', 'Go to bed ten minutes early',
];
