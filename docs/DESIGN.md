# Sprout Bot — Game Design

## Core idea
A helper robot drives a little farm truck. Farm animals ask out loud for things. The child taps the right thing, the robot fetches it and delivers it, and the farm grows. Every subject (counting, letters, left/right, and whatever comes later) is just a different kind of request inside this one loop.

Why this loop: he has to **understand the request** to succeed, the learning is the game rather than a side room, and new learning is added as data plus one small generator.

## The loop
1. **Animals.** Three animals hop and wait, each with a thought bubble showing the kind of thing it asks for. He taps one. Each animal owns one subject.
2. **Request.** The animal says what it wants. The things he can pick appear. Tapping the animal repeats the request, and it repeats by itself after about 8 seconds of no taps.
3. **Fetch.** He taps; the truck drives there on its own and loads it.
   - Right: the truck delivers, the animal cheers, and what he delivered stays on the farm for the day.
   - Wrong: the animal says what that was and what it wants ("That's D. I want /b/!"), the thing goes back, and he tries again. After 2 misses the right answer glows.
4. **Back to the animals** with three waiting again, until the day's deliveries are done.
5. **Sunset.** The sky is already orange from the last request. Today's deliveries are counted back one by one, night falls, the robot goes to sleep, and then the day's one reward arrives. A small thing is shown for a moment and he is taken straight to the home farm, where it is waiting on the shelf. A big one is a wrapped present that waits: tapping it takes him to the farm to watch the building go up.

A farm day is `deliveriesPerDay` deliveries, set by the parent (default 5, range 3–10).

## Screens (child-facing)
- **Title**: the name, the logo as one big start button, and a small version label for parents. The game waits here until the logo is tapped.
- **Animals**: three animals waiting, the row of today's deliveries, and a house button to the home farm.
- **Request**: animal on one side, the things to pick in the middle, the truck at the bottom.
- **Sunset**: end-of-day celebration and reward.
- **Home farm**: free play. Everything he has earned ends up here, and the logo button leads back to the animals. It is one wide place made of pages (see "The farm is wide" below): two arrows drive the truck to the page next door and a house button drives it home.

Hidden **Parent Gate**: hold the top-right corner of the picture for 3 seconds, or tap it five times quickly (the sun used to sit there; it now moves through the day), then tap three numbers that are written out as words ("seven, two, five") on a keypad. A white ring closes in around the finger from the second second of a hold, so a parent can see it counting. The hold zone is measured from the game picture rather than the screen, because a wide phone shows the picture with bars at the sides. The numbers change every time. One wrong tap, or 20 seconds of nothing, closes it and the game carries on.

