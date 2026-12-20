/* Signify — content: the ASL alphabet, vocabulary, and lesson definitions.
   This is the app's single source of truth. Everything the UI shows comes from here. */

const SIGNS = {
  /* ---- Fingerspelling: A–Z ----------------------------------------------
     shape = which hand illustration to draw (see SHAPES in index.html)
     how   = how you actually make the sign
     tip   = the mistake beginners make                                             */
  A: { shape: "A", how: "Make a fist with your thumb resting flat against the side of your index finger.", tip: "Keep the thumb OUTSIDE the fingers, not tucked under them." },
  B: { shape: "B", how: "Hold your four fingers straight up and together, and fold your thumb across your palm.", tip: "The thumb lies across the palm — it does not stick out." },
  C: { shape: "C", how: "Curve your whole hand into the shape of the letter C, fingers together and thumb opposite them.", tip: "Match the gap to the letter. Too tight and it reads as an O." },
  D: { shape: "D", how: "Point your index finger straight up. Touch your thumb to your other three curled fingers to make a loop.", tip: "Only the index finger points up. The loop should be round." },
  E: { shape: "E", how: "Curl all four fingers down so their tips rest on top of your thumb.", tip: "Fingers rest ON the thumb, not behind it. You should see the knuckles." },
  F: { shape: "F", how: "Touch the tip of your index finger to the tip of your thumb to make a circle. Keep the other three fingers up and spread.", tip: "The three fingers stay SEPARATED — that is what distinguishes it from the number 9." },
  G: { shape: "G", how: "Point your index finger and thumb forward, parallel to each other, like you are holding a small card.", tip: "Both fingers point sideways toward your other hand, not up." },
  H: { shape: "H", how: "Extend your index and middle fingers together, pointing sideways, with your thumb tucked in.", tip: "Two fingers, held together, pointing across your body." },
  I: { shape: "I", how: "Make a fist and extend your pinky finger straight up.", tip: "The thumb wraps across the front of the curled fingers." },
  J: { shape: "I", how: "Extend your pinky, then trace a J in the air: down, then curve to the left.", tip: "It is the pinky from I plus a movement. Motion matters — a still pinky is an I." },
  K: { shape: "K", how: "Point your index finger up and your middle finger up and slightly forward, with your thumb wedged between them.", tip: "The thumb sits BETWEEN the two fingers, at the knuckle." },
  L: { shape: "L", how: "Point your index finger up and extend your thumb out to the side, making an L.", tip: "A clean 90° angle. A lazy thumb reads as a bent C." },
  M: { shape: "M", how: "Fold your thumb under your index, middle, and ring fingers so it peeks out below them.", tip: "Three fingers drape over the thumb — that is the M." },
  N: { shape: "N", how: "Fold your thumb under your index and middle fingers only.", tip: "Same idea as M but with two fingers, not three." },
  O: { shape: "O", how: "Bring all your fingertips together to touch your thumb, forming a round O.", tip: "Make it a circle, not a squashed oval." },
  P: { shape: "P", how: "Make the K handshape, then point the whole hand downward.", tip: "K pointing down is P. It is easy to confuse with a loose V." },
  Q: { shape: "Q", how: "Make the G handshape, then point it downward, thumb and index finger reaching toward the floor.", tip: "G pointing down is Q." },
  R: { shape: "R", how: "Cross your middle finger over your index finger, with the rest of the hand curled.", tip: "Cross them cleanly — uncrossed fingers read as the number 2." },
  S: { shape: "S", how: "Make a firm fist with your thumb wrapped across the FRONT of your fingers.", tip: "Thumb in FRONT, unlike A where it sits at the side." },
  T: { shape: "T", how: "Make a fist with your thumb tucked between your index and middle fingers.", tip: "The thumb pokes out between two fingers — that is the T." },
  U: { shape: "U", how: "Extend your index and middle fingers straight up, held together.", tip: "Together. If they spread apart you have signed V." },
  V: { shape: "V", how: "Extend your index and middle fingers up and apart in a V.", tip: "The spread is what makes it V rather than U." },
  W: { shape: "W", how: "Extend your index, middle, and ring fingers up and spread apart.", tip: "Three fingers only. The pinky stays down." },
  X: { shape: "X", how: "Make a fist, then hook your index finger into a curve.", tip: "A clear hook — a straight finger is not an X." },
  Y: { shape: "Y", how: "Extend your thumb and pinky finger out, folding the middle three down.", tip: "Thumb and pinky out, three fingers folded. This is also the 'shaka'." },
  Z: { shape: "D", how: "Point your index finger up and trace a Z in the air: across, down-left, across.", tip: "Start high and to your side. The movement is the sign." }
};

