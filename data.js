// Content of the app: muscles, exercises, the 6-day plan, foods and meal plans.
// Nothing personal lives here: profile, logs and notes stay on the phone (or in the viewer's own database inside Claude).

// id: [name, weekly direct sets low, high]
const MUSCLES = {
  upperChest: ['Upper chest', 6, 12],
  chest: ['Middle + lower chest', 6, 12],
  frontDelt: ['Front delts', 4, 10],
  sideDelt: ['Side delts', 8, 14],
  rearDelt: ['Rear delts', 6, 12],
  lats: ['Lats', 8, 14],
  midBack: ['Mid back', 8, 14],
  biceps: ['Biceps', 6, 14],
  triceps: ['Triceps', 6, 12],
  quads: ['Quads', 8, 16],
  hams: ['Hamstrings', 6, 12],
  calves: ['Calves', 6, 14],
  abs: ['Core', 6, 12],
  glutes: ['Glutes', 0, 12],
  traps: ['Traps', 0, 10],
  forearms: ['Forearms', 0, 8],
  lowerBack: ['Lower back', 0, 8],
};

// How the weight is written down for each kind of equipment
const EQ = {
  bb: ['Barbell', 'kg, 20 kg bar ke saath'],
  ez: ['EZ bar', 'kg, bar ke saath'],
  sm: ['Smith machine', 'kg, sirf plates'],
  db: ['Dumbbell', 'kg, har haath'],
  cb: ['Cable', 'kg'],
  mc: ['Machine', 'kg'],
  bw: ['Bodyweight', 'kg extra (0 = bodyweight)'],
};

