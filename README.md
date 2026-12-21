# Pack & Roll

A 5v5 snowball arena for the browser, made for [Winter GenJam 2026](https://itch.io/jam/wintergenjam2026) (theme: **snowball**).

Two teams fight with snowballs over one giant snowball in the middle of the arena and try to roll it into the other team's fort. The big ball grows as it rolls, blocks snowballs, and at full speed it rolls people up and carries them along. Twelve heroes, play against bots or with friends through a room code.

## Play

- **Online:** open <https://jway5.itch.io/pack-roll> and press *Play against bots*.
- **Locally:** `node tools/serve.mjs`, then open <http://localhost:8080/>. Any static web server works; the game is plain files with no build step. It needs a browser with WebGL 2 (every current one). Opening `index.html` directly from disk does not work, because browsers block JavaScript modules on `file://`.

### Controls

| Input | Action |
|---|---|
| `W` `A` `S` `D` or arrows | move |
| Mouse | aim |
| Mouse wheel | zoom in for a closer look, and back out |
| Left mouse button | snowball: tap for a quick one, hold to pack a bigger one |
| Right mouse button or `E` | your hero's special snowball |
| `Space` or `Shift` | your hero's extra ability |
| `1` to `4` | emotes |
| `Tab` | scoreboard |
| `Esc` | menu |
| `M` | music on/off |
| `F3` | show hitboxes |

A gamepad works too: left stick moves, right stick aims, RT throws, LT is the special, RB the extra ability.

### Rules

- First team to 3 goals wins (2 or 5 with the *Match* setting). After 6 minutes the team ahead wins. A tie goes to overtime: the next goal wins, and after two minutes the team that has the ball in the other half.
- Every snowball and most abilities push the big ball. Stand behind it to roll it forward.
- Knocked-out heroes are snowmen for 8 seconds and come back at their fort.
- A slow ball bumps you aside, a fast one hurts, and above a certain speed it picks you up: you go round with it for a moment and are thrown out.
- A present drops on the centre line every half minute. It holds one of four power-ups: Mega Mittens (pack three times as fast), Rocket Skates (speed, no slipping), Snow Plough (stronger pushes) or a Snow Globe (soaks up damage).
- Hot cocoa at six spots restores warmth. The pond in the middle is slippery.
- Pushes get 12 % stronger every minute, and at least twice as strong in overtime, so no match stalls.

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
| Mika the husky | vanguard | Snowdrift: a patch of deep snow that slows | Pack Howl: the whole team runs faster |
| Bucky the beaver | engineer | Sap Ball: roots an enemy to the spot | Snow Cannon: a turret that throws snowballs |
| Lumi the lynx | ambusher | Comeback: flies out and returns, hits twice | Snow Dive: hidden and fast |
| Sunny the seal | guardian | Splash: bursts on impact, pushes everyone apart | Bubble: a shield for an ally |

The full design, with numbers, is in [`docs/GAME_DESIGN.md`](docs/GAME_DESIGN.md).

## Multiplayer

One player presses *Host a game* and shares the five-character room code; the others press *Join a game* and type it in. Free places are filled with bots.

The host's browser runs the match and the others connect to it directly (WebRTC), so the game needs no server of its own. Guests predict their own hero, so it reacts at once even on a slow line. Finding each other goes through the free public PeerJS broker, which therefore has to be reachable. Some strict firewalls block direct connections. If the host closes the page the match ends; if another player leaves, a bot takes over.

## How it is built

- Plain JavaScript modules, no framework and no build step. The picture is real-time 3D (WebGL 2 through [three.js](https://threejs.org)); sound effects are layered from CC0 recordings and the music is cheerful CC0 Christmas music (see `assets/audio/CREDITS.md`).
- `src/sim` is the game itself: a fixed 60-ticks-per-second simulation with circle and box hitboxes and no dependency on the browser. The same code runs the local game, the multiplayer host and the balance tool.
- `src/ai` are the bots. They write the same input record as a human (move, aim, three buttons).
- `src/r3` is the 3D renderer: arena, light and weather (`stage.js`), the snow and ice shader with tracks pressed into the snow (`ground.js`), heroes (`hero.js`), snowballs and everything else that moves (`things.js`), particles, ribbons and ground markings (`fx3.js`, `trails.js`, `marks.js`), and the flat layer of health bars and numbers (`overlay.js`).
- `src/ui`, `src/audio.js` are the menus, the HUD and the sound.
- `src/net` is the multiplayer layer.

### Heroes and scenery

All 3D models were generated for this game on the developer's own PC with ComfyUI:

1. a concept picture per hero or object (MOSS-Image, text to image; the prompts are in `tools/assets/prompts.mjs`),
2. a textured mesh from that picture (Pixal3D with the TRELLIS.2 decoders; `tools/assets/model.mjs`),
3. `tools/assets/pack.py` turns the mesh into a small game asset: it finds a skeleton in the A-posed hero by slicing the model, binds the mesh to it (geodesic voxel binding), and stores the magenta scarf of the concept art as a mask, so the game can paint it in the team colour.

There are no animation files. Every hero is posed in code each frame from what the simulation says it is doing (`src/r3/hero.js`): running, packing, throwing, slamming, sliding, being rolled up. Ears and tails swing on springs. On the hero select screen every hero has an entrance of its own (`src/r3/intros.js`).

### Tools

| Command | What it does |
|---|---|
| `node tools/serve.mjs` | local web server |
| `node tools/smoke.mjs` | simulation sanity check with random inputs |
| `node tools/balance.mjs 400 5 2` | 400 bot-versus-bot matches, 5v5, hard bots, on several cores: win rate and stats per hero |
| `node tools/play.mjs tools/e2e.mjs` | plays the real game in headless Chrome with real input and checks every ability |
| `node tools/play.mjs tools/mp.mjs` | host and guest in two pages, optionally with `LAG=90` |
| `node tools/play.mjs tools/small.mjs` | layout at the window sizes itch.io uses |
| `node tools/play.mjs tools/perf.mjs` | frame cost per time of day and resolution |
| `node tools/play.mjs tools/look.mjs` | a screenshot of the running game (`Q="?solo&hero=pip&sky=night"`) |
| `node tools/play.mjs tools/rigsheet.mjs` | every pose of some heroes side by side, to check a rig |
| `node tools/play.mjs tools/turnaround.mjs`, `intros.mjs`, `hover.mjs` | heroes from all sides, their entrances as picture strips, and a check that pointing at a card plays them |
| `node tools/diag.mjs` | trace of the big ball over one bot match |
| `node tools/build.mjs` | `dist/pack-and-roll.zip` for itch.io |
| `node tools/play.mjs tools/sound.mjs` | sound check: every effect plays, music follows the match, nothing clips |
| `python tools/audio/mix.py`, `check.py` | builds and measures the sound files from the downloaded sources in `.assets/audio` |
| `node tools/assets/concept.mjs`, `models.mjs`, `build.mjs` | the asset pipeline: concept pictures, meshes, game assets (needs a local ComfyUI with the models named above) |

## Credits

- Design and code: made with Claude Code for the jam; the brief is in [`design.md`](design.md). Every commit was made with [pylon](https://hypolayer.com), so the sessions that produced it are part of the entry.
- [PeerJS](https://peerjs.com) 1.5.5 (MIT license, see `vendor/peerjs.LICENSE.txt`) for the WebRTC connection.
- [three.js](https://threejs.org) r188 (MIT license, see `vendor/three/LICENSE`) for 3D rendering.
- Models and textures: generated with [MOSS-Image](https://github.com/OpenMOSS/MOSS-Image) and Pixal3D / TRELLIS.2 in [ComfyUI](https://www.comfy.org), from prompts written for this game.
- Music and sound recordings: CC0, from OpenGameArt; every piece and its author is listed in [`assets/audio/CREDITS.md`](assets/audio/CREDITS.md).
