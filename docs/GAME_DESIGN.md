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

- First team to **3 goals** wins, or the team ahead after **6:00**. A tie goes to golden-goal overtime.
- Knocked-out players turn into a snowman and respawn at their igloo after 6 s, with 2 s of protection.
- After a goal the ball resets to the centre pond and is locked for 3 s.
- Hot cocoa mugs spawn at four spots and restore warmth.
- Warmth (HP) regenerates slowly after 5 s without taking damage.

## Controls

| Input | Action |
|---|---|
| WASD / arrows | move |
| Mouse | aim |
| Left mouse | basic snowball: tap for a quick one, hold to pack a bigger one |
| Right mouse / E | special snowball (unique per hero) |
| Space / Shift | extra ability (unique per hero) |
| Tab | scoreboard |

## Combat model

- Fixed simulation step: 60 ticks per second. All timings are frame data (wind-up, active, recovery) in ticks.
- Everything is a circle hitbox on the ground plane; walls are oriented boxes. F3 shows hitboxes.
- Abilities have a wind-up during which the hero is slowed, then a release, then a cooldown.
- Crowd control: **freeze** (stun, target is encased in ice), **slow**, **knockback**, **pull**. After a freeze the target is immune to freezes for 1.5 s.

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

- Radius 1.4, grows by 0.02 per unit rolled up to 2.4. It gets heavier but loses speed more slowly, so a big ball keeps rolling.
- Any snowball or ability that hits it pushes it. It bounces off walls and trees.
- A fast ball crushes players in its path: damage by speed plus a knock aside.
- It blocks snowballs, so it is cover.
- On the frozen pond it barely loses speed.

## Heroes

Every hero has the basic snowball, one **special snowball** and one **extra ability**.

| Hero | Role | Warmth | Speed | Special snowball | Extra ability |
|---|---|---|---|---|---|
| Pip the penguin | skirmisher | 95 | 5.3 | **Skipper**: ricochets up to 3 times, stronger after each bounce | **Belly Slide**: dash that rams enemies and the ball |
| Bruno the yeti | tank, pusher | 150 | 4.5 | **Boulder**: rolling ball that grows on the way, pierces and shoves | **Avalanche Slam**: area knockback around him |
| Fenna the arctic fox | assassin | 85 | 5.6 | **Icicle**: fast, thin, long-range, pierces one target | **Flurry Step**: blink and a burst of speed |
| Knut the snowman | controller | 105 | 4.8 | **Deep Freeze**: freezes an enemy, or locks the big ball in place | **Snow Wall**: wall that blocks enemies, their snowballs and the ball |
| Greta the reindeer | support | 100 | 5.1 | **Jingle Ball**: heals an ally or hurts and slows an enemy | **Cocoa Campfire**: healing zone |
| Hoot the snow owl | artillery | 85 | 5.1 | **Snow Bomb**: lobbed over cover, area damage and slow | **Gale**: cone that blows enemies, snowballs and the ball away |
| Bertha the walrus | bruiser | 135 | 4.6 | **Tusk Hook**: pulls an enemy, or the big ball, towards her | **Blubber Bounce**: reflects snowballs |
| Hazel the snow hare | marksman | 90 | 5.4 | **Flurry**: five small snowballs in a cone | **Bunny Hop**: leap over obstacles, slows on landing |

Exact numbers live in `src/sim/heroes.js` and are tuned with `tools/balance.mjs` (bot-versus-bot matches without graphics).

## Arena

A snowy clearing, 60 x 34 units, mirrored left/right. Forts with the goal mouth at both ends, igloos as spawn points, a frozen pond in the centre (slippery for heroes, fast for the ball), pine trees and rocks as cover, cocoa spots at the top, bottom and on both sides.

## Bots

Bots pick a job several times per second (push the ball, fight, retreat for cocoa), find their way with A* on a grid, lead their shots, dodge incoming snowballs and use each hero's kit with rules written per hero. Three difficulty levels change reaction time, aim error and how often they dodge.

## Multiplayer

One player hosts; the host's browser runs the authoritative simulation and sends snapshots, the others send inputs. Connection is peer-to-peer (WebRTC) through a room code, so it works from a static page. Free slots are filled with bots.

## Technology

Plain JavaScript modules and Canvas 2D, no build step, no external assets: characters, map, effects and sounds are generated in code. The simulation has no dependency on the browser, so the same code runs the game, the multiplayer host and the balance tool.
