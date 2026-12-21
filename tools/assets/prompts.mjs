// Prompts for every generated asset. Concept images are made with MOSS-Image, then turned
// into meshes with Pixal3D / TRELLIS.2 (see model.mjs).

export const NEGATIVE = 'nsfw, worst quality, bad anatomy, watermark, jpeg artifact, text, logo, signature, photo, realistic human';

// Shared wording: one character, neutral pose that can be rigged, flat light so that no
// shadows get baked into the texture, and a magenta scarf that the game recolours per team.
const STYLE = 'Stylized 3D game character model, hand-painted textures, chunky heroic proportions with a big head, big hands and sturdy short legs, in the art style of Warcraft 3 Reforged, Battlerite and Dota 2. Clean readable shapes, rich saturated colours, soft painterly shading.';
const POSE = 'Full body, front view, standing upright and perfectly symmetrical in an A-pose: both arms held straight and stretched out diagonally away from the body, hands open and empty, legs apart with a clear gap between them. The whole character is visible from the top of the head to the feet, centred with empty space around it.';
const POSE_WINGS = 'Full body, front view, standing upright and perfectly symmetrical in an A-pose: both wings held straight and stretched out diagonally away from the body like arms, legs apart with a clear gap between them. The whole character is visible from the top of the head to the feet, centred with empty space around it.';
const POSE_NOLEGS = 'Full body, front view, standing upright and perfectly symmetrical in an A-pose: both arms held straight and stretched out diagonally away from the body, hands open and empty. The whole character is visible from the top of the hat to the ground, centred with empty space around it.';
const SCARF = 'Around the neck a short, tightly knotted scarf in pure vivid magenta (#ff00ff).';
const STAGE = 'Plain flat light grey studio background, even soft diffuse lighting from all sides, no cast shadows, no ground, no props, no weapons, no text.';
const hero = (who, pose = POSE) => `${STYLE} ${who} ${SCARF} ${pose} ${STAGE}`;

// Scenery and objects. Seen from a little above so that the mesh generator gets the top right.
const PROP = 'Stylized 3D game environment asset, hand-painted textures, in the art style of Warcraft 3 Reforged and the snowy zones of World of Warcraft. Clean readable shapes, rich colours, soft painterly shading.';
const PROP_STAGE = 'One single object, complete and centred with empty space around it, seen in a three-quarter view from slightly above. Plain flat light grey studio background, even soft diffuse lighting from all sides, no cast shadows, no ground plane, no text.';
const FRONT_STAGE = 'One single object, complete and centred with empty space around it, seen straight from the front and slightly from above so that its long side runs left to right. Plain flat light grey studio background, even soft diffuse lighting from all sides, no cast shadows, no ground plane, no text.';
const prop = (what, stage = PROP_STAGE) => `${PROP} ${what} ${stage}`;
const TEAMCOL = 'pure vivid magenta (#ff00ff)';

