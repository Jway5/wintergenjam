# Pack & Roll

A 5v5 snowball arena for the browser, made for [Winter GenJam 2026](https://itch.io/jam/wintergenjam2026) (theme: **snowball**).

Two teams fight with snowballs over one giant snowball in the middle of the arena and try to roll it into the other team's fort. The big ball grows as it rolls, crushes whoever stands in front of it, and is the best cover on the map. Play against bots or with friends through a room code.

## Play

- **Online:** open the itch.io page and press *Play against bots*.
- **Locally:** `node tools/serve.mjs`, then open <http://localhost:8080/>. Any static web server works; the game is plain files with no build step. Opening `index.html` directly from disk does not work, because browsers block JavaScript modules on `file://`.

### Controls

| Input | Action |
|---|---|
| `W` `A` `S` `D` or arrows | move |
| Mouse | aim |
| Left mouse button | snowball: tap for a quick one, hold to pack a bigger one |
| Right mouse button or `E` | your hero's special snowball |
| `Space` or `Shift` | your hero's extra ability |
| `Tab` | scoreboard |
| `Esc` | menu |
| `M` | music on/off |
| `F3` | show hitboxes |

### Rules

- First team to 3 goals wins (2 or 5 with the *Match* setting). After 6 minutes the team ahead wins; a tie goes to golden goal.
- Every snowball and most abilities push the big ball. Stand behind it to roll it forward.
- Knocked-out heroes are snowmen for 8 seconds and come back at their fort.
- Hot cocoa at four spots restores warmth. The pond in the middle is slippery.
- Pushes get 12 % stronger every minute, and twice as strong in overtime, so no match stalls.

## Heroes

Everyone has the same basic snowball, plus one special snowball and one extra ability of their own.

| Hero | Role | Special snowball | Extra ability |
|---|---|---|---|
| Pip the penguin | skirmisher | Skipper: ricochets, stronger per bounce | Belly Slide: dash that rams enemies and the ball |
| Bruno the yeti | tank | Boulder: grows on the way, ploughs through | Avalanche Slam: area knockback |
| Fenna the arctic fox | assassin | Icicle: fast, long range, pierces | Flurry Step: blink and haste |
| Knut the snowman | controller | Deep Freeze: freezes an enemy or locks the ball | Snow Wall: blocks enemies, their shots and the ball |
| Greta the reindeer | support | Jingle Ball: heals an ally or hurts an enemy | Cocoa Campfire: healing zone |
| Hoot the snow owl | artillery | Snow Bomb: lobbed over cover, area damage | Gale: blows enemies, shots and the ball away |
| Bertha the walrus | bruiser | Tusk Hook: pulls an enemy or the ball | Blubber Bounce: reflects snowballs |
| Hazel the snow hare | marksman | Flurry: five snowballs in a cone | Bunny Hop: leap over cover |

The full design, with numbers, is in [`docs/GAME_DESIGN.md`](docs/GAME_DESIGN.md).

## Multiplayer

One player presses *Host a game* and shares the five-character room code; the others press *Join a game* and type it in. Free places are filled with bots.

The host's browser runs the match and the others connect to it directly (WebRTC), so the game needs no server of its own. Finding each other goes through the free public PeerJS broker, which therefore has to be reachable. Some strict firewalls block direct connections. If the host closes the page the match ends; if another player leaves, a bot takes over.

## How it is built

- Plain JavaScript modules and Canvas 2D. No framework, no build step, no image or sound files: characters, arena, effects, sound effects and music are all generated in code.
- `src/sim` is the game itself: a fixed 60-ticks-per-second simulation with circle and box hitboxes and no dependency on the browser. The same code runs the local game, the multiplayer host and the balance tool.
- `src/ai` are the bots. They write the same input record as a human (move, aim, three buttons).
- `src/render`, `src/ui`, `src/audio.js` draw and play what the simulation reports.
- `src/net` is the multiplayer layer.

### Tools

| Command | What it does |
|---|---|
| `node tools/serve.mjs` | local web server |
| `node tools/smoke.mjs` | simulation sanity check with random inputs |
| `node tools/balance.mjs 100 5 2` | 100 bot-versus-bot matches, 5v5, hard bots: win rate and stats per hero |
| `node tools/diag.mjs` | trace of the big ball over one bot match |
| `node tools/build.mjs` | `dist/pack-and-roll.zip` for itch.io |

## Credits

- Design and code: made with Claude Code for the jam; the brief is in [`design.md`](design.md). Every commit was made with [pylon](https://hypolayer.com), so the sessions that produced it are part of the entry.
- [PeerJS](https://peerjs.com) 1.5.5 (MIT license, see `vendor/peerjs.LICENSE.txt`) for the WebRTC connection.
