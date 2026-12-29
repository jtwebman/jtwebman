# jtwebman.com

My website. Plain HTML, CSS and JavaScript in `site/`, with no framework, packages or build.

The homepage is a boat ride up the Willamette through Portland: the real river, its 12 bridges, and a
project on each of six buoys.

## Work on it

```sh
node tools/serve.mjs         # http://localhost:4321
node tools/check.mjs         # links, anchors, matching headers and footers, the contact form
node tools/update-trees.mjs  # replant the trees from GitHub (needs the gh CLI, signed in)
```

| Where | What |
| --- | --- |
| `site/*.html` | The pages. The header and footer are copied into each one. |
| `site/css/site.css` | All the styles, light and dark. |
| `site/js/site.js` | Scrolling, the project panels, the page banners and the tilting game art. |
| `site/js/river.js` | The renderer, in raw WebGL2. Also the light through the night. |
| `site/js/boats.js` | The boat we ride in, the buoys and the hull of the submarine at OMSI. |
| `site/js/ships.js` | The moored ships: the Oregon Maritime Museum's sternwheeler, USS Blueback and LCI 713. |
| `site/js/shaders.js` | The GPU programs: sky, water, city, steel, trees. |
| `site/js/bridges.js` | The 12 bridges, from their real positions, spans and heights. |
| `site/js/world.js` | Unpacks the map, builds the docks and plants the trees. |
| `site/js/art.js` | Draws the trees, buoy labels, waves and noise. |
| `site/js/contributions.js` | GitHub contributions per day. Written by `update-trees.mjs`. |
| `site/data/portland.bin` | River, docks, buildings, streets, woods and land height. Written by `build-map.mjs`. |

To add a project, add a row to `projects.html` and to the `ld+json` list at the top of it, which is for search
engines. The homepage only has the best
six. To change one, edit its `<li>` in `.stops` in `index.html`, newest first. `data-bridge` is the bridge
its buoy floats by, from 1 (St. Johns) to 12 (Sellwood). The other pages list the buoys on their `<canvas>`.

`node tools/build-map.mjs <folder>` downloads the map again and repacks it. Only run it to change the map.

## Search and link previews

Each page has its own title, description and `ld+json` facts, and a 1200 by 630 picture for Slack and social media
in `site/img/og*.jpg`. `check.mjs` makes sure none go missing. New pages also go in `sitemap.xml`.

## Map data

River, docks, buildings, streets and woods: © OpenStreetMap contributors, under the ODbL. The footer credit has
to stay. Land height, including Mount Hood: Terrain Tiles on AWS.

## Hosting

- **Site:** Netlify, which deploys when GitHub gets a push. Settings are in `netlify.toml`.
- **Contact form:** Netlify Forms, in the Netlify dashboard under Forms, named `contact`.
- **DNS:** DigitalOcean. **Domain:** Namecheap. **Email:** Hover.
