/**
 * The word list: every word the computer can deal, and the dictionary a
 * two-player word is checked against.
 *
 * This is the stand-in list from the design doc, written for the game; where
 * the full list comes from (and under what licence) is still an open question
 * there. Each word sits in exactly one category -- if a word appears under
 * two, the first one wins.
 */
export const WORD_LIST: Readonly<Record<string, string>> = {
  Animals:
    'ant bat bear bee cat cow crab crow deer dog dove duck eagle eel elk fox frog goat goose hare hawk horse kitten koala lamb lion lizard llama mole moose mouse otter owl panda parrot penguin pigeon pony rabbit raven seal shark sheep skunk sloth snail snake spider squirrel swan tiger toad turkey turtle walrus wasp whale wolf worm yak zebra jaguar donkey kangaroo hedgehog flamingo butterfly dolphin elephant giraffe gorilla hamster lobster octopus ostrich peacock pelican rhinoceros salamander scorpion tortoise woodpecker chameleon porcupine caterpillar grasshopper crocodile alligator antelope buffalo camel cheetah coyote falcon ferret gazelle heron jackal leopard magpie monkey oyster panther puffin badger beaver bison',
  'Food and drink':
    'apple bread butter cake candy carrot cheese cherry cocoa coffee cookie corn cream egg fig grape honey jam jelly juice kale lemon lime mango melon milk nut oat olive onion orange pasta peach pear pepper pie pizza plum potato rice salad salt soup sugar tea toast tomato water yogurt waffle walnut pancake noodle muffin pickle pretzel popcorn pumpkin radish raisin sandwich spinach squash sausage biscuit broccoli cabbage cucumber avocado blueberry chocolate cinnamon lemonade marmalade meatball mushroom pineapple raspberry strawberry watermelon dumpling porridge zucchini quiche kiwi yam quince vanilla ketchup mustard veal jerky banana',
  'Around the house':
    'bath bed bench blanket book bowl box broom brush bucket candle carpet chair clock closet couch cup curtain desk door drawer fork fridge glass jar jug kettle key ladder lamp mirror mop mug oven pan pillow plate pot quilt rug shelf sink soap sofa spoon stairs stool table towel vase window bookcase cupboard doorbell dishwasher fireplace staircase wardrobe bathtub toaster blender freezer cushion hammer drill sieve teapot wok',
  'Nature and weather':
    'cloud fog frost hail ice lake leaf moss mud oak pine pond rain river rock sand sea snow storm stream sun thunder tide tree valley wave wind wood breeze canyon cliff desert forest glacier island jungle meadow mountain ocean puddle rainbow sky volcano waterfall avalanche blizzard hurricane lightning sunflower tornado dew fern bush cave hill dune maple willow acorn petal thorn twig ivy mist',
  Jobs: 'actor baker barber chef clerk coach cook dancer dentist doctor driver farmer guard judge nurse pilot poet singer tailor teacher vet waiter writer artist author banker builder butcher cashier diver editor engineer firefighter gardener janitor jeweller lawyer librarian mechanic musician painter plumber scientist sculptor surgeon carpenter architect navigator detective electrician photographer pharmacist zookeeper spy courier',
  Clothing:
    'belt boot cap cape coat dress glove gown hat jacket jeans kilt mitten pants scarf shirt shoe shorts skirt sock suit sweater tie vest apron blouse bonnet button collar hood jumper pocket robe sandal slipper sneaker tights uniform zipper bracelet necklace overalls pyjamas raincoat sunglasses waistcoat cardigan earmuffs handbag backpack veil wig sash cuff lace silk wool yarn',
  'Sports and games':
    'ball bike darts golf goal hockey judo jump kick kite race relay rugby sail serve skate ski swim tennis yoga archery badminton baseball basketball boxing canoe cricket cycling diving fencing football gymnast hurdles juggling karate marathon netball paddle puzzle racket referee rowing sailing skiing soccer sprint stadium surfing trophy umpire volleyball wrestling dice quiz team medal dart jog',
  Music:
    'band bass bell banjo cello choir chord drum duet flute guitar harp horn jazz lute lyric melody note oboe opera organ piano rhythm song tempo tuba tune verse viola violin voice whistle accordion bagpipes clarinet concert conductor cymbal harmonica keyboard orchestra saxophone symphony trombone trumpet ukulele xylophone tambourine harmonium chorus anthem ballad encore beat solo hum kazoo drumstick',
  'Travel and places':
    'airport bridge bus cab canal car castle city ferry harbour hotel lane map market motel museum park path plane port road ship shop station street taxi town tower train tram tunnel van village yacht zoo compass passport suitcase luggage highway lighthouse monument postcard skyscraper subway ticket voyage journey cottage cabin farm field fountain library palace bakery factory garage hospital jetty kiosk quay inn jeep',
  'Science and space':
    'atom cell comet crater energy galaxy gravity laser lens magnet meteor moon orbit oxygen planet rocket satellite star telescope vacuum asteroid eclipse fossil gas germ microscope molecule nebula robot spark zinc ion flask quartz beaker volt watt lava ray experiment laboratory thermometer pulley battery circuit crystal element formula spaceship universe dinosaur',
}
