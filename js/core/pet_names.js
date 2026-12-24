/* The names a child can give a pet (D104: picked from this list, never typed). Fetched only when the name card opens.
   For every culture and age. Rules, checked by tests/pet_names.test.mjs: one word of 2 to 12 letters, no word twice, nothing on the
   list of words that tease, insult or make a joke in English or Spanish, no brand or character, and no common first name (it could be a classmate).
   Each name is written as a word of its own in quotes, so that tools/export_words.py finds it: the server keeps only words it knows. */
(function (SD) {
  "use strict";
  SD.PET_NAMES = [
    // snow, sky and weather
    "Blizzard", "Breeze", "Chilly", "Cloud", "Comet", "Cosmo", "Drizzle", "Eclipse", "Flurry", "Fog", "Frost", "Frosty", "Galaxy",
    "Glacier", "Icicle", "Icy", "Igloo", "Lightning", "Meteor", "Moonbeam", "Moonlight", "Nebula", "Nimbus", "Orbit", "Polar", "Rainbow",
    "Raindrop", "Rainy", "Rocket", "Skylark", "Sleet", "Slushy", "Snowball", "Snowdrop", "Snowy", "Starlight", "Starry", "Storm", "Stormy",
    "Sunbeam", "Sunny", "Sunrise", "Sunset", "Thunder", "Tundra", "Twinkle", "Whirlwind", "Windy", "Zephyr",
    // plants, places and stones
    "Acorn", "Agate", "Amethyst", "Bamboo", "Birch", "Blossom", "Bluebell", "Boulder", "Bramble", "Buttercup", "Canyon", "Cedar", "Clover",
    "Cypress", "Daffodil", "Dandelion", "Emerald", "Evergreen", "Fjord", "Forest", "Garnet", "Granite", "Harbor", "Hazelnut", "Indigo",
    "Island", "Lagoon", "Lavender", "Lilac", "Lotus", "Magnolia", "Maple", "Marble", "Marigold", "Meadow", "Mossy", "Mountain", "Ocean",
    "Onyx", "Orchid", "Pebble", "Petal", "Pinecone", "Prairie", "Quartz", "Redwood", "Sapphire", "Sequoia", "Silver", "Spruce", "Sunflower",
    "Thistle", "Topaz", "Tulip", "Turquoise", "Valley", "Zinnia",
    // good things to eat
    "Almond", "Apple", "Apricot", "Avocado", "Berry", "Biscuit", "Blueberry", "Butternut", "Butterscotch", "Caramel", "Cardamom", "Cashew",
    "Chai", "Chestnut", "Cinnamon", "Cobbler", "Cocoa", "Cookie", "Cranberry", "Crumpet", "Cupcake", "Custard", "Dolma", "Falafel",
    "Gelato", "Gingersnap", "Granola", "Guava", "Halva", "Honey", "Honeycomb", "Huckleberry", "Hummus", "Kiwi", "Lemon", "Lentil", "Lychee",
    "Macaroni", "Macaroon", "Mango", "Marshmallow", "Matcha", "Melon", "Mochi", "Muffin", "Nectarine", "Noodle", "Nougat", "Nutmeg",
    "Oatmeal", "Paneer", "Pancake", "Paprika", "Parsley", "Pecan", "Pepper", "Pickles", "Pistachio", "Plum", "Popcorn", "Praline",
    "Pretzel", "Pudding", "Pumpkin", "Quinoa", "Radish", "Ramen", "Raspberry", "Ravioli", "Saffron", "Sesame", "Sorbet", "Strudel",
    "Sundae", "Tahini", "Tamale", "Tangerine", "Tapioca", "Toffee", "Tofu", "Truffle", "Udon", "Vanilla", "Waffles", "Walnut", "Wasabi",
    // how a pet looks, sounds and moves
    "Bandit", "Beep", "Blinky", "Bluebird", "Boop", "Boots", "Bouncer", "Bouncy", "Bubbles", "Buddy", "Bumble", "Button", "Buttons", "Buzz",
    "Captain", "Chirpy", "Cozy", "Cricket", "Cuddles", "Dapple", "Dash", "Dazzle", "Dizzy", "Doodle", "Echo", "Explorer", "Feather",
    "Fidget", "Firefly", "Flip", "Fluffy", "Fuzzy", "Gadget", "Giggles", "Gizmo", "Glimmer", "Glitter", "Happy", "Hopper", "Hopscotch",
    "Jazz", "Jellybean", "Jigsaw", "Jingle", "Jolly", "Jumper", "Ladybug", "Lucky", "Merry", "Mittens", "Mystery", "Nibbles", "Patches",
    "Pixel", "Pockets", "Pogo", "Puzzle", "Quill", "Racer", "Ranger", "Rascal", "Ribbon", "Riddle", "Ripple", "Scooter", "Scout", "Shadow",
    "Shimmer", "Skipper", "Sleepy", "Smiley", "Socks", "Sparkle", "Speckles", "Spinner", "Sprinkles", "Sprout", "Starfish", "Swift",
    "Tiger", "Toasty", "Tumble", "Velvet", "Whiskers", "Whistle", "Ziggy", "Zigzag", "Zippy", "Zoomer",
    // words from many languages
    "Amigo", "Aloha", "Bonito", "Canela", "Chispa", "Cometa", "Copito", "Galleta", "Kumo", "Nieve", "Nube", "Osito", "Pluma", "Rayo",
    "Trueno", "Tesoro", "Ukulele"
  ].sort();
})(window.SD);