The **parent area** is plain HTML over the paused game, because a parent needs to read and type. It is four tabs, one shown at a time, under a title and a Done button that stay at the top: **Settings**, **Audio**, **Progress** and **Testing** (the farm day, trying a game, and resetting). While a test is switched on, a banner with its way back shows above every tab.
- **Settings:** child name, deliveries per day (3 to 10), volume.
- **Audio:** the parent's own audio, kept on this device only and never in the repository.
  - *Letter sounds.* One row for each letter, with the note on how to say it. The generated voice cannot say a bare letter sound, so the "box that says…" requests are asked only for letters that have a sound recorded here, once he knows that letter's name.
  - *Spoken lines.* Every line the game can say, with a search box. Tapping one plays it as he would hear it; the parent's own recording of a line is used instead of the generated one.
  - Each row can **Record** from the microphone (10 seconds at most), **Choose file** (any audio, up to 2 MB), play, and **Remove**. What is added is tidied first: silence and the tap at each end are trimmed, and the level is evened out.
  - "Use the built-in voice only" leaves the parent's recordings of lines out. Letter sounds are always used.
  - The clips are kept in IndexedDB under the ids the game already uses (`sound-b`, and the generated line's own id), so no scene knows the difference. The rules are in `src/systems/customAudio.js`. Resetting everything does not remove them.
- **Progress:** every item of every skill as a dot coloured by its box, hollow if he has not met it yet, with how often it was asked and how often he was right first time.
- **Farm day:** a number to set how many farm days are finished, for testing what arrives when. Going forward gives every skipped day its reward, exactly as playing would; going back takes away what was earned after that day. The first change keeps a copy of his real farm (the `bookmark` in the save), and "Return to his real farm" puts it back exactly, placed things and all. The rules are in `src/systems/dayTravel.js`.
- **Try a game:** a button for every game. Choosing one makes the animals screen offer only that game, over and over, optionally with every level mixed in. Nothing is recorded while it is on (no mastery, no deliveries, the day does not move on), and it is kept only until the game is closed, so it cannot be left on for him by accident. The rules are in `src/systems/tryGame.js`.
- **Reset everything**, behind a second confirmation.

Changing a setting saves it and restarts the game at the play button, so nothing on screen is left out of step with the new values. Closing without changes resumes exactly where he was.

**The logo is the one "go" button.** The robot with a sprout, on a yellow disc (`public/assets/art/logo.svg`), starts the game on the title screen and leads from the home farm back to the animals. It is also the app icon. Its yellow is kept well away from the orange that always means RIGHT.

**The sky is the clock.** The sun crosses the sky as deliveries are made, and he watches it move on each time he comes back to the animals. The last request of the day is always asked at sunset, however long the parent has made the day, and the end of the day is night, with stars and a moon. The home farm starts every visit in daylight, a fresh morning; night comes there only when he taps its moon (see "The sky is over every page"). The rules are in `src/systems/sky.js` and the drawing in `src/scenes/farmBackdrop.js`.

**Animals answer in their own voices.** Tapping an animal makes its noise: on the animals screen as he picks it, in a request before it repeats what it wants, and on the home farm for any friend he has placed. The noise is named by `"sound"` in `animals.json` and `rewards.json` (moo, cluck, oink, hoot, squeak, boing, quack, baa, bleat, woof, neigh, meow, crow, gobble, hum, peep, honk, and for the truck's horn toot and ahooga). They are real recordings, because a synthesized moo does not sound like a cow: short clips in `public/assets/audio/animals/`, cut from free-licence recordings by `tools/sounds/make.py` and credited in `CREDITS.md`. Two are still synthesized in `src/systems/sfx.js`, because they are effects rather than animal voices: the rabbit's springy hop and the mouse's squeak. A name the game does not know is reported at boot and the thing stays quiet.

## Requests

### Two ways to answer
Every skill produces a request that uses one of two answer kinds. The Request scene only knows these two, which is what keeps new skills from touching the loop.

- **`pick`**: 2–4 things on screen, one is right. One tap answers.
- **`count`**: a pile of identical things. Each tap loads one into the truck while the voice counts it ("one… two… three"). Tapping the truck sends it; there is no send button. Things cannot be taken out one at a time, but while anything is loaded a round-arrow "start again" button stands at the right: it empties the truck back onto the pile and is never counted as a mistake. If something is loaded and he waits, the truck gives a little hop.
  - Too few: the animal counts what arrived, then "Not enough! I need three. Count again!"
  - Too many: "Too many! I need three. Count again!"
  - Either way the truck comes back, everything returns to the pile, and he counts again from one.
  - After 2 misses the truck glows exactly when it holds the right number.
  - **Numerals are shown with the spoken number**: the asked-for number in the animal's speech bubble, and a numeral that pops up each time the animal counts one aloud. There is no running total on the truck, because he could match it to the bubble's numeral without counting. Each thing he loads is still counted aloud.

What is shown versus only spoken: a numeral is shown, because he still has to count it out. A requested letter or side is spoken only, because showing it would let him match shapes without listening.

### Request object (what a generator returns)
```js
{
  skill: "count",
  itemId: "count:3",                 // mastery key
  say: ["need", "num-3", "item-apples"],   // voice clips, played in order
  tts: "I need three apples!",       // spoken if any clip is missing
  bubble: { art: "apple", numeral: 3 },    // what the animal's speech bubble shows (see below)
  answer: { kind: "count", item: "apple", target: 3, available: 7 }
}
```
```js
{
  skill: "letters",
  itemId: "letter-sound:B",
  say: ["box-says", "sound-b"],
  tts: null,                         // letter sounds must be recorded, never TTS
  bubble: { art: "crate" },          // the kind of thing only, never the letter
  answer: { kind: "pick", correct: "B",
            choices: [
              { id: "B", art: "crate", label: "B", wrong: { say: ["thats", "letter-b"], tts: "That's B." } },
              { id: "M", art: "crate", label: "M", wrong: { say: ["thats", "letter-m"], tts: "That's M." } }
            ] }
}
```
- Each choice carries its own `wrong` line. A wrong `pick` is corrected with that line, the thing is taken back, and the request is said again.
- A choice may have a `side` (`left` or `right`). Its correction and its 2-miss glow then use that side's colour and sound.
- An optional `cue` (`left` or `right`) plays that side's sound with the request.
- A request with `tts: null` is only offered when every one of its clips has been recorded.
- `bubble` is one of: `{ art }` (a picture), `{ art, numeral }` (a picture and a number), `{ art, count }` (that many pictures, to be counted) or `{ emoji }`. It must never show the answer.
- A choice may have a `tint`, a colour laid over its picture (shapes).

In a `pick` request the truck fetches whatever he taps and takes it to the animal, so a wrong pick is still a delivery, just one that gets sent back.

### The games
| Skill | Animal | Request | Answer kind | How it grows |
|---|---|---|---|---|
| `count` | Hen | "I need 3 apples!" | `count` | 1–5, then 1–10 |
| `letters` | Cow | "Bring me the box with the letter B!", then the little letter b, then "…the box that says /b/!" | `pick` from lettered crates | Capitals first, starting with the letters of his name. A letter's lowercase and sound come in once its capital is solid. |
| `leftright` | Pig | "The one on the LEFT!" | `pick` between identical things | Left and right, then "the one in the middle" with three things |
| `numbers` | Owl | "Bring me the box with the number 4!" and "How many eggs? Bring me that number!" | `pick` from numbered crates | 1–5 for each kind of question, then up to 10 one number at a time |
| `firstsound` | Rabbit | A picture and its word: "Bear. What letter does bear start with?" | `pick` from lettered crates | Six letters at first, then the rest one at a time |
| `shapes` | Mouse | "Bring me the triangle!" | `pick` from three shapes | Circle, square, triangle, star, heart; then rectangle, oval, diamond |
| `colours` | Sheep | "Bring me the red one!" | `pick` from one shape in three colours | Red, blue, yellow, green; then orange, purple, pink; then brown, black, white |
| `same` | Cat | "Find the same one!" The bubble shows the picture to find. | `pick` from 3–4 pictures | Different things of one kind; then one shape in different colours; then one picture turned four ways |
| `whosays` | Duck | A real animal noise, then "Who says that?" | `pick` from animal drawings | Four animals at first, then every animal that has a recording |
| `oddone` | Horse | "Which one does not belong?" | `pick` from four pictures, three of a kind | Kinds that are far apart (animals, vehicles); then close ones (fruit, vegetables) |
| `pattern` | Dog | A row of pictures with a gap: "What comes next?" | `pick` from three pictures | AB; then AAB and ABB; then ABC; then the gap moves to the middle ("What is missing?") |

Notes:
- **Counting** shows 2 more things than the biggest number in the tier, so over-counting is possible.
- **Letters** never offers two letters with the same sound in a sound request (C and K). While a letter is new (box 1 or 2) its wrong choices look nothing like it (B with M, not B with D); once it is solid, lookalikes are allowed. Letter names use 3 crates, sounds use 2.
- **Left/right**: the things are identical and plain on the first try, so the word is the only clue. The blue/orange colors appear on the correction, on the 2-miss glow, and on the button box.
- **Numbers**: when he is asked to find a numeral, the bubble shows only a crate. When he is asked how many, the bubble shows the things to count, in rows of five. Wrong choices are always numbers he is already working with.
- **First sounds** speaks the whole word, so it needs no letter-sound recordings. Words come from each letter's `example` and from `words.json`. A word marked `firstSound: false` is left out (fox for X, tree with its "tr").
- **Shapes** in one request share one random colour, so colour is never the clue. The bubble shows a question mark, because any shape there would look like the answer.
- **Colours** is the mirror image: every choice is the same shape, so colour is the only clue. The bubble shows a paint palette, never a colour.
- **Find the same one** is the one game that shows its answer on purpose: looking closely and matching is the skill. Its wrong choices are near misses (other things of the same kind, the same shape in another colour, the same picture turned).
- **Who says that?** plays the noise before the words, and a wrong animal answers in its own voice before it is named ("oink... That's a pig."). It only asks about real recordings. Tapping the duck replays the noise, not a quack. The duck's own quack is not one of the questions, because the duck is the one asking.
- **Odd one out** takes its pictures from `content/groups.json`. No picture may be in two kinds, or there could be two right answers.
- **Patterns** always shows at least two whole repeats, starts the row anywhere in the pattern (so the answer is not always the first picture), and puts every picture of the pattern on the table. When the request is spoken the row is read out: each picture hops with its own note. A pattern is made of different things, of one shape in different colours, or of different shapes in one colour.
- The five newer games share `src/skills/tiers.js` for choosing what to ask: a tier lists its `items`, may open after another tier (`unlockAfter`) and may bring its items in a few at a time (`start`).

### Later skills (same loop, same two answer kinds)
One more / one less, more or fewer, biggest and smallest, rhymes, sound patterns, adding with objects, simple words. Each needs a generator, an entry in `skills.json`, voice clips and an animal. Memory pairs would need a third kind of board.

### Pictures
A request's bubble, a choice on the table and a delivery in the day's row all describe a picture the same way: `art` (a drawing in `public/assets/art/`) or `emoji`, with an optional `tint`, `angle` and `flipX`. A bubble may instead hold a `row` of pictures with one `null` for the gap. A choice may also have a `cue`: a noise it makes when picked wrongly.

## Which animals are offered
**Animals own families of games.** There are more games than there will ever be animals, so an animal owns a family of related games rather than one, and asks for one of them each time. He can still choose by character ("I want the dog"), and the picture in the thought bubble shows which game it is this time. A new game joins the family it fits, and only a new *kind* of game needs a new animal.

| Animal | Its family | Games so far |
|---|---|---|
| Hen, Owl | numbers | counting; finding numbers and how many |
| Cow, Rabbit | letters and sounds | letters; first sounds |
| Mouse, Sheep | shapes and colours | shapes; colours |
| Pig | directions and sizes | left and right |
| Cat | matching | find the same one |
| Dog | patterns | what comes next |
| Horse | sorting and thinking | odd one out |
| Duck | listening | who says that |

After each delivery the game picks three different animals (`chooseOffers` in `src/systems/day.js`):
- one owns the game he has practised least over his last 20 deliveries, and asks for it, so nothing is avoided forever;
- the other two are random, and each asks for the least-practised game in its own family.

Their left-to-right order is random too. A game with nothing to ask is never offered, and nor is an animal whose whole family has nothing to ask.

## Mastery (`src/systems/mastery.js`)
- Each item has a record `{ box: 1–5, seen, correct, lastSeen }`. Items are things like `count:3`, `letter-name:B`, `letter-sound:B`, `side:left`.
- **Only the first try counts.** Right on the first try moves the item up one box. Anything else moves it down one box (never below 1).
- When a skill picks its next item, lower boxes come up more often (weights 5, 4, 3, 2, 1).
- A new item joins a skill only when at least two thirds of that skill's active items are in box 3 or higher.
- Each skill's difficulty is separate. Nothing is ever locked because of mastery.
- The parent progress view shows each item's box as a colored dot.
- Left/right has only two answers, so half of all guesses are right. Read its dots as a trend, not a score.

## Rewards and the home farm
The home farm starts as an empty field with the truck parked on it. Everything else is earned by helping the animals.

**One reward per finished farm day, given at sunset.** Nothing is handed out after a single delivery, so finishing the day is what counts.

**Big rewards build the farm.** On set days (1, 3 and 5, then every third day) the reward is a building or feature that becomes a permanent part of the farm and changes how it looks. Each one is also a toy: tapping it makes something happen.

A big reward must feel different from a small one, and it must be obvious that the farm has changed:
1. **At sunset** he is not shown the building. A big wrapped present bounces on screen and the voice says there is a big surprise for the farm.
2. **On the farm** he first sees it exactly as he left it. Then, at the building's spot, there is hammering and dust, and the building grows out of the ground with confetti and sparkles. If it replaces an older home, that one comes down first.
3. **It shows what it does,** once, by itself (the barn's cow comes out, the tree drops its apples).
4. **A finger points at it** until he taps it himself.

So that the buildings are not mistaken for scenery, they are drawn large, and every few seconds one of those on the page he is looking at gives a little hop.

**The farm is wide.** It is several pages side by side, each the size of the screen, with Home in the middle: `Pond, Animals, HOME, Crops, Yard` (`src/systems/farmPages.js`). He sees one page at a time.
- **A page exists once its first building is earned.** On day 1 there is only Home and no arrows. The farm gets wider as he plays, and the days below take turns between the pages so that each keeps growing.
- **Three buttons, always in the same places.** A blue arrow at the left end of the road and an orange arrow at the right end (the same colours as LEFT and RIGHT everywhere else) drive the truck to the page next door; an arrow is only there when there is a page that way. A house button on the shelf drives straight home from anywhere, and is hidden on Home. The logo, back to the animals, is on every page.
- **The truck drives along a dirt road** that runs through every page, and the view goes with it. Nothing can be tapped while it drives.
- He always arrives on Home. A building earned for another page is built there: the truck drives to it first.
- An arrow bobs, with a picture above it, while something he has not placed yet is waiting on a shelf that way.

| Day | Big reward | Page | When tapped |
|---|---|---|---|
| 1 | Tent (the first home) | Home | The flap lifts and a lantern glows inside |
| 3 | Planter box (the first crops) | Crops | One bed to water, grow, ripen and pick |
| 5 | Hen house | Animals | A hen lays eggs, counted aloud, and they hatch. Its feeder brings two hens out to peck |
| 8 | Garage (the first workshop) | Home | The door rolls up and his paints and hats come out to choose from |
| 11 | Tractor, with its field | Yard | It sows every bare plot of the field |
| 14 | Vegetable patch (replaces the planter) | Crops | Two beds: carrots and tomatoes |
| 17 | Pig pen | Animals | The mud: the pigs roll until they are brown. The trough: they eat |
| 20 | Workshop (replaces the garage) | Home | A second door: wheels, horns and flags |
| 23 | Fence and gate | Home | The gate swings open or shut |
| 26 | Water truck | Yard | It waters every plot that wants it, in one drive |
| 29 | Barn | Animals | The doors open and the cow comes out and moos. Her hay bale brings her out to eat |
| 32 | Pond | Pond | A fish jumps and splashes |
| 35 | Hot-air balloon (rainbow striped) | Home first, then wherever it flies | The burner roars and it flies to the page next door and lands there |
| 38 | Scarecrow | Crops | It wobbles and the crow flaps off, then sneaks back |
| 41 | Cabin (replaces the tent) | Home | Lights go on or off, the door opens, the chimney smokes |
| 44 | Combine harvester | Yard | It cuts every ripe plot, in one drive |
| 47 | Corn field (replaces the patch) | Crops | Three beds: corn as well |
| 50 | Stables | Animals | The half-doors swing and two horses neigh. Their bucket of apples brings them trotting out |
| 53 | Dock | Pond | A pier out over the water. The frog leaps off the end, swims about and climbs back up |
| 56 | Depot (replaces the workshop) | Home | A third door: trailers |
| 59 | Moon | Sky | Night falls over the whole farm, with stars. Tapped again, it is day |
| 62 | Digger | Yard | Three scoops: a hole, a heap of earth, and then something it has dug up pops out |
| 65 | Windmill | Crops | The sails spin fast, then settle |
| 68 | Apple tree | Home | It shakes and apples drop and bounce |
| 71 | Rain cloud | Crops | It rains on the beds, which all grow a step, then a rainbow comes out |
| 74 | Boat | Pond | It sails across the pond, turns round and sails back |
| 77 | Well | Home | The bucket goes down, splashes and comes up |
| 80 | Silo | Crops | Grain pours out and two birds fly down for it |
| 83 | Farmhouse (replaces the cabin, adds a path) | Home | Lights, door and chimney |
| 86 | Big fields (replaces the corn field) | Crops | Four beds, with pumpkins, and wheat along the back |
| 89 | Beehive | Crops | Bees fly out, loop around and come home |
| 92 | Big farmhouse (replaces the farmhouse) | Home | Lights window by window, door, chimney, a flag |

**The balloon travels.** It stands on the ground on one page at a time, on that page's pad (`pads` in the `PLACE` table). Tapping it lights the burner; it rises, flies to the page next door and lands on the pad there. It keeps going the same way from page to page and turns round at the last one. It is part of the wide farm, so he can drive after it and watch it come down, and the arrow that way shows a balloon while it is somewhere else. Where it has landed is kept in the save.

**The moon is over every page.** It is fixed to the screen, not to a page (`sky: true` in the `PLACE` table), so it is overhead wherever he drives. At the top left, it is a switch: tapping it brings night down over the whole farm (a dark wash, with stars in the sky and the sun gone), and tapping it again brings the day back. The shelf, the arrows and the buttons stay bright at night. Night is not kept: every visit starts in daylight. The moon is at the top left because the top right belongs to the sun and the parent gate.

**The yard is a field that grows over farm days.** This is the one place on the farm where things take time, and the time is finished farm days: helping the animals is what makes the wheat grow. The field is one long strip of earth with the wheat in two long rows, drawn as one piece so that it does not look like the beds of the Crops page. It is worked in four stretches lying end to end ("plots" in `src/systems/field.js`), kept in the save:

1. **Sown.** The tractor, which arrives with a seeder and brings the field with it, sows every bare plot in one drive.
2. **Sprouted,** the next day, by itself.
3. **Watered on three days.** Each plot is bigger the day after it was watered. A plot that is not watered simply waits; nothing is ever lost.
4. **Ripe,** the day after the third watering, and ready to cut. What is cut hops into the back of the robot's truck as a heap of wheat, like the crops.

A little picture at the top of each plot says what it is waiting for: a drop (water me), a moon (nothing to do until tomorrow), a sparkle (ready). Bare ground has none: that is the tractor's job, and tapping it makes the tractor hop.

**One vehicle is out at a time.** Behind the field is the station, and only whoever the field's job belongs to stands there, so there is never a line of vehicles to choose from: the tractor while there is bare ground to sow (and for the rest of the day it was sown), the waterer from the next day, and the harvester once anything is ripe. When the job changes, one turns round and drives off to the left and the next drives in from the left. Ripe wheat is cut first, then bare ground is sown, then what is thirsty is watered (`dutyOf` in `field.js`).

**Only the tractor is needed.** Until he has earned the vehicle for a job, its tool stands at the station instead: a watering can for watering, a sickle for cutting. A vehicle does the whole field in one tap; a tool does one plot each tap. Tapping a plot itself always works too. Whatever is at the station hops with a sparkle every few seconds while it has work, and with nothing to do until tomorrow it just revs, squirts or wobbles. A vehicle that has just been earned drives in and shows itself once, whatever the day's job is.

**The digger** is a toy of its own, at the right-hand side of the yard: three scoops, and something it has dug up pops out.

**The workshop is where the truck is dressed.** It grows in three stages, and each adds a roller door with a sign over it. Each stage arrives with something behind its new door (`gives` in `rewards.json`: the garage comes with a tin of blue paint), so the first tap already shows what the building is for. Tapping a door rolls it up and opens the dressing room on what is behind it:
- 🎨 **paint and hats** (from the garage on);
- 🔧 **wheels, horns and flags** (from the workshop on);
- 🛒 **trailers** (the depot).

**The dressing room** fills the screen (`src/scenes/dressingRoom.js`). On the left is the truck as it would look. On the right each kind of thing has a band of its own colour, with a picture of the kind on a tab at its left end, so it is plain where paint stops and hats start; "none" comes first in each band and the one chosen is ringed. Tapping a choice only tries it on: the truck on the left changes (a horn is heard), and nothing else does. The big green tick keeps what he has chosen. The grey cross, or a tap outside the panel, leaves the truck as it was.

Whatever he chooses is worn everywhere the truck appears: on the home farm, on the animals screen and in the games. A trailer is the exception: it is hitched on only on the home farm and the animals screen, where there is room. Towing, the truck is drawn a little smaller on the home farm so that the trailer fits in its parking place. The horn is what the truck sounds when he taps it. All of these are small rewards and are JSON only: wheels are drawn from colours, a horn names one of the game's sounds, a flag is an emoji, and a trailer names a drawing.

**The animals have pens, and every pen has food.** The hen house, pig pen, barn and stables each have two things to tap: the pen itself, which does its trick, and its food (a grain feeder, a trough, a hay bale, a bucket of apples). Tapping the food brings that pen's animals trotting over; they eat, call out in their own recorded voice, and trot home. The animals are the same drawings as in the games.

**The hen's eggs are counted aloud.** Tapping the hen house brings out a hen who lays a different number of eggs each time. Each egg rolls into a row while the voice says its number and the numeral pops up over it, so the last number said is how many there are. She never lays more than the counting game has asked him for so far (three to begin with, ten at most; `countingTop` in `src/systems/home.js`). This is the one place the home farm counts, and it asks nothing of him.

**The crops are beds.** Each bed is one big thing to tap, and each tap takes it one step on: a watering can waters it and it sprouts, it grows, it ripens, and then he picks it. What he picks hops straight into the back of the robot's truck, parked beside the beds. Each crop has a heap of its own in the truck's bed, side by side, and a heap grows with every harvest until it holds eight. The load is kept in the save and rides with the truck from page to page. While it is carrying anything the truck gives a little hop now and then; tapping it sounds the horn and it drives the load away and comes back empty. Every bed keeps its own place in that round, so with four beds there is always something ready for a tap. The rain cloud takes every bed one step on at once, but leaves the picking to him. The beds start again bare on each visit.

- A building can grow in stages: its `replaces` names the one it takes the place of. The tent, cabin, farmhouse and big farmhouse are four stages of one home, and the planter, vegetable patch, corn field and big fields are four stages of the crops, and the garage, workshop and depot three stages of the workshop. Only the best stage he owns is drawn, and an early stage is never given once he has a later one.
- If a building's day has passed and he does not have it (the schedule was edited, or an older save is further on), the earliest one still owed is given, one per day.
- A toy ignores taps while it is still doing its thing, so mashing cannot tangle it.

**Small rewards are cosmetics.** On every other day the reward is one small thing, picked at random:
- **Plain decorations** (flowers, vegetables, bugs, small trees), which can repeat.
- **One-offs**, each given only once: animal friends, a few bigger decorations, and things to wear: truck paints, robot hats, wheels, horns, flags and trailers.
- Things to wear go straight on, and are only given once he has the door they live behind: paints and hats need the garage, wheels, horns and flags the workshop, and trailers the depot.
- **Animal friends live by their pens.** A friend names the building it belongs beside (`near`). Tapped off the shelf it lands there: the piglet in the pig pen, the horse by the stables, the sheep by the barn, the duck on the pond. It is only given once that building is built (`needs`). Friends, and the chick, snail and bugs, stroll a little way by themselves every so often; they never go far from where he put them, and dragging one moves its home.
- **Each small thing belongs to a page.** Flowers, rocks, bugs and decorations belong at Home; carrots, corn, pumpkins and sunflowers on Crops; most animal friends on Animals, and the duck on the Pond. A thing is only given once its page is open. (Something from an older save whose page is not open yet is kept at Home until it is.)

**On the home farm**
- Small things he has not placed wait on a shelf along the bottom, eight at a time, oldest first. Each page's shelf shows only the things that belong on that page.
- Tapping one makes it hop onto the page at a free spot. He can then drag it anywhere on that page. Dragging it back down onto the shelf puts it away.
- Tapping a placed thing or the truck makes it wiggle.
- Tapping a door of the workshop opens what is behind it (see above). Tapping anywhere else closes it.
- Things lower on the screen are drawn in front, so the farm has depth. Buildings stand along the back of their page; the garden and the pond lie flat in the field; the rain cloud is in the sky. The front right of every page is kept clear for the truck, and the two ends of the road for the arrows.
- Every day ends at home: the sunset always leads to the home farm. A house button on the animals screen leads there at any other time, with a bouncing gift on it while something is waiting.
- The farm holds up to 120 placed and waiting things. Past that, the oldest plain decoration makes room; one-offs are never dropped.
- No stars, no counters, no shop.

There is no learning on the home farm on purpose. It is where the rewards for learning are enjoyed, and the only way to get more is to go back to the animals.

## Content formats

### `content/animals.json`
```json
{ "id": "hen", "name": "Hen", "skills": ["count"], "emoji": "🐔", "sound": "cluck" }
```
`id` is also the name of its picture. `skills` is its family of games: it asks for one of them each time, and its thought bubble shows that game's `icon` (set in `skills.json`). A game belongs to one animal only. `sound` is the noise it makes when tapped.

### `content/skills.json`
```json
{
  "id": "count",
  "answer": "count",
  "tiers": [
    { "id": "count-1-5",  "min": 1, "max": 5 },
    { "id": "count-1-10", "min": 1, "max": 10, "unlockAfter": "count-1-5" }
  ],
  "items": ["apple", "carrot", "egg", "pumpkin"]
}
```
- Each tier is one group in the parent's progress view, labelled by its `title`. Tiers with the same title are merged.
- A tier holds one kind of item: numbers (`min`, `max`), `sides`, `shapes`, or letters (when the skill has `"source": "letters.json"`).
- `start`: how many of the tier's items are in play from the first day. The rest arrive one at a time.
- `unlockAfter`: the tier opens when two thirds of the items in the earlier tier are in box 3 or higher.
- `perItemAfter` (letters): each item opens separately, once the same letter in the earlier tier is in box 3 or higher. This is how a letter's sound follows its name.
- `startWith: "childName"` (letters): the first active letters are the ones in his name, or `fallbackStart` if no name is set.

### `content/letters.json`
```json
{ "id": "C", "sound": "k", "say": "short and clipped, no 'uh'", "example": "cat", "emoji": "🐱", "sameSoundAs": ["K"], "looksLike": ["O", "G"] }
```
- `looksLike` lists lookalikes, kept out of the choices while the letter is new.
- `sound` and `say` are notes for whoever records the clip. They are never sent to TTS.
- `sameSoundAs` stops both letters appearing in one sound request.
- `firstSound: false` marks a letter whose example word does not start with its sound (X in "fox"), so a later first-sound skill skips it.

### `content/rewards.json`
```json
"rewards": [{ "day": 17, "id": "upgrade-barn", "type": "upgrade", "name": "Barn", "value": "barn", "page": "animals" },
            { "day": 20, "id": "upgrade-cabin", "type": "upgrade", "name": "Cabin", "value": "cabin", "replaces": "tent" }],
"small":   [{ "id": "small-tulip", "name": "Tulip", "emoji": "🌷" },
            { "id": "friend-duck", "type": "friend", "name": "Duck", "emoji": "🦆", "once": true, "page": "pond" },
            { "id": "paint-blue", "type": "paint", "name": "Blue paint", "value": "#3b82f6", "once": true, "needs": "garage" }]
```
- `rewards` are the big rewards: farm buildings. `day` is the farm day each arrives on (1 is his first finished day); edit these to change how often big rewards come. `value` names a builder in `src/scenes/homeUpgrades.js`. A building has no emoji: it is never shown as a picture, only built on the farm.
- `page` says which page of the farm a building or small thing belongs on: `pond`, `animals`, `home`, `crops` or `yard`. Left out, it is `home`. Order the days so that a page's first building never comes before the page between it and Home has one.
- `replaces` names the building (by its `value`) that this one is the next stage of. It must be on the same page and arrive later.
- `gives` lists small things that arrive with a building: things that are worn, from `small`. He owns them at once but they are not put on; choosing one is how he finds out what the building does. A building he already owns is given them the next time the game starts.
- `small` is the pool for ordinary days.
  - A plain entry (an id and an emoji) is a decoration that can repeat. Give repeatable ones an id starting with `small-`: only those are ever recycled when the farm is full.
  - `once: true` means it is given only one time.
  - `type` is `friend` or `decoration` (placed on the farm; the default), or something worn, which must be `once`:
    - `paint`: `value` is a `#rrggbb` color or `rainbow`.
    - `hat`: an `emoji`.
    - `wheels`: a `hub` colour, and optionally `tyre` and `tread` colours (a tread makes knobbly tyres), a `size` from 1 to 1.35, and an `emoji` hub cap.
    - `horn`: an `emoji` for the panel and a `sound`, any of the names in `SOUND_NAMES` (`src/systems/sfx.js`).
    - `flag`: an `emoji`.
    - `trailer`: `value` names its drawing in `public/assets/art/`, drawn 140 by 240 in the same frame as the truck with its hitch at the left.
  - `needs` names a building he must own before this can be given.
  - `near` names the building it belongs beside: tapped off the shelf, it lands there.
  - `wanders: true` makes it stroll about by itself. Friends always do.
- Everything except paint is drawn from its `emoji`, using the device's own emoji font, so a new small reward needs no art.

### `content/words.json`
```json
{ "id": "bus", "text": "BUS", "emoji": "🚌", "level": 1 }
```
Picture words for the first-sounds game, which uses each word's first letter. `firstSound: false` leaves a word out of that game. `level` and `text` are for a later word-reading game, which will also need a `decodable` flag, because words like COW, CAR and FISH cannot be sounded out letter by letter.

### Validation at boot
- Every animal points at a skill that exists and has a generator, and has a picture.
- Every thing a skill names in `items` has a picture in `public/assets/art/`.
- Every skill has a known `answer` kind, at least one tier, and `unlockAfter` values that exist.
- Letter ids are unique, and `sameSoundAs` points at real letters.
- Bad entries are logged and skipped. If a skill has no usable content its animal does not appear.

## Save (`sproutbot.save.v1`)
```js
{
  version: 1,
  settings: { childName: "", deliveriesPerDay: 5, volume: 0.8, ttsOnly: false },
  mastery: { "count:3": { box: 2, seen: 4, correct: 3, lastSeen: 0 } },
  farm: {
    rewards: ["upgrade-tent", "friend-duck"],      // buildings and one-off cosmetics he owns
    paint: null, hat: null, wheels: null,          // what the truck and robot wear:
    horn: null, flag: null, trailer: null,         //   one field for each kind (WEAR_TYPES in home.js)
    box: ["small-tulip", "small-tulip"],           // waiting on the shelf, oldest first
    placed: [{ item: "friend-duck", x: 470, y: 500, page: "pond" }],  // standing on the home farm; x and y are within the page
    log: [{ day: 1, id: "upgrade-tent" }]          // which day gave which reward, so a day can be taken back
  },
  days: 0,
  today: [{ art: "apple", numeral: 3 }, { art: "crate", label: "B" }],   // today's deliveries so far
  skillLog: [],         // recent deliveries per skill, for choosing which animals to offer
  lastItem: {},         // last item asked per skill, so it is not asked twice running
  bookmark: null        // { days, today, farm }: his real farm, kept while a parent tests other days
}
```

## Screen sizes
- Design for landscape Android Chrome. Tablet is the main target; a Samsung phone is the test device until there is a tablet.
- Tap targets are at least 120 px on a tablet and scale with screen height on a phone, never below about 72 px.
- `pick` requests show at most 4 choices. `count` requests show at most 12 things.

## Audio and feel
- Animals speak in silly recorded voices. The robot answers with a "beep-boop".
- Background music is a soft loop, low by default, and parents can mute it.
- Every tap makes a sound. The truck has an engine putter while it drives.
- LEFT always plays the same low "boop" and RIGHT the same high "beep".