// id, name, main muscle, helper muscles, equipment, weight jump, rest seconds, first guess, form cue
const LIB = [
  ['latpull', 'Lat pulldown', 'lats', 'midBack biceps', 'cb', 5, 120, 35, 'Chest upar, kohniyon ko jeb ki taraf neeche kheencho. Bar collarbone tak lao, upar poora stretch lo.'],
  ['pullup', 'Pull-up', 'lats', 'midBack biceps', 'bw', 2.5, 150, 0, 'Poora latak kar shuru karo, chest ko bar ki taraf le jao. Reps kam aayein to band ya assisted machine lo.'],
  ['onepull', 'Single-arm pulldown', 'lats', 'biceps', 'cb', 2.5, 75, 15, 'Ek haath se, kohni ko kamar ki taraf kheencho. Neeche 1 second roko.'],
  ['closepull', 'Close-grip pulldown', 'lats', 'midBack biceps', 'cb', 5, 120, 35, 'Handle ko upper chest tak lao, kohniyan body ke paas. Peeche jhoolna nahi hai.'],
  ['sapull', 'Straight-arm pulldown', 'lats', '', 'cb', 2.5, 75, 15, 'Haath lagbhag seedhe rakho, bar ko jaangh tak lao. Kheench sirf lats se aaye.'],
  ['dbrow', 'One-arm dumbbell row', 'midBack', 'lats biceps', 'db', 2.5, 90, 15, 'Kohni ko hip ki taraf kheencho, kandhe ki taraf nahi. Body ghumao mat.'],
  ['cablerow', 'Seated cable row', 'midBack', 'lats biceps', 'cb', 5, 90, 35, 'Chest bahar, handle pet tak, end mein shoulder blades jodo. Kamar se jhatka mat do.'],
  ['bbrow', 'Barbell row', 'midBack', 'lats lowerBack biceps', 'bb', 2.5, 120, 40, 'Kamar seedhi, lagbhag 45 degree jhuko, bar ko naabhi tak kheencho.'],
  ['tbar', 'T-bar row', 'midBack', 'lats biceps', 'mc', 5, 120, 25, 'Chest upar, kohniyan peeche. Upar 1 second roko, dheere neeche.'],
  ['csrow', 'Chest-supported row', 'midBack', 'lats rearDelt biceps', 'db', 2.5, 90, 15, 'Chest bench par tikao taaki kamar ka zor na lage. Kohniyan peeche kheencho.'],
  ['facepull', 'Face pull', 'rearDelt', 'midBack traps', 'cb', 2.5, 60, 12.5, 'Rope ko aankhon ki line tak kheencho, haath kaanon ke bagal mein khulein. Halka weight, poora control.'],
  ['revpec', 'Reverse pec deck', 'rearDelt', 'midBack', 'mc', 5, 60, 20, 'Haath halke mude, bahar ki taraf kholo. Kaam rear delt kare, shoulder blades ko zyada mat jodo.'],
  ['rearfly', 'Dumbbell rear delt fly', 'rearDelt', 'midBack', 'db', 2.5, 60, 5, 'Aage jhuko, kohniyan halki mudi, dumbbell ko bahar ki taraf kholo, upar nahi.'],
  ['shrug', 'Dumbbell shrug', 'traps', 'forearms', 'db', 2.5, 75, 20, 'Kandhe seedhe kaanon ki taraf, ghumana nahi hai. Upar 1 second roko.'],
  ['backext', 'Back extension', 'lowerBack', 'hams glutes', 'bw', 2.5, 75, 0, 'Kamar seedhi, hips se muddo. Upar zyada peeche mat jhuko.'],
  ['inccurl', 'Incline dumbbell curl', 'biceps', 'forearms', 'db', 2.5, 75, 7.5, 'Bench 45-60 degree, haath peeche latakne do. Kohniyan hilni nahi chahiye.'],
  ['ezcurl', 'EZ bar curl', 'biceps', 'forearms', 'ez', 2.5, 75, 20, 'Kohniyan body ke paas, 2-3 second mein neeche lao. Kamar se jhoolo mat.'],
  ['hammer', 'Hammer curl', 'biceps', 'forearms', 'db', 2.5, 75, 10, 'Hatheliyan andar ki taraf. Forearm aur biceps dono ki thickness ke liye.'],
  ['preacher', 'Preacher curl', 'biceps', 'forearms', 'mc', 2.5, 75, 15, 'Neeche poora kholo par jhatka nahi. Upar poora squeeze.'],
  ['cablecurl', 'Cable curl', 'biceps', 'forearms', 'cb', 2.5, 75, 15, 'Poore rep mein tension rakho, kohniyan apni jagah par.'],
  ['incdb', 'Incline dumbbell press', 'upperChest', 'frontDelt triceps', 'db', 2.5, 120, 15, 'Bench 30 degree, isse zyada nahi. Dumbbell ko upper chest ki line mein neeche lao.'],
  ['incsmith', 'Incline Smith press', 'upperChest', 'frontDelt triceps', 'sm', 5, 120, 30, 'Bench 30 degree, bar collarbone se thoda neeche chhue. Shoulder blades peeche dabe rahein.'],
  ['incbb', 'Incline barbell press', 'upperChest', 'frontDelt triceps', 'bb', 2.5, 150, 40, 'Bar upper chest par lao, kohniyan 45-60 degree. Spotter ya safety pins rakho.'],
  ['lowhigh', 'Low-to-high cable fly', 'upperChest', 'frontDelt', 'cb', 2.5, 75, 7.5, 'Pulley neeche, haathon ko chin ki height par jodo. Upar 1 second squeeze.'],
  ['incfly', 'Incline dumbbell fly', 'upperChest', 'chest', 'db', 2.5, 75, 7.5, 'Kohniyan halki mudi, chest mein stretch aane tak neeche. Weight halka rakho.'],
  ['bench', 'Barbell bench press', 'chest', 'upperChest frontDelt triceps', 'bb', 2.5, 150, 40, 'Shoulder blades peeche, pair zameen par, bar chest ke beech tak. Safety pins ya spotter ke saath.'],
  ['dbbench', 'Flat dumbbell press', 'chest', 'frontDelt triceps', 'db', 2.5, 120, 17.5, 'Neeche poora stretch, upar dumbbell paas lao par takrao mat.'],
  ['machpress', 'Machine chest press', 'chest', 'frontDelt triceps', 'mc', 5, 90, 30, 'Handle chest ke beech ki line mein. Wapas aate waqt 2-3 second lo.'],
  ['dips', 'Chest dips', 'chest', 'triceps frontDelt', 'bw', 2.5, 120, 0, 'Thoda aage jhuko, shoulder mein khichav aate hi ruko.'],
  ['pecdeck', 'Pec deck fly', 'chest', 'upperChest', 'mc', 5, 75, 30, 'Kohniyan shoulder se thodi neeche, beech mein 1 second squeeze.'],
  ['pushup', 'Push-up', 'chest', 'triceps frontDelt', 'bw', 2.5, 75, 0, 'Body ek line mein, chest zameen ke paas tak. Aasaan lage to pair upar rakho.'],
  ['dbohp', 'Dumbbell shoulder press', 'frontDelt', 'sideDelt triceps', 'db', 2.5, 120, 12.5, 'Bench 75-80 degree, dumbbell kaan ki line tak neeche. Kamar arch mat karo.'],
  ['bbohp', 'Barbell overhead press', 'frontDelt', 'sideDelt triceps', 'bb', 2.5, 150, 30, 'Glutes tight, bar chehre ke paas se seedha upar.'],
  ['machohp', 'Machine shoulder press', 'frontDelt', 'sideDelt triceps', 'mc', 5, 90, 20, 'Handle kaan ki height se shuru. Upar kohni lock mat karo.'],
  ['latraise', 'Dumbbell lateral raise', 'sideDelt', '', 'db', 2.5, 60, 5, 'Kohni se uthao, haath se nahi. Shoulder height tak, phir 2-3 second mein neeche.'],
  ['cablelat', 'Cable lateral raise', 'sideDelt', '', 'cb', 2.5, 60, 5, 'Pulley neeche, ek haath ek baar. Neeche bhi tension rehni chahiye.'],
  ['machlat', 'Machine lateral raise', 'sideDelt', '', 'mc', 2.5, 60, 15, 'Pad kohni par, shoulder height tak uthao aur roko.'],
  ['upright', 'Cable upright row', 'sideDelt', 'traps', 'cb', 2.5, 75, 15, 'Chaudi grip, kohniyan shoulder height tak hi. Shoulder mein chubhan ho to chhod do.'],
  ['pushdown', 'Rope pushdown', 'triceps', '', 'cb', 2.5, 60, 15, 'Kohniyan body se chipki, neeche rope ko kholo.'],
  ['ohext', 'Overhead cable extension', 'triceps', '', 'cb', 2.5, 75, 12.5, 'Kohniyan aage ki taraf, peeche poora stretch lo.'],
  ['skull', 'Skull crusher', 'triceps', '', 'ez', 2.5, 75, 17.5, 'Bar ko maathe ke thoda peeche lao, kohniyan bahar mat kholo.'],
  ['cgbench', 'Close-grip bench press', 'triceps', 'chest', 'bb', 2.5, 120, 40, 'Grip shoulder jitni chaudi, kohniyan body ke paas.'],
  ['squat', 'Barbell squat', 'quads', 'glutes lowerBack', 'bb', 2.5, 180, 40, 'Pet tight, ghutne panjon ki direction mein, jaangh parallel tak. Safety pins set karo.'],
  ['hack', 'Hack squat', 'quads', 'glutes', 'mc', 5, 150, 40, 'Pair platform par thode neeche, ghutne poore mudein. Neeche 1 second roko.'],
  ['legpress', 'Leg press', 'quads', 'glutes', 'mc', 10, 150, 80, 'Pair shoulder width par, kamar pad se uthni nahi chahiye. Upar ghutne lock mat karo.'],
  ['legext', 'Leg extension', 'quads', '', 'mc', 5, 75, 30, 'Upar 1 second squeeze, 2-3 second mein neeche.'],
  ['split', 'Bulgarian split squat', 'quads', 'glutes', 'db', 2.5, 90, 7.5, 'Pichhla pair bench par, body halki aage, seedha neeche jao. Reps har pair ke hain.'],
  ['lunge', 'Walking lunge', 'quads', 'glutes hams', 'db', 2.5, 90, 7.5, 'Lamba step, pichhla ghutna zameen ke paas. Reps har pair ke hain.'],
  ['goblet', 'Goblet squat', 'quads', 'glutes', 'db', 2.5, 90, 15, 'Dumbbell chest par, kohniyan ghutnon ke andar tak neeche.'],
  ['rdl', 'Romanian deadlift', 'hams', 'glutes lowerBack', 'bb', 5, 120, 40, 'Ghutne halke mude, hips peeche dhakelo, bar pairon se satakar. Kamar gol hone se pehle ruko.'],
  ['legcurl', 'Lying leg curl', 'hams', '', 'mc', 5, 75, 20, 'Hips pad par dabe rahein, upar 1 second squeeze.'],
  ['seatcurl', 'Seated leg curl', 'hams', '', 'mc', 5, 75, 25, 'Aage halka jhuko, poora stretch aur poora squeeze.'],
  ['hipthrust', 'Hip thrust', 'glutes', 'hams', 'bb', 5, 120, 40, 'Upper back bench par, chin neeche, upar glutes poore squeeze.'],
  ['calfstand', 'Standing calf raise', 'calves', '', 'mc', 5, 60, 30, 'Neeche poora stretch 2 second, upar 1 second roko. Uchhalna nahi.'],
  ['calfseat', 'Seated calf raise', 'calves', '', 'mc', 5, 60, 20, 'Ghutne 90 degree, neeche poora stretch lo.'],
  ['calfpress', 'Leg press calf raise', 'calves', '', 'mc', 10, 60, 60, 'Sirf panjon se dhakelo, ghutne halke mude rahein.'],
  ['hangleg', 'Hanging leg raise', 'abs', '', 'bw', 2.5, 60, 0, 'Jhoolo mat, pelvis ko upar mod kar uthao. Mushkil lage to ghutne mod kar karo.'],
  ['crunch', 'Cable crunch', 'abs', '', 'cb', 5, 60, 20, 'Kamar gol karte hue neeche jao, hips apni jagah par.'],
  ['plank', 'Plank', 'abs', '', 'bw', 2.5, 60, 0, 'Kohni se heel tak ek line, pet aur glutes tight. Reps ki jagah second gino.'],
  ['abwheel', 'Ab wheel rollout', 'abs', '', 'bw', 2.5, 75, 0, 'Pet tight, utna hi aage jao jitna kamar seedhi rahe.'],
  ['wristcurl', 'Wrist curl', 'forearms', '', 'db', 2.5, 60, 7.5, 'Forearm bench par, sirf kalai hilao.'],
].map(([id, n, m, s, eq, inc, rest, st, cue]) => ({ id, n, m, s: s ? s.split(' ') : [], eq, inc, rest, st, cue, sec: id === 'plank' }));

