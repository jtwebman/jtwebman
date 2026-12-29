// Runs the river on the homepage and in the page banners, and tilts the game art.
// Every page works without this file: the projects are a plain list and the banners are a dusk sky.
const still = matchMedia('(prefers-reduced-motion: reduce)');
const walk = document.querySelector('.walk');
const canvas = document.querySelector('canvas.river');
if (canvas) {
  // After the first paint, so the words never wait for the river.
  requestAnimationFrame(() => setTimeout(() => launch().catch(error => (console.warn('No river:', error.message), plain()))));
}

// Where the river can't run, a picture of it stands in.
const plain = () => canvas.parentElement.classList.add('pictured');

async function launch() {
  const stops = [...document.querySelectorAll('.stops li')];
  const r = await import('./river.js');
  const names = stops.length ? stops.map(li => li.dataset.name) : canvas.dataset.names.split(',');
  // Which bridge each buoy floats by, counting from 1 at St. Johns.
  const spots = (stops.length ? stops.map(li => li.dataset.bridge) : canvas.dataset.spots.split(',')).map(Number);
  const river = await r.openRiver(canvas, names, spots);
  if (!river) return plain();

  let paused = still.matches;
  let seen = true;
  let time = 20;
  let last = 0;
  let slow = 0;
  let queued = false;
  let over = false;
  const pointer = [0, 0];
  const sway = [0, 0];
  // Look around with the mouse: gentle near the middle, and up to about 35 degrees at either side.
  const pan = () => Math.sign(sway[0]) * Math.abs(sway[0] * 2) ** 1.5 * 0.62;
  const scene = !walk ? bannerScene() : still.matches ? pictureScene() : rideScene();

  function frame(now) {
    queued = false;
    const took = last ? (now - last) / 1000 : 0;
    const dt = Math.min(0.1, took);
    last = now;
    if (!paused) time += dt;
    for (const i of [0, 1]) sway[i] += (pointer[i] - sway[i]) * (1 - Math.exp(-dt * 4));
    const moving = scene(dt);
    // Two seconds of slow frames in a row lower the resolution one step, or a big one under ten frames a
    // second. If it still crawls at the lowest, the picture takes over.
    slow = took > 0.026 ? slow + took : 0;
    if (slow > 2) {
      slow = 0;
      if (!river.ease(took > 0.1 ? 0.6 : 0.8) && took > 0.1) return giveUp();
    }
    if (!paused || moving) wake();
    else last = 0;
  }
  function wake() {
    if (queued || !seen || document.hidden || over) return;
    queued = true;
    requestAnimationFrame(frame);
  }
  // Back to the page as it is without the river, at the same project.
  function giveUp() {
    if (over) return;
    over = true;
    plain();
    canvas.classList.remove('afloat');
    if (button) button.hidden = true;
    if (!walk?.matches('.live')) return;
    // Browsers move the page themselves when something above it shrinks. We do it here instead.
    document.documentElement.style.overflowAnchor = 'none';
    const next = walk.nextElementSibling;
    const rest = next.getBoundingClientRect().top;
    const near = stops[[...walk.querySelectorAll('.jump li a')].findIndex(a => a.ariaCurrent)];
    walk.classList.remove('live', 'riding');
    document.body.classList.remove('ashore');
    for (const it of [walk, ...walk.querySelectorAll('.hero, .veil, .stops li')]) it.removeAttribute('style');
    walk.querySelector('.jump ol').replaceChildren();
    const settle = () => {
      if (rest < innerHeight) scrollBy({ top: next.getBoundingClientRect().top - rest, behavior: 'instant' });
      else near?.scrollIntoView({ behavior: 'instant' });
    };
    // The browser can put the old position back a frame later, so set ours again after it.
    settle();
    requestAnimationFrame(() => (settle(), requestAnimationFrame(settle)));
  }
  // A phone can take the graphics back while the page is open.
  canvas.addEventListener('webglcontextlost', giveUp);

  new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    last = 0;
    wake();
  }).observe(canvas);
  for (const event of ['scroll', 'resize', 'visibilitychange']) addEventListener(event, wake, { passive: true });
  document.addEventListener('visibilitychange', () => ((last = 0), wake()));
  if (matchMedia('(hover: hover)').matches) {
    addEventListener('pointermove', e => {
      if (paused) return;
      pointer[0] = e.clientX / innerWidth - 0.5;
      pointer[1] = e.clientY / innerHeight - 0.5;
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => (pointer[0] = pointer[1] = 0));
  }

  const button = document.querySelector('.pause');
  if (button) {
    const label = () => (button.textContent = paused ? 'Play motion' : 'Pause motion');
    button.hidden = false;
    button.onclick = () => ((paused = !paused), label(), (last = 0), wake());
    label();
  }
  canvas.classList.add('afloat');
  wake();

  // A slow drift past one bridge.
  function bannerScene() {
    const { bridge, back, high, yaw = 0, view = 40 } = Object.fromEntries(Object.entries(canvas.dataset).map(([k, v]) => [k, Number(v)]));
    return () => {
      const down = Math.min(1, scrollY / innerHeight);
      const s = river.bridges[bridge - 1].s - back - 14 * Math.cos(time * 0.05) + down * 40;
      river.draw({ s, place: bridge, time, high: high + down * 4, yaw: yaw + pan() * 0.6, pitch: 0.05 - sway[1] * 0.02, view: innerWidth < 700 ? view + 14 : view, ride: false });
      return false;
    };
  }

  // With reduced motion the homepage is one still picture, and the projects stay a plain list.
  function pictureScene() {
    return () => (river.draw(heroView(time)), false);
  }
  function heroView(time) {
    const tall = innerHeight > innerWidth;
    return { s: river.stops[0] - 250, place: 0, time, yaw: tall ? 0.02 : -0.2, pitch: tall ? 0.02 : 0.075, view: tall ? 60 : 46 };
  }

  function rideScene() {
    walk.classList.add('live');
    const { clamp, lerp, smooth } = r;
    const [hero, tally, veil, stage] = ['.hero', '.tally', '.veil', '.stage'].map(q => walk.querySelector(q));
    const marks = [river.stops[0] - 250, ...river.stops, Math.min(river.end, river.bridges.at(-1).s + 420)];
    const riverAt = place => lerp(marks[place | 0], marks[(place | 0) + 1], place % 1);
    // The boat slows for every buoy, and for two ships: the Oregon Maritime Museum and the submarine.
    const [MUSEUM, SUB] = [6.52, 9.52];
    const halts = [...spots.map((b, stop) => ({ s: marks[b], stop })), { s: riverAt(MUSEUM) }, { s: riverAt(SUB) }].sort((a, b) => a.s - b.s);
    const places = [marks[0], ...halts.map(h => h.s), marks.at(-1)];
    // How many bridges along we are: 2.5 is halfway from the second to the third.
    const bridgeAt = s => {
      let i = 1;
      while (i < marks.length - 1 && marks[i] < s) i++;
      return i - 1 + clamp((s - marks[i - 1]) / (marks[i] - marks[i - 1]));
    };
    // How far to scroll to each, in screens: a little more where the river is longer.
    const at = [0];
    for (let i = 1; i < places.length; i++) at.push(at[i - 1] + 0.8 + Math.min(1.1, (places[i] - places[i - 1]) / 4000));
    const legOf = stops.map((_, k) => halts.findIndex(h => h.stop === k) + 1);
    const total = at.at(-1) + 0.2;
    walk.style.height = `${(total + 1) * 100}lvh`;
    const scrolled = () => Math.max(0, scrollY - walk.offsetTop) / stage.offsetHeight;
    const go = (i, behavior = 'instant') => scrollTo({ top: walk.offsetTop + at[legOf[i]] * stage.offsetHeight + 1, behavior });

    // The jump bar: every project by name, along the top.
    const bar = walk.querySelector('.jump ol');
    const jumps = stops.map((li, i) => {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = `#stop-${i + 1}`;
      link.textContent = li.dataset.name;
      link.onclick = event => (event.preventDefault(), go(i));
      item.append(link);
      bar.append(item);
      li.addEventListener('focusin', event => !over && event.target.matches(':focus-visible') && go(i));
      return link;
    });

    let where = null;
    let screen = stage.offsetHeight;
    let shown = -1;
    let speed = 0;
    let said = '';
    return dt => {
      // Turning a phone changes how far a screen is, so hold our place on the river.
      if (stage.offsetHeight !== screen) {
        screen = stage.offsetHeight;
        if (where !== null && where < total) scrollTo({ top: walk.offsetTop + where * screen, behavior: 'instant' });
      }
      const goal = scrolled();
      if (where === null || paused || Math.abs(goal - where) > 2.5) where = goal;
      const before = where;
      where += (goal - where) * (1 - Math.exp(-dt * 5));
      const settled = Math.abs(goal - where) < 0.0005;
      let i = 1;
      while (i < at.length - 1 && at[i] < where) i++;
      const part = clamp((where - at[i - 1]) / (at[i] - at[i - 1]));
      // Wait at each stop, then run to the next.
      const wait = [i > 1 ? 0.24 : 0, i <= halts.length ? 0.24 : 0];
      const t = smooth(clamp((part - wait[0]) / (1 - wait[0] - wait[1])));
      const s = lerp(places[i - 1], places[i], t);
      const place = bridgeAt(s);
      const near = clamp(halts[i - 1]?.stop >= 0 ? (part - 0.55) / 0.3 : 0) + clamp(halts[i - 2]?.stop >= 0 ? (0.45 - part) / 0.3 : 0);
      const fast = dt ? Math.abs(where - before) / dt : 0;
      speed += (clamp(fast * 1.6) * (t > 0 && t < 1 ? 1 : 0) - speed) * (1 - Math.exp(-dt * 3));
      const down = smooth(clamp(where / 0.9));
      const start = heroView(time);
      const tall = innerHeight > innerWidth;
      const calm = smooth(clamp(near));
      // Turn toward the sternwheeler, then the submarine at OMSI.
      const glance = (at, wide) => smooth(clamp(1.25 - Math.abs(place - at) / wide));
      const ship = glance(MUSEUM, 0.34);
      const sub = glance(SUB, 0.36);
      // Look toward downtown while we pass it.
      const city = smooth(clamp((place - 4.8) / 0.9)) * smooth(clamp((8.8 - place) / 0.9));
      river.draw({
        s, place, time, speed,
        yaw: lerp(start.yaw, tall ? calm * 0.14 + ship * 0.36 - sub * 0.68 : city * (innerHeight < 480 ? 0.06 : 0.13) + calm * 0.05 + ship * 0.12 - sub * 0.6, down) + pan() * (1 - 0.5 * sub),
        pitch: lerp(start.pitch, tall ? lerp(0.02, -0.17, calm) : 0.045, down) - sway[1] * 0.04,
        view: lerp(start.view, tall ? 60 : 50, down),
      });

      hero.style.opacity = 1 - clamp(where / 0.45);
      hero.style.visibility = where > 0.45 ? 'hidden' : '';
      veil.style.opacity = clamp((where - total + 0.62) / 0.3);
      walk.classList.toggle('riding', where > 0.3);
      walk.style.setProperty('--riding', clamp((where - 0.3) * 5) * clamp((total - 0.7 - where) * 6));
      document.body.classList.toggle('ashore', where > total - 0.5);

      const bridge = river.bridges[clamp(Math.round(place) - 1, 0, river.bridges.length - 1)];
      const sight = ship > 0.7 ? ['Oregon Maritime Museum', 'Sternwheeler Portland, 1947'] : sub > 0.7 ? ['USS Blueback, 1959', 'Submarine at OMSI'] : null;
      const label = sight || [`${bridge.name}, ${bridge.year}`, ''];
      if (said !== label[0]) {
        said = label[0];
        tally.children[0].textContent = label[0];
        tally.children[1].textContent = label[1];
      }
      stops.forEach((li, k) => {
        const leg = legOf[k];
        const off = where - at[leg];
        const reach = off < 0 ? at[leg] - at[leg - 1] : at[leg + 1] - at[leg];
        const show = 1 - smooth(clamp((Math.abs(off) / reach - 0.22) / 0.12));
        li.style.visibility = show > 0.01 ? 'visible' : '';
        li.style.opacity = show;
        li.style.setProperty('--off', (1 - show) * Math.sign(-off || 1));
        if (show > 0.5) {
          jumps[k].setAttribute('aria-current', 'true');
          // On a phone the names are a strip that slides along with the boat.
          if (shown !== k) bar.scrollTo({ left: jumps[k].offsetLeft - (bar.clientWidth - jumps[k].offsetWidth) / 2, behavior: 'smooth' });
          shown = k;
        } else jumps[k].removeAttribute('aria-current');
      });
      return !settled;
    };
  }
}

// The copyright years keep up on their own.
const year = new Date().getFullYear();
if (year > 2026) document.querySelector('.year').textContent = `2026–${year}`;

// Game art leans toward the pointer.
if (!still.matches && matchMedia('(hover: hover)').matches) {
  for (const art of document.querySelectorAll('.tilt')) {
    art.addEventListener('pointermove', e => {
      const box = art.getBoundingClientRect();
      art.style.setProperty('--x', ((e.clientX - box.left) / box.width - 0.5).toFixed(3));
      art.style.setProperty('--y', ((e.clientY - box.top) / box.height - 0.5).toFixed(3));
    });
    art.addEventListener('pointerleave', () => {
      art.style.removeProperty('--x');
      art.style.removeProperty('--y');
    });
  }
}