export const props = {
  // trees must survive being cut down to a few thousand triangles: chunky solid tiers, no thin twigs
  tree_a: prop('A chunky cartoon pine tree: five thick solid rounded tiers of dark green foliage stacked like a tiered cake and getting smaller towards a pointed top, every tier covered by a thick smooth blanket of white snow, a short thick brown trunk. Simple solid bulky shapes, no thin branches, no single needles, no gaps.'),
  tree_b: prop('A chunky cartoon fir tree, tall and slim: six thick solid cone-shaped tiers of blue-green foliage stacked on each other, a slightly bent pointed top, smooth white snow lying on every tier, a short thick trunk. Simple solid bulky shapes, no thin branches, no single needles, no gaps.'),
  tree_c: prop('A short fat chunky cartoon spruce tree almost buried in snow: three thick solid rounded tiers of dark green foliage under heavy smooth pillows of white snow, a few fat icicles, a very short thick trunk. Simple solid bulky shapes, no thin branches, no single needles, no gaps.'),
  rock_a: prop('A large rounded grey granite boulder with patches of green moss, a thick cap of snow on top and icicles hanging on one side.'),
  rock_b: prop('A cluster of three jagged blue-grey boulders half buried in a snow drift, snow on their tops.'),
  tower: prop(`A stout round fortress watchtower built from big blocks of packed snow and pale blue ice bricks, with a pointed conical roof of wooden shingles covered in snow, a small arrow-slit window and a long cloth banner in ${TEAMCOL} hanging down the wall.`),
  fortwall: prop('A long straight defensive wall section built from big blocks of packed snow and pale blue ice bricks, reinforced with dark wooden logs, with a row of pointed wooden palisade stakes along the top. Low, thick and very long, like a rampart.', FRONT_STAGE),
  barricade: prop('A low thick barricade wall: a long solid bank of packed snow blocks and round snow-covered sandbags stacked two rows high, held together by a few short thick wooden posts and one horizontal log. Bulky, solid and smooth, no thin spikes.', FRONT_STAGE),
  logs: prop('A neat pile of cut firewood logs stacked in a pyramid, the bark dark brown, the cut ends pale, a layer of fresh snow on top.', FRONT_STAGE),
  snowwall: prop('A thick straight wall section made of freshly packed rough snow blocks, slightly uneven, with small icicles and loose snow on top. Low and long.', FRONT_STAGE),
  igloo: prop('A cosy igloo built from blocks of ice and snow with a short entrance tunnel, warm orange light glowing inside the doorway and a tiny smoking chimney.'),
  lantern: prop('A sturdy wooden lamp post with a wrought-iron lantern glowing warm orange, a cap of snow on top and a red ribbon tied around the post.'),
  flag: prop(`A tall wooden flagpole planted in a small heap of snow, flying a large swallow-tailed pennant banner in ${TEAMCOL} with a white snowflake emblem.`),
  cocoa: prop('A big red enamel mug of hot cocoa topped with whipped cream, marshmallows and a red-and-white candy cane.'),
  gift: prop('A wrapped Christmas present: a cube-shaped box in red wrapping paper with small white snowflakes, a golden ribbon and a big golden bow on top.'),
  snowman: prop(`A small classic snowman made of two snowballs with a grumpy coal face, a carrot nose, thin twig arms, an upside-down tin bucket as a hat and a scarf in ${TEAMCOL}.`),
  cannon: prop(`A small snow cannon turret: a short fat wooden barrel cannon with bronze rings mounted on a round mound of packed snow, with a painted band in ${TEAMCOL} around the barrel.`),
  campfire: prop('A campfire: a ring of grey stones with crossed logs and glowing embers, a small copper kettle hanging from a wooden tripod above it.'),
  fan_bunny: prop(`A small cute chubby snow bunny spectator cheering with both arms thrown up in the air, wearing a knitted bobble hat and a scarf in ${TEAMCOL}. Full body, front view.`),
  fan_penguin: prop(`A small cute chubby baby penguin spectator cheering with both flippers thrown up in the air, wearing ear muffs and a scarf in ${TEAMCOL}. Full body, front view.`),
  fan_bear: prop(`A small cute chubby polar bear cub spectator cheering with both arms thrown up in the air, wearing a scarf in ${TEAMCOL} and holding nothing. Full body, front view.`),
  xmastree: prop('A big festive Christmas tree: a full green fir decorated with a golden star on top, red and gold baubles, strings of warm fairy lights and snow on the branches.'),
  cliff_a: prop('A tall jagged rocky cliff outcrop of dark blue-grey stone, steep faces, covered with thick snow on every ledge and on the top.'),
  cliff_b: prop('A broad snowy mountain ridge rock formation with several pointed peaks, dark stone showing through thick snow.'),
  crates: prop('A stack of wooden supply crates and two barrels bound with rope, covered with a layer of snow, a red blanket draped over one crate.'),
  sled: prop('A wooden dog sled with curved runners, loaded with fur bundles and a wrapped sack, snow dusted on top.'),
  crystals: prop('A cluster of tall jagged translucent pale-blue ice crystals growing out of a small snow mound.'),
  stand: prop('A short section of rustic wooden spectator bleachers with three stepped rows of plank benches, snow on the edges and a string of small colourful pennants along the top rail.', FRONT_STAGE),
};