// c: plate colour. Three workouts, each done twice a week. ex: [exercise, sets, reps low, reps high]
const PLAN = {
  mon: {
    c: 'b', a: 'Back', b: 'Biceps',
    warm: '5 min cardio, band pull-apart 15 reps, phir lat pulldown ke 2 halke sets.',
    end: '15 min incline walk.',
    ex: [['latpull', 4, 8, 12], ['dbrow', 3, 8, 12], ['cablerow', 3, 10, 12], ['sapull', 3, 12, 15], ['facepull', 3, 15, 20], ['inccurl', 3, 8, 12], ['hammer', 2, 10, 12]],
  },
  tue: {
    c: 'r', a: 'Chest', b: 'Triceps',
    warm: '5 min cardio, shoulder rotations 15 reps, phir incline press ke 2-3 halke sets.',
    end: '15 min incline walk.',
    ex: [['incdb', 4, 6, 10], ['bench', 3, 6, 10], ['lowhigh', 3, 12, 15], ['latraise', 3, 12, 20], ['ohext', 2, 10, 15], ['pushdown', 2, 10, 15], ['hangleg', 3, 8, 15]],
  },
  wed: {
    c: 'y', a: 'Shoulders', b: 'Quads',
    warm: '5 min cycle, shoulder rotations, aur squat se pehle khaali bar ke 2 sets.',
    end: 'Leg day hai: alag cardio nahi, bas din ke steps poore karo.',
    ex: [['dbohp', 3, 8, 10], ['cablelat', 4, 12, 15], ['revpec', 3, 12, 15], ['squat', 4, 6, 10], ['legext', 3, 12, 15], ['calfstand', 4, 10, 15]],
  },
  thu: {
    c: 'b', a: 'Back', b: 'Biceps',
    warm: '5 min cardio, bar par 20 second latko (2 baar), phir row ke 2 halke sets.',
    end: '15 min incline walk.',
    ex: [['pullup', 3, 6, 10], ['bbrow', 4, 8, 10], ['onepull', 3, 10, 12], ['rdl', 3, 8, 10], ['rearfly', 2, 15, 20], ['ezcurl', 3, 8, 12], ['plank', 3, 30, 60]],
  },
  fri: {
    c: 'r', a: 'Chest', b: 'Triceps',
    warm: '5 min cardio, shoulder rotations 15 reps, phir incline press ke 2-3 halke sets.',
    end: '15 min incline walk.',
    ex: [['incsmith', 3, 8, 10], ['machpress', 3, 8, 12], ['incfly', 3, 12, 15], ['cablelat', 3, 15, 20], ['skull', 2, 10, 12], ['pushdown', 2, 12, 15], ['crunch', 3, 12, 15]],
  },
  sat: {
    c: 'y', a: 'Shoulders', b: 'Quads',
    warm: '5 min cycle, hip aur ankle mobility, phir leg press ke 2-3 halke sets.',
    end: 'Leg day hai: alag cardio nahi, bas din ke steps poore karo.',
    ex: [['legpress', 4, 10, 12], ['split', 3, 10, 12], ['legcurl', 3, 10, 15], ['machohp', 2, 8, 12], ['latraise', 4, 12, 20], ['facepull', 3, 15, 20], ['calfseat', 4, 12, 20]],
  },
};
for (const d of Object.values(PLAN)) d.ex = d.ex.map(([x, sets, lo, hi]) => ({ x, sets, lo, hi }));

