# Pack & Roll — game design

Worked out from `design.md` (the brief): a 5v5 snowball arena in a 3/4 top-down ("isometric") view, playable against bots and in multiplayer, no gold, no creeps, every hero has exactly three abilities.

## The idea in one sentence

Two teams of five fight with snowballs over one **giant snowball** in the middle of the arena and try to roll it into the other team's fort.

The theme is used twice: snowballs are the weapons, and the objective is a ball that literally *snowballs* (it grows and gains momentum the further it rolls).

## Why an objective and not plain deathmatch

- Constant action: knocked-out players respawn after a few seconds, nobody watches a long round from the sidelines.
- Every basic snowball is a decision: hit an enemy (damage) or hit the big ball (push).
- The ball is moving cover, a hazard (it crushes players when fast) and the score.
- Kills still matter: a team with two players down cannot hold the ball.

## Match rules ("Rush")

- First team to **3 goals** wins, or the team ahead after **6:00**. A tie goes to overtime: next goal wins, after 2:00 the team that has the ball in the other half.
- Knocked-out players turn into a snowman and respawn at their fort after 8 s, with 2 s of protection.
- After a goal the ball resets to the centre pond and is locked for 3 s.
- Hot cocoa mugs spawn at six spots and restore warmth.
- Every 30 s a present parachutes onto the centre line, top and bottom in turn, with one of four short power-ups. It gives both teams a reason to leave the ball for a moment.
- Pushes get 12 % stronger per minute and at least double in overtime, so a match always ends.
- Warmth (HP) regenerates slowly after 5 s without taking damage.

## Controls

| Input | Action |
|---|---|
| WASD / arrows | move |
| Mouse | aim |
| Left mouse | basic snowball: tap for a quick one, hold to pack a bigger one |
| Right mouse / E | special snowball (unique per hero) |
| Space / Shift | extra ability (unique per hero) |
| 1 to 4 | emotes |
| Tab | scoreboard |

## Combat model

- Fixed simulation step: 60 ticks per second. All timings are frame data (wind-up, active, recovery) in ticks.
- Everything is a circle hitbox on the ground plane; walls are oriented boxes. F3 shows hitboxes.
- Abilities have a wind-up during which the hero is slowed, then a release, then a cooldown.
- Crowd control: **freeze** (stun, target is encased in ice), **slow**, **knockback**, **pull**. After a freeze the target is immune to freezes for 1.5 s. **Root** stops walking but not throwing. A **bubble** soaks up damage and blocks all of these.
- The cursor aims at body height: clicking on an enemy hits them. Abilities that land on the ground use the spot under the cursor.
- A press up to 9 ticks before a button is ready still counts (input buffer).

### Basic snowball (all heroes)

| | Tap | Fully packed (0.9 s) |
|---|---|---|
| Damage | 9 | 26 |
| Hitbox radius | 0.28 | 0.50 |
| Speed | 17 | 15 |
| Range | 12 | 14 |
| Push on the big ball | 1.0 | 3.0 |

Packing slows the hero to 70 %. Damage per second is the same for tapping and packing; packing trades reliability for burst, a bigger hitbox and knockback.

## The big snowball

- Radius 1.3, grows as it rolls up to 2.0. It gets heavier but loses speed more slowly, so a big ball keeps rolling.
- Any snowball or ability that hits it pushes it. It bounces off walls and trees.
- A fast ball crushes players in its path: damage by speed plus a knock aside.
- Above speed 5 it **rolls people up**: they stick to it, go round with it for up to 1.3 s, and are thrown out sideways. This is the signature moment of the game, for friend and foe alike.
- It blocks snowballs, so it is cover.
- On the frozen pond it barely loses speed.

## Heroes

Every hero has the basic snowball, one **special snowball** and one **extra ability**.

