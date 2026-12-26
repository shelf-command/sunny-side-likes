// The words of the tomb: its rooms, treasures, spirits and riddles. Spooky, never gory.
export const LEVELS = ["THE UPPER HALLS", "THE PAINTED HALLS", "THE DEEP"];
export const ROOMS = [[
  ["Hall of Dust", "Dust hangs in your torchlight. None of it is falling."], ["Guard's Post", "Two stone guards. You could swear one of them turned its head."],
  ["Broken Stair", "Steps climb to a wall and simply stop."], ["Offering Room", "Three thousand years later, it still smells faintly of bread."],
  ["Room of Jars", "Hundreds of clay jars. One of them is humming."], ["Sand-Filled Hall", "Sand trickles from the ceiling with a steady hiss."],
  ["Cat's Shrine", "A bronze cat watches you. It has very clean ears."], ["Painter's Workshop", "The paint on this brush is still wet."],
  ["Cracked Gallery", "Cold air breathes through a crack in the wall. In. Out."], ["Room of Reeds", "Dry reeds rustle. There is no wind down here."],
  ["Old Bakery", "The oven is warm. That can't be right."], ["Robber's Tunnel", "Somebody dug this in a hurry, and only one set of footprints goes in."],
  ["Hall of Names", "Names cover every wall. The last one is not finished."], ["Falcon Niche", "A stone falcon stares down the hall behind you."],
  ["Stone Boat Room", "A boat for sailing the sky. Its oars are wet."], ["Whispering Corner", "If you stand very still, somebody finishes your thoughts."],
], [
  ["Blue Gallery", "Painted fish swim across the walls when you look away."], ["Hall of Stars", "Gold stars cover the ceiling. One of them winks out."],
  ["Dancers' Room", "Painted dancers. There were six a moment ago. Now there are five."], ["River Room", "You hear the Nile. It is miles from here."],
  ["Hall of Twelve Gates", "Twelve painted gates, one for each hour of the night. One stands open."], ["Musicians' Room", "A harp string is still trembling."],
  ["Lotus Court", "Stone lotus flowers, closed for the night. They seem to be opening."], ["Room of Masks", "Forty masks. Every one is smiling at you."],
  ["Weaver's Room", "Miles of linen strips, rolled up and ready for somebody."], ["Chariot Room", "The chariot wheels are turning, very slowly."],
  ["Ibis Library", "Shelves of scrolls. A page turns by itself."], ["Hippo Hall", "A blue clay hippo sits in the middle of the floor. It was by the door before."],
  ["Moon Room", "Pale light, but no window."], ["Hall of Eyes", "Painted eyes. They blink one row at a time."],
  ["Perfume Room", "Sweet, heavy air. You feel sleepy. Best not to sit down."], ["Game Room", "A board game is laid out, with your move next."],
], [
  ["Crocodile Pit", "Something down there slides into the water."], ["Black Stair", "Your torchlight stops at the second step."],
  ["Silent Hall", "You clap your hands. Nothing. Not a sound."], ["Serpent's Coil", "The hallway curves, and curves, and is it getting tighter?"],
  ["Hall of Shadows", "You count your shadows. There is one too many."], ["Drowned Room", "Black water to your ankles. Ripples come toward you."],
  ["Room With No Echo", "You call hello. After a while, something says it back."], ["Cobra Gate", "Two stone cobras. Their tongues are not stone."],
  ["Pale Hall", "White walls, white floor, and one dark handprint, up near the ceiling."], ["Hall of Broken Seals", "Every seal is broken. From the inside."],
  ["Room of Knots", "Ropes, tied in a thousand knots. One is untying itself."], ["Cold Room", "You can see your breath. You can see somebody else's, too."],
  ["Crooked Passage", "The floor tilts gently toward the dark."], ["Last Lamp", "An old lamp is burning. Who lit it?"],
  ["Door of Sighs", "The door lets out a long, tired breath."], ["Gold Dust Room", "Gold dust covers the floor, with a clean spot the size of a sarcophagus."],
]];
export const SPECIAL = {
  door: ["The Entrance", "Daylight, warm and yellow. It has never looked so good."],
  sphinx: ["The Sphinx's Den", "A stone sphinx fills the room. Its eyes follow you."],
  judge: ["Hall of Judgment", "Anubis waits beside a golden scale. On one side lies a feather."],
  king: ["The Burial Chamber", "Gold. Everywhere, gold. And in the middle, a sarcophagus, with a boy's calm golden face."],
};
// Treasures by level: what it is and what it's worth. Many are things really found in King Tut's tomb.
export const LOOT = [["string of clay beads", 5, 0], ["copper bracelet", 10, 0], ["painted jar", 10, 0], ["bronze mirror", 15, 0], ["senet game board", 20, 0],
  ["silver ring", 25, 1], ["ivory comb", 30, 1], ["alabaster lamp", 35, 1], ["turquoise collar", 40, 1], ["pair of gilded sandals", 45, 1],
  ["blue lapis scarab", 60, 2], ["gold dagger", 75, 2], ["gold ostrich fan", 80, 2], ["golden cobra", 90, 2], ["jeweled chest", 100, 2]];
