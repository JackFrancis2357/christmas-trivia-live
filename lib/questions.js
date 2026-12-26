// Built-in Demo deck (showcasing all 6 question types + bots),
// Ready-to-play Party default deck, and editable Word/Text sample template.

export const DEMO_QUESTIONS = [
  {
    id: 'd1',
    type: 'mc',
    category: 'Holiday Movies',
    prompt: 'In "Elf", what are the four main food groups according to Buddy?',
    options: [
      'Candy, candy canes, candy corns, and syrup',
      'Cookies, cocoa, gingerbread, and eggnog',
      'Fudge, peppermint, marshmallows, and frosting',
      'Sugar plums, pie, fruitcake, and whipped cream',
    ],
    correct: [0],
    time: 20,
    double: false,
    note: 'Buddy puts maple syrup on spaghetti right after explaining the four food groups!',
  },
  {
    id: 'd2',
    type: 'tf',
    category: 'Traditions',
    prompt: '"Jingle Bells" was originally written for Thanksgiving, not Christmas.',
    options: ['True', 'False'],
    correct: [0],
    time: 15,
    double: false,
    note: 'James Lord Pierpont published "One Horse Open Sleigh" in 1857 — it never mentions Christmas!',
  },
  {
    id: 'd3',
    type: 'list',
    category: 'Santa’s Sleigh',
    prompt: 'Pick from the list: Which of Santa’s reindeer shares a name with another holiday mascot?',
    options: [
      'Dasher',
      'Dancer',
      'Prancer',
      'Vixen',
      'Comet',
      'Cupid',
      'Donner',
      'Blitzen',
    ],
    correct: [5],
    time: 22,
    double: false,
    note: 'Cupid works overtime on both Christmas Eve and Valentine’s Day!',
  },
  {
    id: 'd4',
    type: 'multi',
    category: 'Pick All That Apply',
    prompt: 'Which THREE gifts did the Wise Men bring in the Christmas story?',
    options: ['Gold', 'Silver', 'Frankincense', 'Cinnamon', 'Myrrh', 'Silk'],
    correct: [0, 2, 4],
    time: 25,
    double: false,
    note: 'Gold, frankincense, and myrrh — select all three for full points!',
  },
  {
    id: 'd5',
    type: 'number',
    category: 'Closest Number',
    prompt: 'In what year was the classic movie "Home Alone" released in theaters?',
    answer: 1990,
    tolerance: 8,
    unit: '',
    time: 20,
    double: false,
    note: 'Home Alone premiered in November 1990 and stayed #1 at the box office for 12 weeks!',
  },
  {
    id: 'd6',
    type: 'text',
    category: 'Double Points Finale',
    prompt: 'Type the name of the Grinch’s loyal dog in "How the Grinch Stole Christmas".',
    accepted: ['Max', 'Max the dog'],
    time: 22,
    double: true,
    note: 'Max wears a single antler tied to his head and pulls the entire sleigh!',
  },
];