// What this plan gives extra sets to and what it only maintains. A new phone starts with these marks; the Body tab changes them.
const FOCUS = {
  weak: {
    upperChest: 'Tue aur Fri dono din incline press sabse pehle, saath mein upper chest ki fly.',
    sideDelt: 'Lateral raise hafte mein 4 din: Tue, Wed, Fri, Sat.',
    rearDelt: 'Face pull ya reverse fly 4 din: Mon, Wed, Thu, Sat.',
    lats: 'Mon ko pulldown aur Thu ko pull-up sabse pehle, jab dum poora ho.',
    abs: 'Core ke sets Tue, Thu, Fri, aur roz 8,000 steps.',
  },
  strong: {
    triceps: 'Sirf 8 sets, itna maintain karne ke liye kaafi hai.',
    chest: 'Flat press rakha hai, par incline ke baad.',
    frontDelt: 'Har press mein kaam karta hai, isliye alag se sirf 5 sets.',
  },
};

// 8-week block: how many reps to leave in the tank
const BLOCK = [
  null,
  [3, 'Har set mein 3 reps bachakar ruko: form aur sahi weight dhoondne ka hafta.'],
  [3, 'Har set mein 3 reps bachakar ruko: form aur sahi weight dhoondne ka hafta.'],
  [2, 'Har set mein 2 reps bachakar ruko, aur weight ya rep badhao.'],
  [2, 'Har set mein 2 reps bachakar ruko, aur weight ya rep badhao.'],
  [2, 'Har set mein 2 reps bachakar ruko, aur weight ya rep badhao.'],
  [1, 'Har set mein sirf 1 rep bachakar ruko: sabse mehnat wale hafte.'],
  [1, 'Har set mein sirf 1 rep bachakar ruko: sabse mehnat wale hafte.'],
  [4, 'Deload: sets aadhe aur weight 10% kam, taaki body recover kare.'],
];