/* ---- Vocabulary: real ASL signs (not fingerspelled) ---------------------- */
const WORDS = {
  HELLO:      { label: "Hello",      shape: "HELLO", how: "Flat hand at your brow, then arc outward — like a salute.", tip: "Start at the eyebrow, not the shoulder." },
  GOODBYE:    { label: "Goodbye",    shape: "HELLO", how: "Open hand raised, then wave it side to side a couple of times.", tip: "A small, relaxed wave. Do not over-swing the arm." },
  THANK_YOU:  { label: "Thank you",  shape: "HELLO", how: "Flat hand at your chin, then move it forward toward the other person.", tip: "It starts AT the chin — starting at the chest means something else." },
  PLEASE:     { label: "Please",     shape: "HELLO", how: "Flat hand on your chest, rubbing in a small circle.", tip: "Circular motion on the chest. A flat still hand is not please." },
  NICE:       { label: "Nice",       shape: "HELLO", how: "Slide one flat palm across the other, as if smoothing a surface.", tip: "Palms meet — do not let the hands hover apart." },
  MEET:       { label: "Meet",       shape: "V",     how: "Both hands in flattened-1 handshapes, then bring them together until the index fingers touch.", tip: "Both hands move. One hand staying still changes the meaning." },
  NAME:       { label: "Name",       shape: "V",     how: "Two H-hands, dominant one on top, tapped twice in an X.", tip: "Tap TWICE. A single tap reads as a different sign." },
  MY:         { label: "My",         shape: "I",     how: "Flat palm pressed against your chest.", tip: "Press flat on the chest — fingertips pointing sideways, not up." },
  YOUR:       { label: "Your",       shape: "Y",     how: "Open palm pushed forward toward the person you are talking to.", tip: "Palm out, moving toward THEM." },
  WHERE:      { label: "Where",      shape: "W",     how: "Index finger up, wagging side to side twice.", tip: "The movement is small and at shoulder height." },
  WHAT:       { label: "What",       shape: "W",     how: "Both palms up, arms slightly out, with a small shake.", tip: "Palms face UP. Palms down is a different sign entirely." },
  YES:        { label: "Yes",        shape: "D",     how: "Your fist nods like a head — wrist bends up and down.", tip: "The whole hand nods. Do not just wiggle the fingers." },
  NO:         { label: "No",         shape: "D",     how: "Index and middle finger snap shut onto your thumb.", tip: "It is a snap of two fingers, not a wave." },
  NAME_SIGN:  { label: "Your name",  shape: "V",     how: "Fingerspell the letters of your name, one after another.", tip: "Keep the hand steady at shoulder height and let the letters flow." }
};

/* ---- Curriculum ---------------------------------------------------------- */
const CATEGORIES = [
  { id: "alphabet", title: "Alphabet",  count: 26, shape: "A", tile: "t1", note: "Fingerspelling A–Z" },
  { id: "greetings", title: "Greetings", count: 18, shape: "HELLO", tile: "t2", note: "Hello, goodbye, please" },
  { id: "family",    title: "Family",    count: 24, shape: "Y", tile: "t3", note: "People you know" },
  { id: "numbers",   title: "Numbers",   count: 30, shape: "W", tile: "t4", note: "Counting to 20" },
  { id: "food",      title: "Food and drink", count: 42, shape: "C", tile: "t5", note: "Eating and ordering" },
  { id: "feelings",  title: "Feelings",  count: 20, shape: "I", tile: "t6", note: "How you feel" }
];

const LEVELS = [
  { n: 1, title: "Beginner",      blurb: "Alphabet, greetings, numbers to 20, everyday nouns.", total: 50 },
  { n: 2, title: "Intermediate",  blurb: "Sentence structure, facial grammar, directions, time.", total: 64 },
  { n: 3, title: "Conversational", blurb: "Storytelling, classifiers, Deaf culture and etiquette.", total: 72 }
];

const LESSONS = [
  { id: "u2l1", unit: 2, n: 1, title: "Hello and goodbye",    dur: "6:20", shape: "HELLO", tile: "t1", vocab: ["HELLO", "GOODBYE"] },
  { id: "u2l2", unit: 2, n: 2, title: "Please and thank you", dur: "5:48", shape: "Y",     tile: "t4", vocab: ["PLEASE", "THANK_YOU"] },
  { id: "u2l3", unit: 2, n: 3, title: "Introducing yourself", dur: "7:05", shape: "V",     tile: "t2", vocab: ["NAME", "MY", "YOUR", "WHERE", "NICE", "MEET"] },
  { id: "u2l4", unit: 2, n: 4, title: "Asking questions",     dur: "8:12", shape: "W",     tile: "t5", vocab: ["WHAT", "WHERE", "YES", "NO"] }
];

/* Steps for the lesson player: watch → copy → quiz, three signs each */
const STEPS = ["Watch", "Copy", "Quiz"];