export const heroes = {
  pip: hero('Pip the penguin: a small plump penguin scout with a black back and head, a white belly and face, a bright orange beak and big orange webbed feet. Wears a brown leather aviator cap with brass goggles pushed up on the forehead and a small leather belt with a pouch. Short thick flipper wings instead of arms.', POSE_WINGS),
  bruno: hero('Bruno the yeti: a huge hulking yeti with thick shaggy white fur, a bare blue-grey face, hands and feet, two short curved horns, a heavy brow and a friendly underbite with two small fangs, enormous forearms and fists, broad shoulders. Wears a wide brown leather belt with a big bronze buckle and bronze studded leather bracers.'),
  fenna: hero('Fenna the arctic fox: a slim agile arctic fox rogue with snow-white fur, large pointed ears with dark tips, amber eyes and a very big fluffy tail. Wears a dark teal leather vest with silver clasps, fingerless leather gloves, a belt with a small pouch, wrapped shin bandages and light boots.'),
  knut: hero('Knut the snowman: a living snowman mage built from three stacked round snowballs, coal eyes and a wide friendly coal smile, a long carrot nose, a tall dark-blue top hat with a holly sprig, three big coal buttons on the chest, arms made of thick wooden branches that end in big red knitted mittens. No legs: the lowest and biggest snowball is the base.', POSE_NOLEGS),
  greta: hero('Greta the reindeer: a kind female reindeer healer with warm brown fur, a cream-coloured chest and muzzle, a red nose and large antlers hung with small golden bells and red ribbons. Wears a forest-green wool tunic with white fur trim and gold embroidery, a brown leather satchel on the hip and has dark hooves for feet.'),
  hoot: hero('Hoot the snow owl: a small round fluffy snowy owl bombardier with white feathers with dark speckles, huge yellow eyes and a small hooked beak. Wears a brown leather bomber cap with fur ear flaps and round flight goggles on the forehead and a leather bandolier across the chest. Short stubby rounded wings instead of arms, no longer than the body is wide, yellow bird feet with talons.', POSE_WINGS),
  bertha: hero('Bertha the walrus: a massive burly female walrus brawler with wrinkled brown-grey skin, two long ivory tusks, bristly whiskers and small kind eyes, very thick arms with big mitten-like hands. Wears a yellow fisherman rain hat, a heavy navy-blue fisherman coat with brass buttons, a thick rope belt and big dark rubber boots.'),
  hazel: hero('Hazel the snow hare: a nimble snow hare ranger with white fur, very long upright ears with black tips, a pink nose and big strong feet. Wears an olive-green ranger vest, a brown leather bandolier across the chest, brown leather gloves and round goggles pushed up on the forehead.'),
  mika: hero('Mika the husky: an anthropomorphic husky dog pack leader, grey and white fur with a white face mask, bright blue eyes, pointed ears, a bushy curled tail. Wears a sturdy brown leather sled harness with brass buckles over the chest, fur-trimmed boots and leather bracers.'),
  bucky: hero('Bucky the beaver: a short stocky beaver engineer with rich brown fur, round cheeks, two big white buck teeth and a large flat scaly paddle tail. Wears an orange hard hat with a lamp, welding goggles on the forehead, blue denim dungarees with tool pockets and a leather tool belt.'),
  lumi: hero('Lumi the lynx: a sleek lynx stalker with pale grey fur with dark spots, long black ear tufts, fluffy cheek ruffs, piercing green eyes and a short bobbed tail. Wears a short white fur shoulder mantle, dark leather wraps on the forearms and shins and a belt with small pouches.'),
  sunny: hero('Sunny the seal: a cheerful chubby harp seal pup guardian with silvery-white fur, big dark eyes, a black nose and long whiskers, standing upright on two short legs with flipper feet, with flipper hands. Wears a blue and white sailor collar, a small white sailor cap and a bright orange life ring around the waist.'),
};