// id, name, amount of one unit, unit, stepper, kcal, protein, carbs, fat,
// tag (g plant, v dairy, e egg, n meat), shopping name, amount, unit
const FOODS = Object.fromEntries([
  ['roti', 'Roti', 1, '', 1, 100, 3.5, 20, 0.6, 'g', 'Atta', 30, 'g'],
  ['rice', 'Chawal', 1, 'katori', .5, 190, 4, 42, 0.4, 'g', 'Chawal (kachcha)', 50, 'g'],
  ['dal', 'Dal', 1, 'katori', .5, 180, 9, 24, 5, 'g', 'Dal (sookhi)', 40, 'g'],
  ['rajma', 'Rajma', 1, 'katori', .5, 215, 11, 31, 5.5, 'g', 'Rajma', 50, 'g'],
  ['chole', 'Chole', 1, 'katori', .5, 230, 10, 30, 8, 'g', 'Kabuli chana', 50, 'g'],
  ['sabzi', 'Mix sabzi', 1, 'katori', .5, 110, 3, 11, 6, 'g', 'Hari sabzi', 150, 'g'],
  ['salad', 'Salad', 1, 'bowl', .5, 35, 1.5, 7, 0.2, 'g', 'Kheera, tamatar, gajar', 120, 'g'],
  ['chicken', 'Chicken breast (kachcha)', 100, 'g', .5, 150, 22.5, 0.5, 6, 'n', 'Chicken breast', 100, 'g'],
  ['fish', 'Fish (kachchi)', 100, 'g', .5, 135, 18, 0.5, 6.5, 'n', 'Fish', 100, 'g'],
  ['mutton', 'Mutton curry', 1, 'katori', .5, 260, 22, 4, 17, 'n'],
  ['egg', 'Ande (poore)', 1, '', 1, 70, 6, 0.4, 4.8, 'e', 'Ande', 1, 'pc'],
  ['white', 'Egg white', 1, '', 1, 17, 3.6, 0.2, 0.1, 'e', 'Ande', 1, 'pc'],
  ['paneer', 'Paneer', 50, 'g', .5, 145, 9.5, 2, 11, 'v', 'Paneer', 50, 'g'],
  ['soya', 'Soya chunks (sookhe)', 50, 'g', .5, 215, 26, 16.5, 5.3, 'g', 'Soya chunks', 50, 'g'],
  ['tofu', 'Tofu', 100, 'g', .5, 125, 13, 3, 7, 'g', 'Tofu', 100, 'g'],
  ['milk', 'Toned doodh', 250, 'ml', .5, 150, 8, 12, 7.5, 'v', 'Toned doodh', 250, 'ml'],
  ['dahi', 'Dahi', 1, 'katori', .5, 120, 7, 9.5, 6, 'v', 'Dahi', 200, 'g'],
  ['greek', 'Hung curd / Greek yogurt', 150, 'g', .5, 110, 14, 7, 3, 'v', 'Hung curd / Greek yogurt', 150, 'g'],
  ['chaas', 'Chaas', 1, 'glass', 1, 45, 2.5, 4, 2, 'v'],
  ['whey', 'Whey protein', 1, 'scoop', 1, 120, 24, 3, 1.5, 'v', 'Whey protein', 1, 'scoop'],
  ['plantp', 'Plant protein', 1, 'scoop', 1, 120, 23, 3, 2, 'g', 'Plant protein', 1, 'scoop'],
  ['soymilk', 'Soya milk (bina cheeni)', 250, 'ml', .5, 100, 8.5, 5, 4.5, 'g', 'Soya milk', 250, 'ml'],
  ['oats', 'Oats', 50, 'g', .5, 190, 6.5, 33, 3.5, 'g', 'Oats', 50, 'g'],
  ['poha', 'Poha', 1, 'plate', .5, 280, 5, 48, 7.5, 'g'],
  ['besan', 'Besan chilla', 2, '', .5, 275, 13.5, 35, 9, 'g', 'Besan', 60, 'g'],
  ['moong', 'Moong dal chilla', 2, '', .5, 255, 14.5, 37, 5.7, 'g', 'Moong dal', 60, 'g'],
  ['bread', 'Brown bread', 2, 'slice', .5, 135, 5, 25, 1.7, 'g', 'Brown bread', 2, 'slice'],
  ['pb', 'Peanut butter', 1, 'tbsp', 1, 95, 4, 3.5, 8, 'g', 'Peanut butter', 16, 'g'],
  ['peanut', 'Mungfali', 30, 'g', .5, 175, 7.5, 5, 14, 'g'],
  ['almond', 'Badam', 10, 'pc', .5, 72, 2.5, 2.5, 6, 'g'],
  ['chana', 'Bhuna chana', 40, 'g', .5, 150, 8, 23, 2.5, 'g', 'Bhuna chana', 40, 'g'],
  ['banana', 'Kela', 1, '', 1, 105, 1.3, 27, 0.4, 'g', 'Kela', 1, 'pc'],
  ['apple', 'Seb', 1, '', 1, 90, 0.4, 24, 0.3, 'g'],
  ['fruit', 'Koi bhi fruit', 1, '', 1, 80, 1, 20, 0.3, 'g', 'Fruit', 1, 'pc'],
  ['dates', 'Khajoor', 3, '', 1, 66, 0.6, 18, 0.1, 'g', 'Khajoor', 24, 'g'],
  ['sweetp', 'Shakarkandi (ubli)', 150, 'g', .5, 115, 2, 27, 0.2, 'g'],
  ['potato', 'Aloo (ubla)', 150, 'g', .5, 130, 3, 30, 0.2, 'g'],
  ['ghee', 'Ghee', 1, 'tsp', 1, 45, 0, 0, 5, 'v'],
  ['makhana', 'Makhana', 30, 'g', .5, 105, 3, 23, 0.2, 'g'],
  ['idli', 'Idli', 2, '', .5, 130, 4, 26, 0.6, 'g'],
  ['dosa', 'Sada dosa', 1, '', 1, 165, 4, 29, 3.7, 'g'],
  ['sambar', 'Sambar', 1, 'katori', .5, 110, 5, 16, 3, 'g'],
  ['upma', 'Upma', 1, 'plate', .5, 250, 6, 38, 8, 'g'],
  ['paratha', 'Aloo paratha', 1, '', 1, 280, 6, 42, 10, 'g'],
  ['khichdi', 'Khichdi', 1, 'bowl', .5, 300, 10, 48, 7, 'g'],
  ['biryani', 'Chicken biryani', 1, 'plate', .5, 550, 28, 65, 20, 'n'],
  ['butterc', 'Butter chicken', 1, 'katori', .5, 320, 22, 8, 22, 'n'],
  ['momos', 'Chicken momos (steam)', 6, '', .5, 270, 14, 33, 9, 'n'],
  ['samosa', 'Samosa', 1, '', 1, 260, 4.5, 30, 14, 'g'],
  ['vburger', 'Veg burger', 1, '', 1, 350, 9, 45, 15, 'v'],
  ['pizza', 'Pizza slice', 1, '', 1, 235, 10, 27, 9.5, 'v'],
  ['maggi', 'Maggi', 1, 'pack', .5, 310, 6, 44, 12, 'g'],
  ['namkeen', 'Namkeen', 30, 'g', .5, 160, 4, 14, 10, 'g'],
  ['biscuit', 'Biscuit', 4, 'pc', .5, 110, 1.5, 18, 3.5, 'v'],
  ['chai', 'Chai (cheeni wali)', 1, 'cup', 1, 80, 2, 12, 2.5, 'v'],
  ['coffee', 'Doodh wali coffee', 1, 'cup', 1, 90, 3, 12, 3, 'v'],
  ['lassi', 'Meethi lassi', 1, 'glass', 1, 220, 7, 34, 6, 'v'],
  ['gulab', 'Gulab jamun', 1, '', 1, 150, 2, 25, 5, 'v'],
  ['cola', 'Cold drink', 300, 'ml', .5, 130, 0, 33, 0, 'g'],
].map(([id, n, amt, unit, step, k, p, c, f, tag, bn, ba, bu]) => [id, { id, n, amt, unit, step, k, p, c, f, tag, buy: bn && [bn, ba, bu] }]));

