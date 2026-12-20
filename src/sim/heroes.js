// Hero and ability data. All times are in ticks (60 per second), distances in arena units.
// The behaviour behind each ability id lives in world.js.

export const S = 60; // ticks per second

export const BASIC = {
  id: 'snow', name: 'Snowball',
  windup: 5,          // frames between release and the ball leaving the hand
  cd: 24,             // frames until the next one can be started
  chargeMax: 54,      // frames to a fully packed ball
  chargeHold: 110,    // a packed ball is thrown automatically after this long
  tapBelow: 9,        // releasing earlier than this throws a plain tap
  moveMult: 0.7,      // walking speed while packing
  dmg: [9, 26], r: [0.28, 0.5], speed: [17, 15], range: [12, 14], push: [1, 3], kb: [0, 3],
  desc: 'Tap to toss a quick snowball. Hold to pack a bigger one: more damage, bigger hitbox, more push on the big ball.',
};

export const PROJ = {
  skipper: { r: 0.3, speed: 19, range: 34, dmg: 14, bounces: 3, bounceDmg: 6, push: 0.7 },
  boulder: { r: 0.6, speed: 8.5, range: 17, full: 9, dmg: 16, dmgMax: 34, grow: 0.8, rMax: 1.35, pierce: 99, push: 2.4, pushMax: 5.2, kb: 5.5 },
  icicle: { r: 0.18, speed: 30, range: 21, dmg: 30, pierce: 1, pierceMult: 0.6, slow: [0.7, 90], push: 0.8 },
  freeze: { r: 0.42, speed: 15, range: 13, dmg: 14, freeze: 78, ballFreeze: 150, push: 0 },
  jingle: { r: 0.45, speed: 16, range: 13, dmg: 14, heal: 26, slow: [0.75, 120], haste: [1.2, 120], push: 1 },
  bomb: { r: 0.4, lob: 45, aoe: 2.4, dmg: 22, dmgEdge: 11, slow: [0.65, 90], push: 2.2, minRange: 3.5, maxRange: 15 },
  hook: { r: 0.36, speed: 20, range: 11, dmg: 18, slow: [0.6, 70], pullBall: 4.2, push: 0 },
  pellet: { r: 0.22, speed: 18, range: 9.5, dmg: 7.2, push: 0.42 },
  drift: { r: 0.4, speed: 15, range: 11, dmg: 12, zoneR: 2.3, zoneLife: 210, zoneSlow: 0.55, push: 1 },
  sap: { r: 0.36, speed: 17, range: 12, dmg: 12, root: 66, push: 1 },
  curve: { r: 0.36, speed: 16.5, range: 9.5, dmg: 15, pierce: 99, push: 0.9 },
  splash: { r: 0.4, speed: 15, range: 11, dmg: 14, aoe: 1.9, kb: 4.5, push: 1.7 },
  cannon: { r: 0.24, speed: 16, range: 9.5, dmg: 6, push: 0.4 },
};

// Presents: one drops every half minute, top or bottom of the centre line in turn.
export const GIFTS = {
  mitts: { id: 'mitts', name: 'Mega Mittens', time: 9 * S, pack: 3, desc: 'Packs snowballs three times as fast.' },
  skates: { id: 'skates', name: 'Rocket Skates', time: 9 * S, speed: 1.35, desc: 'Much faster, and no slipping on ice.' },
  plough: { id: 'plough', name: 'Snow Plough', time: 11 * S, push: 1.8, desc: 'Pushes the big ball almost twice as hard.' },
  globe: { id: 'globe', name: 'Snow Globe', time: 11 * S, shield: 45, desc: 'A bubble that soaks up 45 damage.' },
};
export const GIFT_IDS = Object.keys(GIFTS);