| Hero | Role | Warmth | Speed | Special snowball | Extra ability |
|---|---|---|---|---|---|
| Pip the penguin | skirmisher | 95 | 5.3 | **Skipper**: ricochets up to 3 times, stronger after each bounce | **Belly Slide**: dash that rams enemies and the ball |
| Bruno the yeti | tank, pusher | 165 | 4.75 | **Boulder**: rolling ball that grows on the way, pierces and shoves | **Avalanche Slam**: area knockback around him |
| Fenna the arctic fox | assassin | 88 | 5.6 | **Icicle**: fast, thin, long-range, pierces one target | **Flurry Step**: blink and a burst of speed |
| Knut the snowman | controller | 105 | 4.8 | **Deep Freeze**: freezes an enemy, or locks the big ball in place | **Snow Wall**: wall that blocks enemies, their snowballs and the ball |
| Greta the reindeer | support | 100 | 5.1 | **Jingle Ball**: heals an ally or hurts and slows an enemy | **Cocoa Campfire**: healing zone |
| Hoot the snow owl | artillery | 85 | 5.1 | **Snow Bomb**: lobbed over cover, area damage and slow | **Gale**: cone that blows enemies, snowballs and the ball away |
| Bertha the walrus | bruiser | 142 | 4.6 | **Tusk Hook**: pulls an enemy, or the big ball, towards her | **Blubber Bounce**: reflects snowballs |
| Hazel the snow hare | marksman | 87 | 5.4 | **Flurry**: five small snowballs in a cone | **Bunny Hop**: leap over obstacles, slows on landing |
| Mika the husky | vanguard | 110 | 5.3 | **Snowdrift**: deep snow that slows enemies and the ball | **Pack Howl**: speed for the team, shakes off slows |
| Bucky the beaver | engineer | 105 | 4.9 | **Sap Ball**: roots an enemy | **Snow Cannon**: a turret for 8 s |
| Lumi the lynx | ambusher | 98 | 5.5 | **Comeback**: flies out and back, hits both ways | **Snow Dive**: hidden and fast for 2.5 s |
| Sunny the seal | guardian | 110 | 5.0 | **Splash**: bursts, pushes everyone apart | **Bubble**: shield for an ally |

Exact numbers live in `src/sim/heroes.js` and are tuned with `tools/balance.mjs` (bot-versus-bot matches without graphics). Over 480 matches of hard bots every hero won between 44 and 55 percent.

## Arena

A snowy clearing, 60 x 34 units, mirrored left/right and top/bottom. The fort walls make each end a funnel, so a ball rolled along the edge slides into the goal instead of dying in a corner. A frozen pond in the centre (slippery for heroes, fast for the ball), rocks, log piles, barricades and pines as cover. Every gap is either closed or wide enough for the ball. A crowd watches from behind the fence and cheers.

Matches take place by day, at sunset or under northern lights. At dusk and at night the scene is lit by lanterns, campfires, the ball and the snowballs themselves.

## Bots

Bots pick a job several times per second (push the ball, fight, retreat for cocoa), find their way with A* on a grid, lead their shots, dodge incoming snowballs and use each hero's kit with rules written per hero. Three difficulty levels change reaction time, aim error and how often they dodge.

## Multiplayer

One player hosts; the host's browser runs the authoritative simulation and sends snapshots, the others send inputs and predict their own hero. Connection is peer-to-peer (WebRTC) through a room code, so it works from a static page. Free slots are filled with bots.

## Technology

Plain JavaScript modules, no build step. The simulation has no dependency on the browser, so the same code runs the game, the multiplayer host and the balance tool. Sound effects are layered from CC0 recordings (`tools/audio/mix.py`); the music is cheerful Christmas music, switches to a finale piece in the last minute and gets brighter when the ball nears a fort.

## Look

Real-time 3D, seen from above at 45 degrees like other arena games, so that what you see is exactly what the hit boxes say (F3 shows them).

- **Heroes** are twelve arctic animals in a hand-painted style. Each started as one concept picture in a neutral A-pose and was turned into a textured mesh by an image-to-3D model; a tool in this repository then finds a skeleton in the mesh and binds it. All movement is computed, not recorded: the pose of every frame follows from what the hero is doing in the simulation, so a throw is released on exactly the tick the snowball leaves the hand.
- **Team colour**: every hero wears a scarf that was magenta in the concept art. The game repaints it blue or orange, and adds a ring under the feet and a rim light in the same colour. Snowballs carry an outline and a ribbon in the thrower's colour.
- **Snow** is a shader: drifts, glitter, the frozen pond with cracks and a mirror image of whoever stands on it, painted lines, and tracks that feet and the big ball press into the surface and that slowly fill up again.
- **Light**: one sun with shadows, the sky as ambient light, lanterns and campfires at dusk and at night, northern lights that wander over the snow and show in the ice.
- **Readability first**: trees in front of a hero turn see-through, walls are low, ability telegraphs are bright flat shapes on the ground.
