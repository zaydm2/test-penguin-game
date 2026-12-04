# 🐧 Test Penguin Game — Snowdrift Island

A cozy **3D Christmas penguin hangout** that runs right in your browser.
It's a modern, smooth-looking take on the classic penguin social games from the 2000s, built with [Three.js](https://threejs.org/).
Waddle around a snowy island, dress up your penguin, throw snowballs, chat with other penguins and hunt for hidden gifts. 🎄

### ▶️ [Play it in your browser](https://zaydm2.github.io/test-penguin-game/)

![Town Square at dusk](docs/town.jpg)

> This is my first project on GitHub, so it's an early test build. Feedback is welcome! ❄️

## ✨ Features

- **Cute, detailed 3D penguins** with glossy eyes, soft feather texture, little chest and tail feathers, blinking and waddle animations
- **Holiday outfits**: velvet Santa hats with fluffy pompoms, elf hats, reindeer antlers, beanies, propeller caps, crowns and knitted scarves
- **Snowpuff pets** that hop along behind you
- **Four places to explore**
  - 🎄 **Town Square**: giant decorated tree, glowing shops, fairy lights, snowmen and a slippery frozen pond
  - 🏰 **Snow Forts**: snowball battles, a working clock tower and a target to hit for coins
  - 🧊 **The Iceberg**: moonlit ocean, northern lights, a lighthouse and an igloo (dance on the edge to tip it!)
  - ☕ **Cocoa Café**: crackling fireplace, stockings and steaming hot cocoa
- **Pretty lighting**: soft shadows, bloom, glowing windows, reflections on ornaments and ice, falling snow and twinkling snow glitter
- **Gameplay**: chat bubbles, emotes, actions (wave, dance, sit, cheer), snowball throwing, friendly NPCs who answer when you say hi, and **12 hidden golden gifts** to collect
- **Jingle Bells music box** and sound effects, all made in code with the Web Audio API
- Your penguin, coins and found gifts are **saved in your browser**

| | |
|---|---|
| ![Penguin close-up](docs/penguin-closeup.jpg) | ![Snow Forts](docs/snow-forts.jpg) |
| ![The Iceberg](docs/iceberg.jpg) | ![Cocoa Café](docs/cocoa-cafe.jpg) |

## 🎮 Controls

| Key | Action |
|---|---|
| **W A S D** / arrow keys, or **click** the snow | Waddle |
| **Drag** the mouse · **scroll** · **Q / E** | Look around · zoom · turn camera |
| **T** | Throw a snowball where your mouse points |
| **1 / 2 / 3 / 4** | Wave · Dance · Sit · Cheer |
| **Enter** | Chat |
| **M** | Map |

Walk into the glowing rings to travel between places.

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
├── index.html        # page layout: title screen, HUD, menus
├── css/
│   └── style.css     # all the UI styling
├── js/
│   ├── main.js       # renderer, game loop, player, NPCs, camera, rooms
│   ├── penguin.js    # 3D penguin + outfits + Snowpuff pets + animation
│   ├── rooms.js      # the four places on the island
│   ├── props.js      # trees, cabins, lamps, fairy lights, snowmen, gifts…
│   ├── sky.js        # twilight / aurora sky and reflection environment
│   ├── particles.js  # snowfall, glitter, smoke, embers, bursts
│   ├── textures.js   # procedurally generated textures (no image files!)
│   ├── audio.js      # Web Audio sound effects + music box
│   └── ui.js         # wardrobe, map, emotes, chat, toasts
└── docs/             # screenshots for this README
```

Every model is built from code (no 3D model files), so the whole game is only a few hundred KB.

## 🛠️ Built with

- [Three.js](https://threejs.org/) r170 (WebGL, physically based materials, post-processing bloom)
- Vanilla JavaScript (ES modules), HTML and CSS
- Fonts: [Fredoka](https://fonts.google.com/specimen/Fredoka) and [Nunito](https://fonts.google.com/specimen/Nunito) from Google Fonts

## 📝 Notes

This is a fan-made hobby project inspired by classic penguin-themed online games. It isn't affiliated with or endorsed by any company, and all characters, art and code here are original.

## 📄 License

[MIT](LICENSE). Feel free to learn from it and remix it.