export const HEROES = {
  pip: {
    id: 'pip', name: 'Pip', title: 'the Penguin', role: 'Skirmisher', hp: 95, speed: 5.3, r: 0.45, range: 8,
    blurb: 'Slides in, rams the big ball, and bounces shots around corners.',
    special: { id: 'skipper', name: 'Skipper', windup: 8, cd: 6 * S, proj: 'skipper',
      desc: 'A flat ice disc that ricochets off walls and the big ball up to 3 times. Each bounce adds damage.' },
    extra: { id: 'slide', name: 'Belly Slide', windup: 4, cd: 8 * S, dist: 7.5, speed: 20, dmg: 12, kb: 6.5, ballPush: 4.2,
      desc: 'Dash on your belly. Rams enemies aside and gives the big ball a hard shove. Goes further on ice.' },
  },
  bruno: {
    id: 'bruno', name: 'Bruno', title: 'the Yeti', role: 'Tank', hp: 165, speed: 4.75, r: 0.62, range: 6,
    blurb: 'Slow, hard to move, and the best pusher in the arena.',
    special: { id: 'boulder', name: 'Boulder', windup: 18, cd: 8 * S, proj: 'boulder',
      desc: 'Rolls a boulder of snow that grows on the way, ploughs through enemies and hits the big ball harder the further it rolled.' },
    extra: { id: 'slam', name: 'Avalanche Slam', windup: 22, cd: 8.5 * S, radius: 3.2, dmg: 18, kb: 7.5, slow: [0.6, 90], ballPush: 3.2, armor: 0.7, moveMult: 0.35,
      desc: 'Pounds the ground: enemies around Bruno are hurt, thrown back and slowed, and the big ball is launched away.' },
  },
  fenna: {
    id: 'fenna', name: 'Fenna', title: 'the Arctic Fox', role: 'Assassin', hp: 88, speed: 5.6, r: 0.42, range: 10,
    blurb: 'Fragile and fast. Picks targets from far away and is gone before they answer.',
    special: { id: 'icicle', name: 'Icicle', windup: 16, cd: 7.5 * S, proj: 'icicle', moveMult: 0.45,
      desc: 'A thin, very fast icicle with long range. Heavy damage, slows, and pierces one target.' },
    extra: { id: 'blink', name: 'Flurry Step', windup: 0, cd: 9 * S, dist: 6.5, haste: [1.35, 75],
      desc: 'Vanish in a flurry and reappear a short distance away, then run faster for a moment.' },
  },
  knut: {
    id: 'knut', name: 'Knut', title: 'the Snowman', role: 'Controller', hp: 105, speed: 4.8, r: 0.52, range: 8,
    blurb: 'Decides where the big ball may go and who gets to move.',
    special: { id: 'freeze', name: 'Deep Freeze', windup: 12, cd: 10 * S, proj: 'freeze',
      desc: 'Freezes the enemy it hits solid. Hit the big ball instead to lock it in place.' },
    extra: { id: 'wall', name: 'Snow Wall', windup: 10, cd: 12 * S, range: 9, hw: 2.75, hh: 0.45, life: 270, hp: 50,
      desc: 'Raises a wall that stops everyone, enemy snowballs and the big ball. Your own team shoots through it.' },
  },
  greta: {
    id: 'greta', name: 'Greta', title: 'the Reindeer', role: 'Support', hp: 100, speed: 5.1, r: 0.5, range: 8,
    blurb: 'Keeps the team warm. One snowball for friend and foe.',
    special: { id: 'jingle', name: 'Jingle Ball', windup: 10, cd: 5 * S, proj: 'jingle',
      desc: 'Heals and speeds up the first ally it hits, or hurts and slows the first enemy.' },
    extra: { id: 'campfire', name: 'Cocoa Campfire', windup: 12, cd: 14 * S, range: 5, radius: 3.2, life: 300, hps: 9,
      desc: 'Lights a campfire. Allies standing near it warm up over 5 seconds.' },
  },
  hoot: {
    id: 'hoot', name: 'Hoot', title: 'the Snow Owl', role: 'Artillery', hp: 85, speed: 5.1, r: 0.45, range: 11,
    blurb: 'Drops snow from above. No wall and no big ball is cover against Hoot.',
    special: { id: 'bomb', name: 'Snow Bomb', windup: 12, cd: 8 * S, proj: 'bomb',
      desc: 'Lobs a snow bomb over everything to the target spot. Area damage and slow where it lands.' },
    extra: { id: 'gale', name: 'Gale', windup: 8, cd: 10 * S, range: 6, half: 0.62, dmg: 6, kb: 9.5, ballPush: 2.8,
      desc: 'A gust of wind in a cone: blows enemies back, turns their snowballs around and shoves the big ball.' },
  },
  bertha: {
    id: 'bertha', name: 'Bertha', title: 'the Walrus', role: 'Bruiser', hp: 142, speed: 4.6, r: 0.6, range: 7,
    blurb: 'Pulls people out of position and throws their snowballs back at them.',
    special: { id: 'hook', name: 'Tusk Hook', windup: 14, cd: 9 * S, proj: 'hook',
      desc: 'Hooks the first enemy and drags them to Bertha. Hooks the big ball too and yanks it towards her.' },
    extra: { id: 'reflect', name: 'Blubber Bounce', windup: 0, cd: 10 * S, time: 90, armor: 0.5,
      desc: 'For 1.5 seconds enemy snowballs bounce off Bertha and fly back, and she takes less damage.' },
  },
  hazel: {
    id: 'hazel', name: 'Hazel', title: 'the Snow Hare', role: 'Marksman', hp: 87, speed: 5.4, r: 0.45, range: 7,
    blurb: 'Hops over cover and empties five snowballs into whatever is in front of her.',
    special: { id: 'flurry', name: 'Flurry', windup: 10, cd: 6.5 * S, proj: 'pellet', count: 5, spread: 0.6,
      desc: 'Five small snowballs in a cone. Devastating up close, and a strong push on the big ball.' },
    extra: { id: 'hop', name: 'Bunny Hop', windup: 2, cd: 9.5 * S, dist: 7.5, time: 26, radius: 1.9, dmg: 8, slow: [0.7, 60],
      desc: 'Leap over walls and snowballs to the target spot. Enemies where you land are hurt and slowed.' },
  },
  mika: {
    id: 'mika', name: 'Mika', title: 'the Husky', role: 'Vanguard', hp: 110, speed: 5.3, r: 0.5, range: 8,
    blurb: 'Leads the pack: bogs the enemy down in deep snow and makes the whole team faster.',
    special: { id: 'drift', name: 'Snowdrift', windup: 10, cd: 8 * S, proj: 'drift',
      desc: 'Bursts into a patch of deep snow where it lands. Enemies wading through it are slowed, and the big ball loses speed in it.' },
    extra: { id: 'howl', name: 'Pack Howl', windup: 6, cd: 12 * S, radius: 6.5, haste: [1.3, 180],
      desc: 'Mika and all allies nearby run 30 % faster for 3 seconds and shake off slows and roots.' },
  },
  bucky: {
    id: 'bucky', name: 'Bucky', title: 'the Beaver', role: 'Engineer', hp: 105, speed: 4.9, r: 0.5, range: 8,
    blurb: 'Builds a snow cannon and pins people down in front of it.',
    special: { id: 'sap', name: 'Sap Ball', windup: 10, cd: 8 * S, proj: 'sap',
      desc: 'A sticky snowball. The enemy it hits is rooted to the spot for a moment: they can still throw, but not walk.' },
    extra: { id: 'cannon', name: 'Snow Cannon', windup: 14, cd: 14 * S, range: 3.5, life: 8 * S, hp: 45, rate: 42, reach: 9,
      desc: 'Builds a small snow cannon that throws snowballs at the nearest enemy for 8 seconds. Enemies can knock it down.' },
  },
  lumi: {
    id: 'lumi', name: 'Lumi', title: 'the Lynx', role: 'Ambusher', hp: 98, speed: 5.5, r: 0.44, range: 8,
    blurb: 'You do not see her coming, and her snowball hits you twice.',
    special: { id: 'curve', name: 'Comeback', windup: 10, cd: 6 * S, proj: 'curve',
      desc: 'A spinning snowball that flies out and comes back to Lumi. It hits everyone in its path on the way out and again on the way back.' },
    extra: { id: 'dive', name: 'Snow Dive', windup: 4, cd: 11 * S, time: 150, haste: [1.4, 150],
      desc: 'Dives under the snow: for 2.5 seconds Lumi is hidden from enemies and much faster. Throwing or getting hit ends it.' },
  },
  sunny: {
    id: 'sunny', name: 'Sunny', title: 'the Seal', role: 'Guardian', hp: 110, speed: 5.0, r: 0.5, range: 8,
    blurb: 'Wraps friends in a bubble and splashes everyone else.',
    special: { id: 'splash', name: 'Splash', windup: 10, cd: 6 * S, proj: 'splash',
      desc: 'Bursts on the first thing it hits. Enemies in the splash are hurt and pushed apart, and the big ball gets a good shove.' },
    extra: { id: 'bubble', name: 'Bubble', windup: 0, cd: 10 * S, range: 9, time: 210, shield: 32,
      desc: 'Puts a bubble on the ally nearest to your cursor, or on Sunny. It soaks up 32 damage, and nobody in a bubble can be frozen, slowed, rooted or pulled.' },
  },
};

export const HERO_IDS = Object.keys(HEROES);