export const DEFAULT_PARTY_QUESTIONS = [
  {
    id: 'p1',
    type: 'mc',
    category: 'Christmas Songs',
    prompt: 'In "The Twelve Days of Christmas", how many total gifts are given if you count every verse?',
    options: ['78', '144', '364', '365'],
    correct: [2],
    time: 20,
    double: false,
    note: '1 + 3 + 6 + 10 + … + 78 = 364 gifts — one for every day of the year except Christmas!',
  },
  {
    id: 'p2',
    type: 'tf',
    category: 'Holiday History',
    prompt: 'Rudolph the Red-Nosed Reindeer was created as a department store marketing campaign.',
    options: ['True', 'False'],
    correct: [0],
    time: 15,
    double: false,
    note: 'Montgomery Ward copywriter Robert L. May created Rudolph in 1939 as a giveaway coloring book.',
  },
  {
    id: 'p3',
    type: 'list',
    category: 'Around the World',
    prompt: 'Pick from the list: Which country started the tradition of putting up a Christmas tree?',
    options: [
      'England',
      'France',
      'Germany',
      'Italy',
      'Norway',
      'Poland',
      'Sweden',
      'United States',
    ],
    correct: [2],
    time: 22,
    double: false,
    note: '16th-century Germans brought decorated evergreen trees indoors for Christmas.',
  },
  {
    id: 'p4',
    type: 'multi',
    category: 'Holiday Movies',
    prompt: 'Select ALL that apply: Which of these movies feature Tom Hanks?',
    options: [
      'The Polar Express',
      'Elf',
      'Sleepless in Seattle',
      'The Santa Clause',
      'A Beautiful Day in the Neighborhood',
      'Jingle All the Way',
    ],
    correct: [0, 2, 4],
    time: 25,
    double: false,
    note: 'Tom Hanks actually played SIX different roles in The Polar Express!',
  },
  {
    id: 'p5',
    type: 'number',
    category: 'Closest Number',
    prompt: 'About how many twinkling lights are on the Rockefeller Center Christmas Tree?',
    answer: 50000,
    tolerance: 15000,
    unit: 'lights',
    time: 20,
    double: false,
    note: 'More than 50,000 multicolored LEDs on roughly 5 miles of wire!',
  },
  {
    id: 'p6',
    type: 'mc',
    category: 'Sweet Treats',
    prompt: 'What festive holiday drink is also known as "milk punch"?',
    options: ['Hot buttered rum', 'Eggnog', 'Wassail', 'Glühwein'],
    correct: [1],
    time: 20,
    double: false,
    note: 'Eggnog dates back to medieval Britain’s warm spiced milk punch called posset.',
  },
  {
    id: 'p7',
    type: 'tf',
    category: 'Winter Science',
    prompt: 'Every snowflake naturally forms with six sides (hexagonal symmetry).',
    options: ['True', 'False'],
    correct: [0],
    time: 15,
    double: false,
    note: 'Water molecules bond at angles that create a six-sided hexagonal crystal lattice.',
  },
  {
    id: 'p8',
    type: 'text',
    category: 'Double Points Finale',
    prompt: 'In "A Christmas Carol", what is the first name of Ebenezer Scrooge’s deceased business partner?',
    accepted: ['Jacob', 'Jacob Marley', 'Marley'],
    time: 25,
    double: true,
    note: 'Jacob Marley was dead, to begin with — and returns as the first ghost to warn Scrooge.',
  },
];

// Practice bots for /demo so one person can experience the full live lobby,
// ticking answers, Mentimeter distribution bars, and shifting leaderboard!
export const DEMO_BOTS = [
  { id: 'bot0', name: 'Mrs. Claus', skill: 0.85, minMs: 2600, maxMs: 7500 },
  { id: 'bot1', name: 'Buddy', skill: 0.65, minMs: 1800, maxMs: 6200 },
  { id: 'bot2', name: 'Dasher', skill: 0.72, minMs: 1400, maxMs: 5200 },
  { id: 'bot3', name: 'Grandma Elf', skill: 0.58, minMs: 3400, maxMs: 9500 },
];

export const SAMPLE_TEMPLATE_TEXT = `Christmas Trivia Live — Question Sheet Template
Edit this in Word (.docx) or any text editor, then upload or paste it in /host!

1. What is the highest-grossing Christmas movie of all time?
Type: Multiple Choice
Time: 20
A) Elf
B) Home Alone
*C) The Grinch (2018)
D) The Polar Express
Note: Illumination's animated Grinch earned over $526 million worldwide!

2. "Silent Night" was first performed on a guitar because the church organ was broken.
Type: True / False
Time: 15
Answer: True
Note: It debuted on Christmas Eve 1818 in Oberndorf, Austria.

3. Pick from the list: Which state grows the most Christmas trees in the U.S.?
Type: Pick From a List
Time: 25
- Michigan
- North Carolina
* Oregon
- Pennsylvania
- Washington
- Wisconsin
Note: Oregon harvests millions of Douglas and Noble firs every holiday season.

4. Which of these reindeer names start with the letter "D"?
Type: Select All That Apply
Time: 25
[x] Dasher
[x] Dancer
[ ] Prancer
[ ] Vixen
[x] Donner
[ ] Blitzen
Note: Dasher, Dancer, and Donner are the three "D" reindeer!

5. How many days are there from December 1st to Christmas Day (inclusive)?
Type: Closest Number
Time: 20
Answer: 25 +/- 3 days
Note: Just like an Advent calendar — 25 days!

6. What is the name of the snowman brought to life by a magic silk hat?
Type: Short Answer
Time: 25
Points: 2x
Answer: Frosty | Frosty the Snowman
Note: Double points finale!`;
