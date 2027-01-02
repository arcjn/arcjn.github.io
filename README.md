# arcjn.github.io

My website: a clear pond with an inflatable 404 floating in it, drawn in real time in the browser.
Live at https://arcjn.github.io. Any address that doesn't exist here shows the same pond, with a real 404 code.

- **Move the pointer** and the frog follows it: eyes first, then head, then he shuffles round. Come close and he crouches.
- **Press the frog** and he dives for the missing page.
- **Push the 404.** Each digit floats, tilts, bumps its neighbours and drifts home.
- **Hold still over the water** and food drops in. The koi gather and eat.
- **Tap the water** to make rings. Each one sounds like a single drop, and the fish scatter.
- **The corner icons** switch day and night, and turn the sound off. It stays silent until the first touch.

Links straight to either version: [day](https://arcjn.github.io/#day), [night](https://arcjn.github.io/#night).
The first version of this site, a flat cartoon, is kept at [/cartoon.html](https://arcjn.github.io/cartoon.html).

## How it is made

No build step and no outside requests. The only library is [three.js](https://threejs.org), cut down to the parts this page uses and kept in `assets`.

| File | What it does |
| --- | --- |
| `index.html`, `404.html` | The page. Both are the same file |
| `assets/page.js`, `page.css` | Mouse, touch, the corner icons, and how much this device can draw. There are no words on the picture |
| `assets/main.js` | The scene: lights, materials, water, animals, camera effects |
| `assets/frog.js` | The frog's skeleton and how he looks around, jumps, swims and lands |
| `assets/koi.js` | How the koi steer, bend, beat their tails, glide and eat |
| `assets/play.js` | The floating 404: pushing, bumping, drifting home |
| `assets/sound.js`, `assets/audio` | The sound: real recordings of water, birds and crickets, all public domain. See `assets/audio/CREDITS.txt` |
| `assets/tex` | Pebbles, and the trees and sky the water mirrors |
| `assets/models` | Frog, rocks, duck, turtle, log, dragonfly, koi and lotus |
| `assets/day.jpg`, `night.jpg` | Shown while loading, and where 3D isn't available |

## What the scene is built to

The main numbers sit together in `SPEC` at the top of `assets/main.js`.

| Part | Setting |
| --- | --- |
| Pond floor | pebbles, sand and loose stones, normal map strength 0.6, a moving web of sunlight |
| Water | clear, with only a faint cool tint that grows with depth |
| Refraction | things under water look a quarter shallower and wobble |
| Reflections | the 404, rocks, plants and animals, plus trees all round and one gap of sky |
| The 404 | inflatable vinyl, half sunk. Lit from inside at night, 5 times white |
| Main light | one warm light from the side, 1 m wide, 4 times the cool fill. Shadows sharp at contact, softer with distance |
| Ambient occlusion | 0.4 m radius, ambient light only |
| Focus | sharp from the frog to the 404, softer beyond |
| Bloom | only what is brighter than white glows, low amount |
| Tone mapping | AgX, with its own exposure for day and night |
| Koi | six, 10 to 40 cm deep. A turn starts at the head and runs down the body to the tail; only the tail beat pushes, and they glide between kicks. To eat, they rise with the head tipped up, open, draw the food in with the water, close, lift the gill covers and chew. Now and then one misses |
| Rings | fade within a metre |
| Frog | 17 bones. His feet stay planted while he turns, crouches and pushes off; the flight is free fall at 9.81 m/s², and under water only his kicks move him. Skin roughness from 0.25, wetter after a swim |
| Splash | drops on plain ballistic paths, bubbles that rise, froth and rings that fade |
| Duck | matte feathers, 40 degree wake |
| Turtle | dry shell, wet edge near the waterline |
| Dragonfly and flies | the dragonfly hovers, darts and stops. 26 flies, brightest with the sun behind them. Fireflies only at night |

## Any screen, any speed

The page times a few sums on the graphics chip, which takes a few hundredths of a second, and picks one of four levels. Then it times the pond itself and draws it at the screen's own size, or as near to that as the chip manages in time. It keeps checking: a phone that gets hot goes a little softer, and sharp again when it cools. It measures the chip and not the frame rate, because other programs make frames late too and a smaller picture wouldn't help with that.

| Level | For | What changes |
| --- | --- | --- |
| 3 | proper graphics cards | everything is drawn afresh in every frame |
| 2 | laptops and fast phones | the camera holds still. Floor, rocks, log and resting lily pads are painted once, then refined over the next half second with ten more views a fraction of a pixel apart, which smooths every edge. Each frame adds only what moves, its shadows, and the light on the floor. Soft things (shadows, ripples, reflections) are worked out at half size, sharp things at full size |
| 1 | most phones | the same with fewer plants and 30 frames a second |
| 0 | machines without real graphics | the same again, with smaller textures and a small picture |

If even the smallest picture is too slow, it starts again one level lower and remembers that for a day.

If the page ever dies while starting, the next visit begins one level lower, and below the lowest it keeps to the still picture. [check.html](https://arcjn.github.io/check.html) runs the pond one piece at a time and says which piece a device can't handle.

Add `?level=0` to `?level=3` to the address to see any of them, for example [arcjn.github.io/?level=1](https://arcjn.github.io/?level=1).

## Licences

three.js is MIT. Barlow, Barlow Condensed, Titan One and Baloo 2 are under the SIL Open Font License. The licence files sit beside them.