const TYPES = {
  nonveg: ['Non-veg', 'gven', 'Chicken, fish, ande, dairy, dal'],
  egg: ['Veg + ande', 'gve', 'Ande, paneer, dahi, dal, soya'],
  veg: ['Pure veg', 'gv', 'Paneer, dahi, dal, soya, whey'],
  vegan: ['Vegan', 'g', 'Tofu, soya, dal, plant protein'],
};

const MEALS = {
  m1: ['Nashta', 'Subah'],
  m2: ['Lunch', 'Dopahar'],
  m3: ['Pre-workout', 'Workout se 60-90 min pehle'],
  m4: ['Post-workout', 'Workout ke 1 ghante ke andar'],
  m5: ['Dinner', 'Raat'],
};

// Amount per goal: one number for all, or [cut, recomp, bulk]. Written for a 2,100 / 2,500 / 2,750 kcal day.
const DIET = {
  nonveg: {
    m1: { egg: 3, white: 2, bread: 1, banana: [0, 1, 1] },
    m2: { chicken: 1.5, rice: [.5, 1, 1], roti: [1, 2, 2], dahi: 1, salad: 1 },
    m3: { oats: 1, milk: 1, pb: [0, 0, 1] },
    m4: { whey: 1, banana: 1, dates: [0, 0, 1] },
    m5: { chicken: [1.5, 1, 1], dal: [0, 1, 1], roti: [2, 2, 3], sabzi: 1, salad: 1 },
  },
  egg: {
    m1: { egg: [3, 4, 4], white: [4, 0, 0], bread: 1, milk: [0, 1, 1] },
    m2: { soya: 1, roti: [2, 3, 4], dahi: 1, salad: 1 },
    m3: { oats: 1, banana: [0, 1, 1], pb: [0, 0, 1] },
    m4: { whey: 1, banana: 1 },
    m5: { paneer: 2, dal: 1, rice: [.5, 1, 1], sabzi: 1, salad: 1 },
  },
  veg: {
    m1: { moong: 1, greek: [1.5, 1, 1] },
    m2: { soya: 1, roti: [2, 3, 4], dahi: 1, salad: 1 },
    m3: { bread: 1, pb: [0, 1, 1], banana: 1, chana: [0, 0, 1] },
    m4: { whey: 1, milk: 1, dates: [0, 0, 1] },
    m5: { paneer: 2, dal: 1, rice: [.5, 1, 1], sabzi: 1, salad: 1 },
  },
  vegan: {
    m1: { moong: 1, soymilk: 1, fruit: [0, 1, 1] },
    m2: { soya: 1, roti: [2, 3, 4], sabzi: 1, salad: 1 },
    m3: { bread: 1, pb: [0, 1, 2], banana: 1, chana: 1 },
    m4: { plantp: 1, soymilk: 1, dates: [0, 0, 1] },
    m5: { tofu: 1.5, dal: 1, rice: [.5, 1, 1], sabzi: 1, salad: 1 },
  },
};

