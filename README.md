# arcjn.github.io

My website: a roadside pond with a neon 404 on the wall behind it, drawn in real time in the browser.
Live at https://arcjn.github.io. Any address that doesn't exist here shows the same pond, with a real 404 code.

- **Send the frog** and he dives for the missing page.
- **Switch to day** and the neon goes out, the sun comes through the leaves and the lotus opens.
- **Tap the water** to make rings. The fish notice.

Links straight to either version: [night](https://arcjn.github.io/#night), [day](https://arcjn.github.io/#day).
The first version of this site, a flat cartoon, is kept at [/cartoon.html](https://arcjn.github.io/cartoon.html).

## How it is made

No build step and no outside requests. The only library is [three.js](https://threejs.org), kept in `assets`.

| File | What it does |
| --- | --- |
| `index.html`, `404.html` | The page. Both are the same file |
| `assets/page.js`, `page.css` | The words, the buttons and the night/day switch |
| `assets/main.js` | The scene: lights, materials, water, animals, camera effects |
| `assets/tex` | Brick, asphalt and puddle textures |
| `assets/models` | Frog, duck, turtle, log, dragonfly, fish and lotus |
| `assets/night.jpg`, `day.jpg` | Shown while loading, and where 3D isn't available |

## What the scene is built to

The main numbers sit together in `SPEC` at the top of `assets/main.js`.

| # | Point | Setting |
| --- | --- | --- |
| 1 | Normal maps on road and brick | strength 0.6 |
| 2 | Roughness | dry asphalt 0.85, puddles 0.08, irregular edges |
| 3 | Soft shadows | main light 1 m wide, sharp at contact and softer with distance |
| 4 | Ambient occlusion | 0.4 m radius, ambient light only |
| 5 | Fog | density 0.02 per metre, seen mainly as beams under the lamps |
| 6 | Bloom | neon 5 times white, only pixels above white glow, low amount |
| 7 | Tone mapping | AgX, with its own exposure for night and day |
| 8 | Main light | one warm light from the side, 4 times the cool blue fill |
| 9 | Neon | every sign has lights of its own colour |
| 10 | Reflections | puddles and pond mirror the signs and windows |
| 11 | Composition | brightest area behind the frog, darker edges |
| 12 | Night colours | deep blue, warm amber, one red |
| 13 | Day colours | one pink lotus in the light, the rest green, brown and gold |
| 14 | Fish depth | 10 to 40 cm, greener and fainter with depth |
| 15 | Refraction | things under water look a quarter shallower and wobble |
| 16 | Fish colour | dark backs, pale bellies, silver flashes in turns |
| 17 | Fish movement | six fish that flick, glide and pause, each on its own timing |
| 18 | Surfacing | now and then, with rings that fade within a metre |
| 19 | Flies | 26, brightest when a sunbeam is behind them |
| 20 | Dragonfly | hovers, darts and stops, wings drawn as a blur |
| 21 | No glow | daytime insects stay below white. Fireflies only at night |
| 22 | Frog | skin roughness 0.25, pulsing throat, pad dips under him |
| 23 | Duck | matte feathers, 40 degree wake |
| 24 | Turtle | dry shell, wet edge near the waterline |
| 25 | Contact | reflections, a dark contact line and ripples where animals meet water |

## Licences

three.js is MIT. Barlow, Barlow Condensed, Titan One and Baloo 2 are under the SIL Open Font License. The licence files sit beside them.
