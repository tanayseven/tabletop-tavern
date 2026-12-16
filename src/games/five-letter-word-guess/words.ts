/**
 * The word lists. Answers are common five-letter English words with no capital
 * letter, hyphen or apostrophe; the guess list is every answer plus other real
 * words a player might reasonably try -- plurals and past tenses among them,
 * which are fair guesses but never answers.
 *
 * Written for this app rather than taken from a published list: where the full
 * lists should come from, and under what licence, is still an open question in
 * the design doc. Kept in its own module so the lists ride in the game's lazy
 * chunk and the menu never pays for them.
 */

const ANSWER_TEXT = `
  about above actor adult after again agent agree ahead alarm album alert
  alike alive allow alone along alter among anger angle angry apart apple
  apply arena argue arise aside audio avoid award aware badly baker basic
  beach begin below bench birth black blade blame blank blast blend bless
  blind block blood board boost booth bound brain brand bread break brick
  bride brief bring broad brown brush build buyer cabin cable candy cargo
  carry catch cause chain chair chalk charm chart chase cheap check chest
  chief child civil claim class clean clear clerk click climb clock close
  cloud coach coast count court cover craft crane crash cream crime cross
  crowd crown curve cycle daily dance death delay depth dirty doubt dozen
  draft drama dream dress drink drive eager early earth eight elect empty
  enemy enjoy enter entry equal error event every exact exist extra faith
  false fault feast field fifth fifty fight final first flame flash fleet
  floor fluid focus force forty found frame fresh front frost fruit funny
  giant given glass globe glove grace grade grain grand grant grape grass
  great green greet group guard guess guest guide habit happy heart heavy
  honey horse hotel house human humor ideal image index inner input issue
  ivory joint judge juice knife label large laser later laugh layer learn
  least leave legal lemon level lever light limit local lodge logic loose
  lower loyal lucky lunch magic major maker march match mayor medal metal
  meter minor model money month moral motor mount mouse mouth movie music
  nerve never night noble noise north novel nurse ocean offer often olive
  onion order other outer owner paint panel paper party peace pearl penny
  phase phone photo piano piece pilot pitch place plain plane plant plate
  point pound power press price pride prime print prize proof proud prove
  queen quick quiet quite radio raise range rapid ratio reach ready refer
  relax reply rider ridge right rival river robin rough round route royal
  rural salad scale scene scope score sense serve seven shade shake shape
  share sharp sheep sheet shelf shell shift shine shirt shock shore short
  sight silly skill sleep slice slide small smart smile smoke snake solid
  solve sorry sound south space spare speak speed spend spice spine split
  spoke sport staff stage stair stake stand start state steam steel stick
  still stock stone store storm story stove strip study style sugar sunny
  sweet swing table taste teach thank theme thick thing think third three
  throw tiger tight timer tired title toast today token topic total touch
  tough tower track trade trail train treat trend trial tribe trick truck
  truly trust truth twice uncle under union unity until upper upset urban
  usual valid value video visit vital voice waste watch water wheel while
  white whole woman world worry worth write wrong young youth
`