// Goal: name, kcal change from maintenance, fat g per kg, healthy weight change kg per week, note
const GOALS = {
  cut: ['Fat loss', -400, .8, [-.8, -.3], 'Maintenance se 400 kcal kam, protein high taaki muscle bachi rahe.'],
  recomp: ['Recomp', 0, .9, [-.3, .1], 'Maintenance calories aur high protein: fat dheere kam, muscle dheere zyada.'],
  bulk: ['Lean bulk', 250, .95, [.1, .4], 'Maintenance se 250 kcal zyada, taaki muscle badhe aur fat kam chadhe.'],
};

const HABITS = [
  ['creatine', 'Creatine 5 g', 'Roz, kisi bhi time'],
  ['steps', '8,000+ steps', 'Fat loss ka sabse aasaan tareeka'],
  ['sleep', '7+ ghante neend', 'Muscle yahin banti hai'],
];

// About 25 g protein each
const SWAP25 = [
  ['Chicken breast (kachcha)', '110 g', 'n'], ['Fish (kachchi)', '140 g', 'n'], ['Ande (poore)', '4', 'e'], ['Egg whites', '7', 'e'],
  ['Whey protein', '1 scoop', 'v'], ['Paneer', '130 g', 'v'], ['Hung curd / Greek yogurt', '270 g', 'v'],
  ['Soya chunks (sookhe)', '50 g', 'g'], ['Tofu', '190 g', 'g'], ['Plant protein', '1 scoop', 'g'],
];

