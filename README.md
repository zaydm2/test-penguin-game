# 🐧 Test Penguin Game — Snowdrift Valley

A cozy **3D Christmas penguin adventure** that runs right in your browser, built with [Three.js](https://threejs.org/).
Belly-slide down a mountain chute, glide on your scarf, roll giant snowballs, fish through the ice, brew cocoa for your neighbours, finish quests and hunt for 15 hidden gifts, all in one seamless snowy valley. 🎄

### ▶️ [Play it in your browser](https://zaydm2.github.io/test-penguin-game/)

![Town Square in the Golden Alpine Afternoon](docs/town.jpg)

> This is my first project on GitHub, so it's still a test build. Feedback is welcome! ❄️

## ✨ What's in the valley

### 🏔️ One seamless world
- **Town Square**: a giant twinkling tree, timber cabins with shingled roofs and chimneys, lanterns, a frozen skating pond, benches and the **Town Outfitter**
- **Iceberg Harbor** to the south: ice holes, a lighthouse with a sweeping beam and a rope-railed pier into deep water
- **Snow Forts** to the west across a timber bridge, home of Snowball Blitz
- **Frosty Peaks**: a floating-island time trial with coin rings and warm updrafts
- **The Summit Chute**: a candy-striped belly-slide run from the summit all the way down to the harbor
- **Cocoa Café**: walk in through the door to a crackling hearth, armchairs and a rocking chair
- **4 lookout viewfinders** with cinematic panoramas
- **Atmosphere cycle**: Golden Alpine Afternoon → Rose-Tinted Sunset → Starry Aurora Night (click the sundial or press **N**)

### 🛷 Game feel
- **Belly slide** (Shift / right-click) with snow spray and trails, plus a **momentum hop** (Space while sliding)
- **Scarf glide**: hold Space in the air to float, and ride warm updrafts upward
- **Katamari snowballs**: hold E in the snow to roll a growing ball, then stack three into a snowman
- Squash & stretch, hit-stop on big moments, kickable pinecones and snowballs
- **Snowpuff pet** that hops onto your head when you stand still, chases snowballs, points at nearby gifts and digs up coins

### 🎣 Things to do
- **Ice fishing**: cast, watch the ripples, strike on the bite, then reel by keeping the hook in the moving gold band. **16 fish and relics** from Tiny to Trophy, some only at sunset or night
- **Café barista**: pick a base (cocoa, mocha, chai, cider), add toppings and serve orders before customers lose patience, or pour one to go
- **Cozy Warmth**: rest by the hearth or a fire pit for higher jumps and longer glides
- **Town Outfitter**: buy hats, scarves, Snowpuff colours and accessories, plus traversal perks (Waxed Belly-Board, Long-Tail Scarf, Snow-Cannon Mittens) with coins **and rare catches**
- **Peaks time trial**: Bronze / Silver / Gold. Gold unlocks the **Summit Crown** and the **Aurora Trail**
- **Snowball Blitz**: 30 seconds of pop-up target practice

### 🐧 A living town
A cast of named villagers, each with a job, a personality and a daily schedule:

| Where | Who | What they're up to |
|---|---|---|
| Town Square | **Barnaby & Pip** | A snowball fight by the big tree: dodging, ducking and laughing (♪ ! ❄) |
| Town Square | **Mayor Waddles** 🎩 | Inspects the tree and lanterns and waves at everyone who passes |
| Bridge trail | **Mina the Artist** 🎨 | Paints the Frosty Peaks at her easel and looks up now and then |
| Town Square | **Toby** | Rolls little snowballs, kicks pinecones and hops about |
| Lighthouse Pier | **Captain Barnacle** ⚓ | Paces the pier with a brass spyglass and carries a lantern at night |
| Harbor | **Salty Finn** 🎣 | Sits on his crate at an ice hole and yanks up flopping fish |
| Snow Forts | **Scout Kira & Cadet Bruno** | Guard the ramparts, practise on the Blitz targets and cheer on your round |
| Cocoa Café | **Barista Hazel** + regulars | Wipes mugs and steams milk; regulars sip cocoa, read and walk up to order |

- **They notice you.** Within 5 m villagers turn their heads, wave and comment on your outfit: the Summit Crown, a golden scarf, the Aurora Trail, a to-go cocoa. They also give local tips ("Watch out for ice on the bridge!", "Caught anything big yet?")
- **They copy you.** Dance (2) or wave (1) nearby and they join in. Anyone who's sitting claps instead
- **They hit back.** Hit someone with a snowball and they hop, shake the snow off, say something cheeky, then throw one back. Hit them three times and you get a flurry
- **They follow the clock.** Change the time with the Atmosphere Sundial (N): villagers play outside in the **afternoon**, stroll toward the plaza as the lanterns come on at **sunset**, and at **night** gather in the café or around the fire pit and tree to watch the aurora. The lighthouse keeper stays on duty
- Villagers off-screen jump straight to wherever their schedule puts them, so a big cast costs almost no frame time
- Comic speech bubbles that type out
- **4 quests**, including *Cocoa for the Keeper* (deliver a hot cocoa before it cools!) and *The Lost Ice-Skate*
- Sit on benches, rock in the café rocking chair, and dance by the tree to make its lights pulse

### 📔 The Field Guide (Tab)
A two-page notebook with bookmarks:
1. **Outfitter & Wardrobe**
2. **Fish & Oddities Stamp Book** (undiscovered fish show as silhouettes)
3. **Quests & 15 Gifts**, with wax seals and hints
4. **Photo Mode & Settings**: graphics quality, music/SFX volume and postcard frames

**Photo Mode (P)** hides the HUD and gives you a free orbit camera. Pick a Postcard, Polaroid or Stamp frame and press Space to save a PNG.

### 🎵 Sound
All music and sound effects are made in code with the Web Audio API. The music crossfades by zone: a marimba in Town, muffled chords and fire crackle in the Café, and wind chimes on the Peaks. Footsteps change on snow, wood, stone and ice.

| | |
|---|---|
| ![Belly-sliding down the Summit Chute](docs/belly-slide.jpg) | ![Ice fishing at sunset off the Lighthouse Pier](docs/fishing.jpg) |
| ![The Cocoa Café barista station](docs/barista.jpg) | ![Summit Lookout at night](docs/summit-lookout.jpg) |
| ![Field Guide: Wardrobe and Outfitter](docs/field-guide.jpg) | ![Field Guide: Stamp Book](docs/stamp-book.jpg) |
| ![Villagers joining a dance by the tree](docs/villagers-dance.jpg) | ![Salty Finn lands a fish](docs/villagers-finn.jpg) |
| ![The Cocoa Café full of villagers at night](docs/villagers-cafe-night.jpg) | |

## 🎮 Controls

| Key | Action |
|---|---|
| **W A S D** / arrow keys, or **click** the snow | Waddle |
| **Drag** · **scroll** | Look around · zoom |
| **Space** | Jump (hold in the air to **glide**) |
| **Shift** / **right-click** | Belly slide (Space while sliding = momentum hop) |
| **E** (hold, in snow) | Roll a snowball |
| **T** | Throw a snowball |
| **F** | Interact: talk, fish, brew, sit, use a viewfinder |
| **1 / 2 / 3 / 4** | Wave · Dance · Sit · Cheer |
| **Tab** | Field Guide |
| **P** | Photo Mode |
| **N** | Change the atmosphere |
| **Enter** | Chat |
| **R** | Restart a Peaks run |

## 🚀 Run it yourself

There's nothing to install or build. It's plain HTML + JavaScript modules, and Three.js loads from a CDN.

Browsers block ES modules on `file://`, so serve the folder with any local web server, for example:

```bash
# with Python
python -m http.server 8000

# or with Node.js
npx serve .
```

Then open <http://localhost:8000> in Chrome, Edge or Firefox.

## 🗂️ Project structure

```
test-penguin-game/
├── index.html           # title screen, HUD, Field Guide, photo mode
├── css/style.css        # parchment & carved-cedar UI
├── js/
│   ├── main.js          # renderer, lighting & atmosphere, game loop, camera, minigames
│   ├── state.js         # shared game state + hooks between modules
│   ├── world.js         # Snowdrift Valley: sculpted terrain and zones
│   ├── assets-blender.js# lathe/bevel "Blender-grade" assets: cabins, pines, lighthouse…
│   ├── materials.js     # procedural PBR materials (cedar, shingles, sparkle snow…)
│   ├── player.js        # slide, glide, snowball rolling, squash & stretch, pet AI
│   ├── physics.js       # collision + ground queries
│   ├── penguin.js       # penguins, outfits, Snowpuff pets, animation
│   ├── rooms.js         # NPCs, gifts and the café interior
│   ├── peaks.js         # Frosty Peaks time trial course
│   ├── fishing.js       # ice fishing + fish catalogue
│   ├── cafe.js          # barista brewing + Cozy Warmth
│   ├── quests.js        # quests, seats, kickables, quest-giver routines
│   ├── villagers.js     # the villager cast: activities, schedules, reactions, props
│   ├── shop.js          # Town Outfitter + perks
│   ├── perf.js          # auto-batching, shadow proxies, contact blobs, crowd atlas
│   ├── props.js, details.js, sky.js, particles.js, textures.js
│   ├── audio.js         # Web Audio SFX + adaptive zone music
│   └── ui.js            # HUD, Field Guide, photo mode
└── docs/                # screenshots for this README
```

Every model and texture is built from code (no 3D model or image files), so the whole game is only a few hundred KB.

## ⚡ Performance

The renderer is built to hold a high frame rate on modest hardware:

- **Auto-batching.** Static scenery is merged into a few hundred draw calls by material and 100 m cell. Per-mesh colour, roughness, metalness and emissive values are baked into vertex attributes. The merge is spread over many frames, so entering a zone doesn't hitch.
- **Cached shadows.** The shadow map is redrawn only when something that casts a shadow moves. Small props use contact blobs instead of real shadows.
- **Pooled effects.** Particles, trails and decals come from fixed pools, and the render loop creates no garbage.
- **Quality presets** (Field Guide → Photo & Settings, saved between visits):

| Preset | Pixel ratio | Shadows | MSAA | Bloom | Particles | Detail distance |
|---|---|---|---|---|---|---|
| High | ≤1.5 | 2048 | 4× | half-res | 100% | 170 m |
| Medium | ≤1.25 | 1024 | 2× | half-res | 60% | 95 m |
| Low | 1.0 | off (contact blobs) | off | off | 30% | 60 m |

`penguinGame.bench()` in the browser console reports draw calls, triangles and CPU/GPU frame time.

## 🛠️ Built with

- [Three.js](https://threejs.org/) r170 (WebGL, PBR materials, ACES tone mapping, soft shadows, bloom)
- Vanilla JavaScript (ES modules), HTML and CSS
- Fonts: [Fredoka](https://fonts.google.com/specimen/Fredoka) and [Nunito](https://fonts.google.com/specimen/Nunito) from Google Fonts

## 📝 Notes

This is a fan-made hobby project inspired by classic penguin-themed online games. It isn't affiliated with or endorsed by any company, and all characters, art and code here are original.

## 📄 License

[MIT](LICENSE). Feel free to learn from it and remix it.
