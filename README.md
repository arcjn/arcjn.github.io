# arcjn.github.io

My website: a clear pond with an inflatable 404 floating in it, drawn in real time in the browser.
Live at https://arcjn.github.io. Any address that doesn't exist here shows the same pond, with a real 404 code.

- **Click the frog** and he dives for the missing page.
- **Click the moon** in the corner and night falls: the 404 lights up, the flowers close and the moon shows in the water. The sun brings the day back.
- **Tap the water** to make rings. The fish notice.

Links straight to either version: [day](https://arcjn.github.io/#day), [night](https://arcjn.github.io/#night).
The first version of this site, a flat cartoon, is kept at [/cartoon.html](https://arcjn.github.io/cartoon.html).

## How it is made

No build step and no outside requests. The only library is [three.js](https://threejs.org), kept in `assets`.

| File | What it does |
| --- | --- |
| `index.html`, `404.html` | The page. Both are the same file |
| `assets/page.js`, `page.css` | Clicks and taps, and the day/night switch. There are no words on the picture |
| `assets/main.js` | The scene: lights, materials, water, animals, camera effects |
| `assets/frog.js` | The frog's skeleton and how he jumps, swims and lands |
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
| Koi | six, 10 to 40 cm deep. They flick, glide and pause, each on its own timing, and one surfaces now and then |
| Rings | fade within a metre |
| Frog | 17 bones. His feet stay planted while he turns, crouches and pushes off; the flight is free fall at 9.81 m/s², and under water only his kicks move him. Skin roughness from 0.25, wetter after a swim |
| Splash | drops on plain ballistic paths, bubbles that rise, froth and rings that fade |
| Duck | matte feathers, 40 degree wake |
| Turtle | dry shell, wet edge near the waterline |
| Dragonfly and flies | the dragonfly hovers, darts and stops. 26 flies, brightest with the sun behind them. Fireflies only at night |

## Licences

three.js is MIT. Barlow, Barlow Condensed, Titan One and Baloo 2 are under the SIL Open Font License. The licence files sit beside them.