const GUESS_ONLY_TEXT = `
  aback abbey abide abode ached acted added adieu adopt adore aging aided
  aimed aired aisle algae alien align alley alloy aloft aloud alpha altar
  amaze amber amend amino ample amuse angel anime ankle annex annoy apron
  arbor ardor armed armor aroma arrow ascot ashen ashes asked asset atlas
  atoms attic audit avert awake awful axiom bacon badge bagel baked bakes
  balls bands banks barge barks barns based bases basin batch bathe baton
  beads beams beans beard bears beast beats beefy began begun being bells
  belly belts bends berry berth bible bikes bills binds bingo birch birds
  bison bites bland blare blaze bleak bleed blink bliss bloom blown blues
  bluff blunt blurt blush boast boats boils bolts bombs bonds bones bonus
  books bored borne bosom bossy botch bough bowls boxer boxes brace braid
  brake brass brave bravo brawl breed bribe brine brisk broke brook broom
  broth brows brute buddy buggy bugle bulbs bulge bulky bulls bumpy bunch
  bunny burns burnt burst bushy cacao cakes calls camel camps canal canny
  canoe caper cards carol carts carve cases caste cater cease cedar cells
  chant chaos cheek cheer chess chewy chick chili chime chips chirp choir
  choke chord chore chose chunk churn cider cigar cinch cited cites civic
  clamp clang clank clash clasp claws cliff clips cloak clove clown clubs
  clues coals coats cobra cocoa coded codes coils coins colds color comet
  comic cooks cools copes coral cords corny costs couch cough could crabs
  cramp crank crate crave crawl craze crazy creak creek creep crest cried
  cries crisp crook crops crude cruel crumb crush crust cubes cubic cumin
  cured cures curly curry dairy daisy dandy dared dares darts dated dates
  deals dealt debit debut decal decay decks decoy deeds delta demon denim
  dense depot derby devil diary digit dimly diner dingy disco disks ditch
  diver dizzy docks dodge dodgy dogma doing dolls dolly donor doors doses
  dough dowel dozed drain drank drawn draws dread dried dries drift drill
  drone droop drops drown drums drunk dryer ducks dummy dumps dunes dusty
  dwarf dwell dying eagle easel eaten eater ebony edged edges eerie elbow
  elder elite elves email ember enact ended endow ensue epoch equip erase
  erode essay ethic evade evict evoke excel exert exile expel fable faced
  faces facts faded fades fails faint fairs fairy fakes falls famed fancy
  fangs farce fared farms fatal fatty favor fears feeds feels fence ferns
  ferry fetch fever fewer fiber fiery filed files fills films filth finch
  finds fined fines fired fires firms fishy fists fixed fixes fizzy flags
  flair flaky flank flaps flare flask flats flaws fleas flesh flick flies
  fling flint flips flirt float flock flood flora flour flown flows fluff
  fluke flung flush flute foams foamy foggy folds folks folly fonts foods
  fools forge fours foxes foyer frail freed fried fries frisk frogs fudge
  fumes fungi furry fused fuses fussy fuzzy gains gales gamer games gangs
  gases gated gates gauge gauze gavel gazed gears gecko geese genre ghost
  giddy gifts gills girls gives gizmo glade glare glaze gleam glide glint
  gloom glory gloss gnome goals goats going golfs gooey goofy goose gorge
  gourd gowns grabs graft grams graph grasp grate grave gravy graze greed
  grief grill grime grimy grind grins gripe grips grits groan groom gross
  grove growl grown grows gruff grunt guilt guise gulls gummy gusto gusty
  gutsy hairs hairy halls halts hands handy hangs hardy harsh hasty hated
  hates hauls haunt haven havoc hawks hazel heads heals heaps hears heats
  hedge hefty heirs helix hello helps hence herbs herds heron hides highs
  hiked hiker hikes hills hinge hints hippo hired hires hitch hoard hobby
  holds holes holly homes honor hooks hoped hopes horns hosts hound hours
  hover humid hunch hunts hurry hurts husky hyena icing icons idiom idols
  igloo imply inbox incur infer inlay inlet irate irons irony itchy items
  jacks jaded jails jeans jeeps jelly jerks jests jetty jewel joker jokes
  jolly jolts joust juicy jumbo jumps jumpy karma kayak kebab keeps kicks
  kills kinds kings kiosk kites kitty knack knead kneel knees knelt knobs
  knock knots known knows koala labor laced laces lacks laden ladle lager
  lakes lamps lance lanes lapse lasso lasts latch latte lawns leads leafy
  leaks leans leaps leapt lease leash leech lefty lends liars libel liked
  likes lilac limbs limes limps lined linen liner lines lingo links lions
  lists liter lived liver lives llama loads loans lobby locks lofty loner
  looks loops lords lorry loser loses lotus lousy loved lover loves lowly
  lucid lumps lumpy lunar lungs lurch lured lurks lying lyric macho madam
  maids mails maize malls mango mania manic manly manor maple marks marry
  marsh masks mason mates maths meals means meant meats meaty melon melts
  memos mends mercy merge merit merry messy midst might miles mills mimic
  mince minds mined miner mines minty minus mirth mixed mixer mixes moans
  mocha moist molar molds moldy moles moody moons moose moped mossy moths
  motif motto mound mourn moved mover moves mower mucky muddy mulch mummy
  munch mural mushy myths nacho nails naive named names nanny nasal nasty
  naval navel needs needy neigh nerdy nests newer newly nicer niche nifty
  ninja ninth nodes noisy nomad notch notes nouns nudge nutty nylon oaken
  oasis oaths obeys occur oddly odors oiled older omits opens opera opted
  optic orbit organ otter ought ounce ovens overt owing owned oxide pacts
  paged pager pages pails pains pairs palms panda panic pansy pants parch
  parks parse parts pasta paste pasty patch pause paved paves pawns peach
  peaks pears pecan pedal peels peers penal pence perch perky pesky pests
  petal petty phony picks picky piers piety piled piles pills pinch pinky
  pints pious piper pipes pivot pixel pizza plaid plank plans plays plaza
  plead pleat plied plots ploys plugs plumb plume plump plums plunk plush
  poems poets poker polar poles polka polls ponds pools poppy porch pores
  ports posed poser poses posts pouch pours prank prawn prays preen pried
  pries prior prism privy probe prone prong props prose prowl proxy prude
  prune puffs puffy pulls pulse pumps punch pupil puppy purge purse pushy
  putty quack quail qualm quark quart query quest queue quill quilt quips
  quirk quits quota quote racer races racks radar rafts rails rainy rally
  ranch rants rated rates raven reads realm rebel reign reins relay remit
  renew rents repay reset resin rests retro revel rhino rhyme rides rifle
  rifts rigid rigor rings rinse riots ripen risen rises risky rites roads
  roams roast robes robot rocks rocky rodeo rogue roles rolls roofs rooms
  roomy roost roots ropes roses rotor rouge rowdy rower ruins ruled ruler
  rules rumor rungs runny rusts rusty sable sadly safer sails saint salon
  salsa salty sands sandy satin sauce saucy sauna saved saver saves savor
  savvy scald scalp scaly scamp scant scare scarf scary scoff scold scone
  scoop scorn scour scout scrap screw scrub seals seams seats sedan seeds
  seize sells sends serum setup sewer shack shaft shaky shall shame shark
  shave shawl shear sheds shins shiny ships shoes shone shook shoot shops
  shout shove shown shows showy shred shrub shrug shunt sided sides siege
  sighs signs silks silky sinks sinus sixth sixty sized sizes skate skids
  skied skier skies skimp skins skirt skull skunk slabs slack slain slams
  slang slant slaps slash slate sleds sleek sleet slept slick slime slimy
  sling slips slope sloth slots slows slump slung slurp slush smack smash
  smear smell smelt smirk smith smock snack snail snaps snare snarl sneak
  sneer sniff snipe snoop snore snort snout snowy soaks soapy soars sober
  socks sofas soggy soils solar soles solos songs sonic sooty sorts souls
  soups spade spans spark spawn spear specs spell spelt spent spied spies
  spike spiky spill spilt spins spite splat spoil spoof spook spool spoon
  spore spots spout spray spree sprig spurs squad squat squid stack stain
  stale stalk stall stamp stank stark stars stash stats stays steak steal
  steep stems steps stern stiff stilt sting stink stint stirs stoic stole
  stomp stood stool stoop stops stork stout strap straw stray strut stuck
  studs stuff stump stung stunk stunt suite sulky super surer surge surly
  sushi swamp swans swaps swarm swear sweat swell swept swift swims swine
  swipe swirl swoop sword sworn swung syrup tabby tacky tacos taffy tails
  taint taken takes tales talks tally talon tamed tamer tango tanks tapes
  tapir tardy tarot tarts tasks tasty taunt teams tears teary tease teddy
  teeth tells tempo tempt tends tenor tense tenth tents terms tests texts
  theft their there these thief thigh thorn those threw thumb thump thyme
  tidal tides tiers tiles tilts timed times timid tipsy titan toads tolls
  tombs tones tongs tonic tools tooth topaz torch torso totem tours towel
  towns toxic toxin toyed trace trait tramp traps trash trawl trays tread
  trees treks trims trips trite troll troop trots trout truce trunk tubes
  tucks tulip tumor tunas tuned tuner tunes tunic turbo turns tusks tutor
  twang tweak tweet twigs twine twins twirl twist tying typed types udder
  ulcer ultra unfit unify unite units unlit unset untie unzip usage users
  usher using utter vague valet valve vapor vases vault veils veins venom
  venue verbs verge verse vests vibes views vigor villa vines vinyl viola
  viper virus visor vista vivid vocal vodka vogue voter votes vouch vowed
  vowel wacky waded wafer wager wages wagon waist waits waive wakes walks
  walls waltz wands wants wards wares warms warns warps wasps waved waves
  waxed weary weave wedge weeds weedy weeks weeps weigh weird wells whack
  whale wheat where which whiff whims whine whiny whips whirl whisk whose
  widen widow width wield wilds wills windy wines wings winks wiped wiper
  wipes wired wires wiser witty wives woken women woods woody woozy words
  wordy works worms worse worst would wound woven wraps wrath wreck wrist
  yacht yards yarns yawns years yeast yells yelps yield yolks zebra zeros
  zesty zones
`

function words(text: string): string[] {
  return text.trim().split(/\s+/)
}

/** Every possible answer, in alphabetical order. */
export const ANSWERS: readonly string[] = words(ANSWER_TEXT)

/** Words that may be guessed but are never answers. */
export const GUESS_ONLY: readonly string[] = words(GUESS_ONLY_TEXT)

const GUESSES: ReadonlySet<string> = new Set([...ANSWERS, ...GUESS_ONLY])

/** Whether `word` (lower case) may be played as a guess. */
export function isGuessWord(word: string): boolean {
  return GUESSES.has(word)
}

/** How many words the guess list holds, answers included. */
export const GUESS_COUNT = GUESSES.size
