/* The list of pet names (js/core/pet_names.js): what is in it may be shown to classmates and is kept by the server. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const file = new URL("../js/core/pet_names.js", import.meta.url), text = fs.readFileSync(file, "utf8");
const window = { SD: {} };
vm.runInNewContext(text, { window });
const names = Array.from(window.SD.PET_NAMES);

/* Words that tease or insult, that children snigger at, or that mean something rude in English or Spanish; brands and
   characters; and common first names, because a pet should not have a classmate's name. Whole names. A new name that sounds harmless but is on here has a reason: look it up before taking it off. */
const NEVER = `angel ape baboon balls banana bean beans beaner bicho bimbo blackie boba bobo booger boob boobs booty bozo brownie bruja bubba bugger bum
  burro butt cabra caca cerdo chancho cheeks cheeky chichi chimp chino cholo chubby chucha chucho chunky churro clown coco cochino coconut cola concha cono coon
  cracker cuca cuckoo culo ding dingbat dodo donkey dope dork dumbo dummy dumpling eggplant fanny fats fatso fatty feo flaca flaco floppy freckles fruity fudge ganso
  ginger gordo goofy goose gringo guero hairy hoe homer jackass jerk joker juju kaka karen killer kong lardo loco loser lunatic mamon marica mico milf mocha moco
  moco momo mono monkey moron muffintop naco nana negrito negro nerd nut nuts nutty oink orca oreo oso pato payaso peach peaches pee pedo peewee pelon pelota pendejo
  pepe perra perro pico pig piggy pinto pipi pito polla pollo poo pooch pooh poop popo porky potato prieta puddle puerca puerco puffy puta puto queso
  rat rata rico runt sapo sausage savage shorty shrimp simba sissy skinny skunk slim smelly smokey snake snowflake spaz spicy spooky squirt stinky stupid sucio
  sucker taco tart teta tonta tonto tootsie tubby turd turkey turnip twerp ugly vaca vieja vixen wacko wasp weasel weed weenie weirdo wiener wimp witch yeti yogi zorra
  batman bluey cinderella dory elmo elsa garfield hedwig mario marvel mickey minnie moana nala nemo nutella olaf oreo pikachu pluto pokemon scooby
  shrek sonic skittles snickers snoopy sven tigger twix whiskas yoda zelda flicker speedy twilight
  amber angelica aspen aurora autumn basil brisa brook cielo clementine coral crystal dahlia daisy dawn diamond
  dotty estrella fern heather hoshi jade jasper juniper lucero melody misty nova olive opal pearl poppy
  river robin rocky ruby sage sakura umi violet willow winter yuki bella charlie luna max lola pablo rosa sofia`.split(/\s+/);

test("a few hundred names, each one word, none twice", () => {
  assert.ok(names.length >= 200 && names.length <= 500, `${names.length} names`);
  for (const n of names) assert.match(n, /^[A-Z][a-z]{1,11}$/, n);          // one word that the save (16 letters) and the server's word list both keep
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, names.length, "a name is there twice");
});
test("nothing that teases, insults or belongs to someone", () => {
  const bad = new Set(NEVER);
  assert.deepEqual(names.filter((n) => bad.has(n.toLowerCase())), []);
});
test("each name stands in quotes, where tools/export_words.py finds it", () => {
  for (const n of names) assert.ok(text.includes(`"${n}"`), n);
});