export const MASK = 500;
export const TOOLS = {
  sand: { n: "sandstorm scroll", s: "Cast it on somebody and they lose 8 moves.", stop: "feather" },
  scarab: { n: "scarab curse", s: "Cast it on somebody and their next day has half the moves.", stop: "lotus" },
  wrap: { n: "mummy's bandage", s: "It wraps somebody up and throws them out of the tomb until tomorrow. They drop half their treasure.", stop: "ankh" },
  feather: { n: "feather of Maat", s: "Protects you once from a sandstorm." },
  lotus: { n: "blue lotus", s: "Protects you once from a scarab curse." },
  ankh: { n: "golden ankh", s: "Protects you once from a mummy's bandage." },
  eye: { n: "Eye of Horus", s: "It shows you the hidden door to the king. It stays with nobody for more than three days." },
};
// Spirits. Each choice: what you do, the odds, what happens if it works, and if it doesn't. need/sure/odds are read by the engine.
export const SPIRITS = {
  ba: { n: "A RESTLESS BA", lv: 0, t: "A bird with a human face lands in front of you. The old Egyptians called it a ba, a soul that flies at night. It looks hungry and a little lost.",
    c: [["OFFER IT A TREASURE", 1, "It takes your {gift} gently in its beak, and leans in close to tell you something.", "", "gift"], ["STAND VERY STILL", .65, "It tilts its head, sighs, and flaps away into the dark.", "It decides you are a perch. It takes a while to leave.", "", "moves"], ["RUN", .5, "You run. It doesn't bother to follow.", "You run straight into a wall. The ba looks embarrassed for you.", "", "moves"]] },
  mummy: { n: "A MUMMY", lv: 0, t: "Linen strips slide across the floor. They pull themselves up, and up, until somebody is standing there.",
    c: [["RAISE YOUR TORCH", .8, "Dry linen and fire do not mix. It knows that. It backs away.", "Your light is too weak. It keeps coming!", "torch", "loot"], ["HIDE BEHIND A PILLAR", .6, "It shuffles right past, mumbling.", "You sneeze.", "", "loot"], ["RUN", .5, "It is three thousand years old. You win.", "It is faster than it looks!", "", "loot"]] },
  scarabs: { n: "A RIVER OF SCARABS", lv: 0, t: "The floor is moving. It is not a floor. It is beetles, thousands of them, and they are coming this way.",
    c: [["HOLD YOUR TORCH LOW", .75, "They split around your light like water around a rock.", "They swarm right over the flame!", "torch", "torch"], ["CLIMB THE WALL", .6, "You hang there until the last one is gone.", "Your grip slips. They carry you off a ways!", "", "lost"], ["STAMP YOUR FEET", .45, "They scatter, clicking angrily.", "That only makes them curious.", "", "torch"]] },
  shabti: { n: "THE LITTLE SERVANTS", lv: 1, t: "A row of clay figures, no taller than your knee. They were buried here to do the king's chores. They all turn to look at you.",
    c: [["GIVE THEM AN ORDER", .65, "They salute, scurry off, and come back carrying something shiny!", "They have had enough of orders. They tie your shoelaces together.", "find", "moves"], ["BOW POLITELY", .8, "They bow back, all at once, and let you by.", "They bow. You bow. They bow. This goes on for some time.", "", "moves"], ["TIPTOE PAST", .55, "Not one of them moves. You think.", "Tiny hands go through your pockets!", "", "loot"]] },
  cat: { n: "A MUMMIFIED CAT", lv: 1, t: "The Egyptians wrapped up their cats, too. This one has been dead for three thousand years. It is purring.",
    c: [["SCRATCH ITS EARS", .7, "It purrs like gravel, trots off, and drops something shiny at your feet!", "It nips you, then holds on for a while.", "find", "moves"], ["SAY PSPSPS", .6, "It winds around your ankles, once, and lets you by.", "Eleven more cats wake up.", "", "moves"], ["WALK AWAY", .55, "It was going to ignore you anyway.", "It follows you, batting at your flame.", "", "torch"]] },
  shadow: { n: "SOMEBODY'S SHADOW", lv: 1, t: "A shadow slides along the wall. There is nobody there to cast it. It stops when you stop.",
    c: [["FACE IT", .6, "You stare. It stares. Then it bows and melts into the wall.", "It reaches out and pinches your flame.", "", "torch"], ["PUT OUT YOUR TORCH", 1, "No light, no shadow. You wait in the dark, then light your torch again. It costs you some oil.", "", "dim"], ["BACK AWAY", .55, "It does not follow.", "You back into a hallway you have never seen before.", "", "lost"]] },
  apep: { n: "APEP, THE GREAT SERPENT", lv: 2, t: "The wall uncoils. It is Apep, who tries every night to swallow the sun. Your torch looks like a very small sun.",
    c: [["HIDE YOUR LIGHT", .7, "In the dark, it slides past you for what feels like an hour.", "It smelled the smoke. It takes a bite of your light.", "", "torch"], ["SHOUT AT IT", .5, "Priests used to do this every day, and it still works! It slithers off.", "It enjoys the noise. It circles you twice, slowly.", "", "moves"], ["RUN", .45, "You squeeze through a gap it can't fit through.", "You run and run. When you stop, nothing looks familiar.", "", "lost"]] },
  guards: { n: "THE KING'S MUMMIES", lv: 2, t: "Two tall mummies step out of the walls, one on each side. They have guarded this hallway for three thousand years. You are the first thing that has happened.",
    c: [["RAISE YOUR TORCH", .7, "They shuffle back from the flame, step into the walls, and are gone.", "Your light is too weak. They keep coming!", "torch", "loot"], ["SALUTE", .6, "They salute back, very slowly, and let you pass.", "Wrong salute. Very wrong.", "", "loot"], ["RUN BETWEEN THEM", .45, "They reach for you and bump heads with a soft thud.", "Long linen arms sweep you up and carry you off!", "", "lost"]] },
  ammit: { n: "AMMIT, THE DEVOURER", lv: 2, t: "Part crocodile, part lion, part hippo. Ammit eats only hearts that are heavy with guilt. It sniffs yours.",
    c: [["LET IT SNIFF", 1, "Your heart is light. It loses interest, yawns, and wanders off.", "It smells every curse you ever cast. It growls, and you drop something as you back away.", "heart", "loot"], ["TOSS IT A TREASURE", 1, "It swallows your {gift} whole, burps, and lies down for a nap.", "", "toss"], ["RUN", .4, "Hippo legs. It gives up at the corner.", "Lion legs. It catches you, sits on you for a while, and leaves.", "", "moves"]] },
};
// The first answer is the right one. They are shuffled before anybody sees them.
export const RIDDLES = [
  ["What walks on four legs in the morning, two at noon and three in the evening?", "A person", "A camel", "A table"], ["The more you take, the more you leave behind. What are they?", "Footsteps", "Coins", "Years"],
  ["What can fill a whole room but takes up no space?", "Light", "Sand", "Gold"], ["What belongs to you, but other people use it more than you do?", "Your name", "Your boat", "Your hat"],
  ["I have cities but no houses, and rivers but no water. What am I?", "A map", "A desert", "A dream"], ["What gets wetter the more it dries?", "A towel", "A river", "The sun"],
  ["Which river turned the desert green?", "The Nile", "The Ohio", "The Amazon"], ["What did scribes write on, made from river plants?", "Papyrus", "Silk", "Clay"],
  ["The goddess Bastet looked like which animal?", "A cat", "A cow", "A frog"], ["Whose team found King Tut's tomb in 1922?", "Howard Carter", "Napoleon", "Sherlock Holmes"],
  ["About how old was Tut when he became king?", "9", "29", "49"], ["Which stone helped people read hieroglyphs again?", "The Rosetta Stone", "The Blarney Stone", "Plymouth Rock"],
  ["Anubis weighs your heart against what?", "A feather", "A brick", "An apple"], ["Which beetle stood for the rising sun?", "The scarab", "The ladybug", "The firefly"],
  ["Horus has the head of which bird?", "A falcon", "A duck", "An owl"], ["Where is King Tut's real tomb?", "Valley of the Kings", "Inside the Sphinx", "Rome"],
];
export const ROBOTS = ["PROFESSOR PIP", "LADY LANTERN", "COLONEL CRUMB", "MISS MARBLE", "OLD MAPS"];