// Half figures (viewer's right side); the app mirrors them. 200 x 420 each.
const BASE = 'M100 46 L108 46 C108 56 110 62 118 66 C130 71 144 71 151 79 C160 89 162 104 162 118 C164 134 166 148 168 160 C174 176 176 196 176 214 L177 226 C181 236 180 248 175 254 C170 258 166 254 165 246 L165 226 C160 204 154 186 151 168 C147 156 144 140 141 124 C140 140 137 156 134 172 C133 184 135 196 139 208 C147 232 149 262 144 292 C141 306 140 314 142 326 C146 344 143 366 136 388 L135 400 C140 405 146 409 146 414 L121 414 C121 406 122 400 123 390 C119 370 114 346 117 326 C116 312 113 304 111 292 C106 268 103 248 101 232 L100 230 Z';
const ARM = 'M152 163 C157 167 163 165 167 162 C173 178 174 198 174 214 L166 222 C162 204 155 184 152 163 Z';
const FRONT = {
  traps: 'M109 57 C112 64 120 68 131 71 C122 76 112 78 104 77 C107 70 108 64 109 57 Z',
  upperChest: 'M102 82 C112 78 125 77 137 81 C136 89 132 95 126 98 C118 96 109 97 102 99 Z',
  chest: 'M102 102 C110 99 119 99 127 101 C133 98 137 93 139 87 C143 97 143 110 136 119 C128 128 112 129 102 122 Z',
  frontDelt: 'M140 80 C147 82 150 89 150 98 C150 105 148 110 145 113 C143 104 142 92 140 80 Z',
  sideDelt: 'M145 77 C155 80 161 92 160 109 C159 114 157 117 154 118 C154 108 153 98 151 89 C150 84 148 80 145 77 Z',
  biceps: 'M145 118 C150 114 155 118 158 121 C161 134 163 146 163 156 C158 161 152 160 150 156 C147 144 145 130 145 118 Z',
  forearms: ARM,
  abs: 'M102 129 C108 131 114 131 119 129 C120 134 120 138 119 142 L102 142 Z M102 145 L119 145 C120 150 120 155 119 159 L102 159 Z M102 162 L119 162 C120 168 119 174 118 178 L102 178 Z M102 181 L118 181 C117 196 110 212 102 222 Z M122 130 C128 128 134 124 138 118 C139 132 136 150 132 166 C131 178 133 190 136 202 C131 206 125 208 119 207 C121 196 121 186 121 176 C122 160 123 146 122 130 Z',
  quads: 'M138 210 C146 234 147 264 142 290 C140 298 135 302 131 300 C128 274 124 246 118 226 C124 222 132 217 138 210 Z M115 229 C121 248 125 272 128 300 C125 309 117 309 114 300 C110 278 105 254 103 236 C107 235 111 233 115 229 Z',
  calves: 'M120 322 C126 317 134 317 140 324 C144 344 141 366 134 386 L125 386 C121 366 117 344 120 322 Z',
};
const BACK = {
  traps: 'M100 50 L107 50 C108 62 114 69 131 73 C124 82 118 92 113 104 C109 114 104 126 100 138 Z',
  rearDelt: 'M135 74 C147 76 157 84 161 100 C154 102 146 100 139 95 C135 88 133 81 135 74 Z',
  midBack: 'M128 82 C131 90 135 97 141 101 C139 107 136 111 132 114 C124 113 116 116 110 121 C114 106 120 92 128 82 Z',
  lats: 'M142 104 C144 118 141 136 136 152 C132 166 124 178 112 187 C108 172 106 152 107 134 C109 126 114 120 122 118 C132 119 139 112 142 104 Z',
  lowerBack: 'M101 143 L104 137 C104 156 106 174 110 191 C112 199 110 206 101 210 Z',
  triceps: 'M145 104 C151 106 157 106 161 104 C164 119 166 138 166 156 C161 162 154 162 151 156 C147 138 145 120 145 104 Z',
  forearms: ARM,
  glutes: 'M101 214 C110 210 122 202 134 199 C142 211 146 226 145 240 C134 250 112 250 101 240 Z',
  hams: 'M102 246 C112 254 132 254 145 246 C147 266 145 286 140 302 C135 306 129 304 126 298 C123 304 117 304 114 298 C108 280 104 262 102 246 Z',
  calves: 'M118 320 C122 313 127 315 129 321 C132 315 138 315 141 321 C146 342 143 362 136 382 L125 382 C119 362 114 340 118 320 Z',
};
// Where a label's line ends on the figure (right half; the front figure mirrors it to its left)
const PIN = {
  upperChest: [122, 88], chest: [124, 113], frontDelt: [146, 98], sideDelt: [157, 98], biceps: [155, 138], abs: [110, 152], quads: [132, 262], forearms: [166, 196],
  rearDelt: [148, 90], lats: [130, 140], midBack: [126, 105], traps: [112, 80], lowerBack: [106, 180], triceps: [157, 130], glutes: [128, 226], hams: [130, 276], calves: [130, 344],
};
