// The GPU programs. Colors are linear light, and brighter than 1 where something glows.
const shared = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform mat4 view;
uniform vec3 eye, right, ahead;
uniform vec3 zenith, horizon, band, sunDir, sunColor, keyDir, keyColor, ambient, moonDir;
uniform float night, haze, time, stars, mirror;
uniform vec2 screen, lens; // pixels; tangent of half the view, wide and tall
vec3 skyBase(vec3 d) {
  float e = max(d.y, 0.);
  vec3 c = mix(horizon, zenith, 1. - exp(-e * 4.2));
  float side = clamp(dot(normalize(d.xz + 1e-5), normalize(sunDir.xz)) * .5 + .5, 0., 1.);
  c += sunColor * (pow(side, 5.) * exp(-e * 6.) * .55 + pow(side, 40.) * exp(-e * 11.) * .9);
  c += band * pow(1. - side, .7) * exp(-pow((e - .15) / .1, 2.));
  c += vec3(.085, .05, .026) * night * exp(-e * 10.);
  return c;
}
vec3 foggy(vec3 c, vec3 p) {
  vec3 v = p - eye;
  float d = length(v);
  float thick = haze * mix(1., .35, smoothstep(0., 160., max(p.y, 0.)));
  return mix(skyBase(vec3(v.x, max(v.y, 0.), v.z) / d), c, exp(-pow(d * thick, 1.25)));
}
vec3 lit(vec3 n) {
  float up = n.y * .5 + .5;
  return ambient * mix(.45, 1.1, up) + keyColor * max(dot(n, keyDir), 0.) + vec3(.05, .033, .02) * night * (1.3 - up);
}
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
`;
const vert = body => `${shared}${body}`;
const frag = body => `${shared}out vec4 color;\n${body}`;

const full = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.;
  gl_Position = vec4(uv * 2. - 1., 1., 1.);
}`;

export const sky = [full, frag(`
in vec2 uv;
uniform sampler2D noise;
void main() {
  vec2 q = (uv * 2. - 1.) * lens;
  vec3 up = cross(right, ahead);
  vec3 d = normalize(ahead + right * q.x + up * q.y);
  d.y *= mirror;
  vec3 c = skyBase(d);
  float e = max(d.y, 0.);
  // Stars, fixed to the sky.
  vec2 cell = vec2(atan(d.z, d.x) * 130., d.y * 170.);
  vec2 id = floor(cell);
  float h = hash(id);
  float r = length(fract(cell) - .5 - .3 * (vec2(hash(id + 7.), hash(id + 9.)) - .5));
  float star = step(.982, h) * smoothstep(.16, .0, r) * (.35 + 14. * pow(fract(h * 91.), 9.));
  c += star * stars * smoothstep(.03, .3, e) * vec3(.8, .9, 1.);
  // The moon, with its darker seas.
  float m = dot(d, moonDir);
  float disc = smoothstep(.99991, .99993, m);
  vec3 side = normalize(cross(moonDir, vec3(0, 1, 0)));
  vec2 face = vec2(dot(d, side), d.y - moonDir.y) * 55.;
  float seas = texture(noise, face * .32 + .2).r;
  c += stars * (disc * mix(3.2, 7., smoothstep(.3, .6, seas)) * vec3(1., .95, .84) + vec3(.2, .24, .32) * (exp((m - 1.) * 900.) * .5 + exp((m - 1.) * 60.) * .16));
  // The sun.
  float s = dot(d, sunDir);
  c += sunColor * (smoothstep(.99990, .99994, s) * 60. + exp((s - 1.) * 700.) * 1.6 + exp((s - 1.) * 45.) * .4);
  // Thin high cloud, lit from below at either end of the night.
  vec2 p = d.xz / (e + .16) * .13 + time * .00035;
  float n = texture(noise, p).r * .6 + texture(noise, p * vec2(2.1, 3.3) + .3).g * .3 + texture(noise, p * 7.).b * .1;
  float cloud = smoothstep(.54, .86, n) * smoothstep(.0, .12, e);
  float near = clamp(dot(normalize(d.xz + 1e-5), normalize(sunDir.xz)) * .5 + .5, 0., 1.);
  vec3 glow = horizon * .8 + band * 1.4 + sunColor * pow(near, 3.) * .8 + vec3(.022, .015, .01) * night;
  c = mix(c, glow, cloud * .62);
  color = vec4(c, 1.);
}`)];

export const land = [vert(`
layout(location = 0) in vec2 corner;
layout(location = 1) in vec2 tile;
uniform sampler2D heights;
uniform vec4 map; // x, z, step, metres per picture cell
uniform vec2 size;
out vec3 at, normal;
float high(ivec2 c) { return texelFetch(heights, clamp(c, ivec2(0), ivec2(size) - 1), 0).r; }
void main() {
  ivec2 c = ivec2(corner + tile);
  at = vec3(map.x + float(c.x) * map.z, high(c), map.y + float(c.y) * map.z);
  normal = normalize(vec3(high(c - ivec2(1, 0)) - high(c + ivec2(1, 0)), 2. * map.z, high(c - ivec2(0, 1)) - high(c + ivec2(0, 1))));
  gl_Position = view * vec4(at, 1.);
}`), frag(`
in vec3 at, normal;
uniform sampler2D ground, noise;
uniform vec4 map;
uniform vec2 pictured;
void main() {
  if (at.y < 0.) discard;
  vec2 q = (at.xz - map.xy) / map.w / pictured;
  vec3 g = q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1. ? vec3(0) : texture(ground, q).rgb;
  if (g.r > .5) discard;
  float n = texture(noise, at.xz / 61.).r, fine = texture(noise, at.xz / 11.).g, wide = texture(noise, at.xz / 700.).b;
  float woods = smoothstep(.6, .9, g.g), grass = smoothstep(.2, .4, g.g) * (1. - woods);
  float street = smoothstep(.25, .45, g.b);
  // Neighborhoods read as roofs and tree tops from far off, woods as a rough canopy.
  float town = (1. - woods) * (1. - grass);
  vec3 base = mix(vec3(.05, .055, .04), vec3(.085, .08, .07), smoothstep(.4, .65, n)) * (.6 + fine * .8);
  base = mix(base, vec3(.03, .055, .022) * (.5 + fine), grass);
  base = mix(base, vec3(.012, .026, .015) * (.35 + n * 1.4 + fine * .5), woods);
  base = mix(base, vec3(.03), street);
  vec3 bump = normalize(normal + vec3(n - .5, 0., texture(noise, at.xz / 61. + .37).r - .5) * (woods * 1.3 + town * .25));
  vec3 c = base * lit(bump);
  c += vec3(1., .6, .3) * night * street * .045;
  c += vec3(1., .66, .36) * night * town * .006 * (1. + wide);
  color = vec4(foggy(c, at), 1.);
}`)];

export const bank = [vert(`
layout(location = 0) in vec3 p;
layout(location = 1) in vec4 n;
out vec3 at, normal;
out float wall;
void main() { at = p; normal = n.xyz; wall = n.w; gl_Position = view * vec4(p, 1.); }`), frag(`
in vec3 at, normal;
in float wall;
uniform sampler2D noise;
void main() {
  if (at.y < 0.) discard;
  vec2 q = vec2(at.x + at.z, at.y * 1.4);
  float a = texture(noise, q / 9.).a, b = texture(noise, q / 31.).r, c1 = texture(noise, at.xz / 4.).a;
  vec3 rock = mix(vec3(.035, .034, .03), vec3(.13, .125, .11), a * b * 1.8);
  rock = mix(rock, vec3(.03, .045, .018) * (.5 + c1), smoothstep(.45, .7, b + at.y * .05));
  vec3 slab = vec3(.17, .165, .15) * (.55 + b * .6) * (1. - .35 * smoothstep(.93, .97, fract((at.x + at.z) / 9.)));
  vec3 wood = mix(vec3(.07, .055, .04), vec3(.17, .145, .115), a * .7 + b * .5) * (.75 + .25 * step(.12, fract((normal.y > .5 ? at.x * .8 + at.z * .6 : at.x + at.z) / .32)));
  vec3 base = wall > 2.5 ? vec3(.06, .047, .035) * (.6 + a) : wall > 1.5 ? wood : mix(rock, slab, wall);
  base *= mix(.35, 1., smoothstep(.25, 1.6, at.y + a * .6)); // wet at the foot
  vec3 n = normalize(normal + (vec3(a, b, c1) - .5) * max(1. - wall, 0.));
  color = vec4(foggy(base * lit(n) + base * night * vec3(.05, .032, .018), at), 1.);
}`)];

export const building = [vert(`
layout(location = 0) in vec3 p;
layout(location = 1) in vec2 n;
layout(location = 2) in vec4 f; // along, up, random, height
out vec3 at, normal;
out vec2 wall;
flat out vec2 kind;
void main() {
  at = p; wall = f.xy; kind = f.zw;
  normal = dot(n, n) < .01 ? vec3(0, 1, 0) : vec3(n.x, 0, n.y);
  gl_Position = view * vec4(p, 1.);
}`), frag(`
in vec3 at, normal;
in vec2 wall;
flat in vec2 kind;
uniform sampler2D noise;
float box(float f, float half_, float w) { return clamp((half_ - abs(f - .5)) / w + .5, 0., 1.); }
void main() {
  if (at.y < 0.) discard;
  float seed = kind.x, high = kind.y;
  bool roof = normal.y > .5;
  float r1 = fract(seed * 17.31), r2 = fract(seed * 57.7), r3 = fract(seed * 133.1);
  bool pink = seed > 1.5, tower = high > 45., home = high < 9.;
  bool glass = tower && r1 > .45 && !pink;
  vec3 skin = r2 < .33 ? vec3(.15, .065, .045) : r2 < .66 ? vec3(.24, .22, .19) : vec3(.12, .125, .13);
  if (home) skin = mix(vec3(.28, .27, .24), vec3(.12, .14, .15), r1) * (.7 + r3 * .6);
  if (pink) skin = vec3(.34, .17, .14);
  if (glass) skin = vec3(.05, .07, .08);
  float grime = texture(noise, vec2(wall.x, wall.y * .35) / 43. + seed).r;
  vec3 v = normalize(eye - at);
  vec3 c;
  if (roof) c = vec3(.07, .07, .068) * (.6 + grime) * lit(normal);
  else {
    vec2 room = glass || pink ? vec2(1.6, 3.7) : home ? vec2(3.4, 3.) : vec2(2.6 + r3 * 1.8, 3.5);
    vec2 size = glass || pink ? vec2(.45, .38) : home ? vec2(.17, .24) : vec2(.24 + r1 * .16, .28);
    vec2 g = wall / room, id = floor(g), f = fract(g);
    vec2 w = max(fwidth(g), 1e-4);
    float pane = box(f.x, size.x, w.x) * box(f.y, size.y, w.y);
    float even = 4. * size.x * size.y;
    float far = smoothstep(.45, 1.1, max(w.x, w.y));
    pane = mix(pane, even, far) * step(.4, wall.y);
    // Which rooms have the lights on: whole floors in offices, single rooms at home.
    float group = tower ? 5. : 2.;
    float h = hash(vec2(floor(id.x / group) + seed * 91., id.y + seed * 13.));
    float some = hash(id + seed * 37.);
    float want = (home ? .24 : tower ? .3 : .17) * (.4 + r3);
    float on = step(1. - want, h * .6 + some * .4 + .12);
    vec3 lamp = mix(vec3(1., .56, .24), vec3(.82, .92, 1.), step(home ? .94 : .74, fract(h * 7.3 + r2)));
    lamp *= .35 + 1.1 * fract(some * 31.7);
    vec3 shown = mix(lamp * on, vec3(.9, .68, .46) * want * .62, far);
    float bounce = pow(1. - clamp(dot(v, normal), 0., 1.), 4.) * .85 + .1;
    vec3 seen = skyBase(reflect(-v, normal)) * bounce * (glass ? 1.3 : .8);
    c = mix(skin * (.65 + grime * .7) * lit(normal), vec3(.008) + seen, pane);
    c += shown * pane * night * 1.15;
    // Street light washes up the first floors, and a shopfront glows here and there.
    c += (skin + .02) * vec3(1., .62, .34) * night * .35 * exp(-wall.y / 9.);
    if (!home) c += vec3(1., .7, .42) * night * .5 * step(.72, hash(vec2(floor(wall.x / 7.), seed * 9.))) * box(fract(wall.x / 7.), .42, .03) * box(wall.y / 4.2, .33, .04);
    if (tower) c += vec3(1., .85, .65) * night * .28 * smoothstep(high - 5., high - .5, wall.y) * step(.5, r3);
  }
  color = vec4(foggy(c, at), 1.);
}`)];

export const beam = [vert(`
layout(location = 0) in vec3 cube;
layout(location = 1) in vec3 face;
layout(location = 2) in vec3 a;
layout(location = 3) in vec3 b;
layout(location = 4) in vec2 size;
layout(location = 5) in vec4 paint;
uniform vec2 axis;
out vec3 at, normal;
out float cover;
flat out vec4 coat;
void main() {
  vec3 d = b - a;
  float span = length(d);
  d /= span;
  vec3 t = vec3(-axis.y, 0., axis.x);
  vec3 side = abs(d.y) > .9 ? normalize(t - d * dot(t, d)) : normalize(cross(vec3(0, 1, 0), d));
  if (dot(side, t) < 0.) side = -side;
  vec3 up = cross(d, side);
  float far = max(4., distance(eye, (a + b) * .5));
  vec2 s = max(size, vec2(far * lens.y * 1.5 / screen.y)); // never thinner than a pixel, only fainter
  cover = clamp(size.x / s.x, 0., 1.) * clamp(size.y / s.y, 0., 1.);
  cover = max(cover, .16);
  at = mix(a, b, cube.z + .5) + side * cube.x * s.x + up * cube.y * s.y;
  normal = side * face.x + up * face.y + d * face.z;
  coat = paint;
  gl_Position = view * vec4(at, 1.);
}`), frag(`
in vec3 at, normal;
in float cover;
flat in vec4 coat;
uniform sampler2D noise;
void main() {
  if (at.y < 0.) discard;
  float rust = texture(noise, vec2(at.x + at.z, at.y) / 13.).r;
  float wet = smoothstep(.2, 2.2, at.y + rust);
  vec3 base = coat.rgb * (.72 + rust * .5) * mix(.45, 1., wet);
  vec3 c = base * lit(normal);
  // Floodlights shine up the steel, and the road lights catch everything near the deck.
  c += coat.a * night * coat.rgb * vec3(1., .8, .58) * (1.05 - normal.y * .75) * .62;
  c += base * night * vec3(.3, .19, .1) * (.55 + .45 * normal.y);
  color = vec4(foggy(c, at), mirror < 0. ? 1. : cover);
}`)];

export const tree = [vert(`
layout(location = 0) in vec4 p; // x, y, z, height
layout(location = 1) in vec4 leaf; // picture, color
out vec2 uv;
out vec3 at, tint;
flat out float turn;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  float wide = p.w * (leaf.x < 2.5 ? .5 : leaf.x < 5.5 ? .62 : .5);
  vec2 to = normalize(p.xz - eye.xz);
  vec3 side = vec3(-to.y, 0., to.x);
  turn = fract(p.x * .731) < .5 ? -1. : 1.;
  float sway = sin(time * .9 + p.x * .3 + p.z * .2) * .006 * p.w * q.y * q.y;
  at = p.xyz + side * ((q.x - .5) * wide + sway) + vec3(0, q.y * p.w, 0);
  uv = vec2(((turn > 0. ? q.x : 1. - q.x) + leaf.x) / 8., 1. - q.y);
  uv.x = mix((leaf.x + .5) / 8., uv.x, .985);
  tint = leaf.yzw;
  gl_Position = view * vec4(at, 1.);
}`), frag(`
in vec2 uv;
in vec3 at, tint;
flat in float turn;
uniform sampler2D art;
void main() {
  if (at.y < 0.) discard;
  vec4 t = texture(art, uv);
  vec2 px = uv * vec2(2048., 512.);
  float shrink = max(0., .5 * log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px)))));
  float a = t.a * (1. + shrink * .32);
  a = clamp((a - .42) / max(fwidth(a), .02) + .5, 0., 1.);
  if (a < .06) discard;
  vec3 shade = t.rgb / max(t.a, .05);
  float x = (fract(uv.x * 8.) - .5) * 2. * turn;
  vec2 to = normalize(at.xz - eye.xz);
  vec3 n = normalize(vec3(-to.y, 0., to.x) * x * .8 - vec3(to.x, 0., to.y) * .55 + vec3(0, .5, 0));
  vec3 base = tint * shade * shade * 2.6;
  vec3 c = base * lit(n) * mix(.45, 1.1, 1. - uv.y);
  c += base * night * vec3(.26, .16, .08) * uv.y * .5;
  color = vec4(foggy(c, at), mirror < 0. ? 1. : a);
}`)];

export const lamp = [vert(`
layout(location = 0) in vec3 p;
layout(location = 1) in vec4 c;
out vec3 glow;
void main() {
  gl_Position = view * vec4(p, 1.);
  float d = max(gl_Position.w, 1.);
  float real = c.w * .95 * screen.y / lens.y / d;
  float size = clamp(real, 1.7, 44.);
  float fade = exp(-pow(d * haze * .8, 1.25));
  glow = c.rgb * night * fade * min(1., pow(real / size, 1.1)) * 15. * mix(1., .5, smoothstep(12., 44., size));
  if (p.y < 0. || d > 9000.) glow = vec3(0);
  gl_PointSize = size;
}`), frag(`
in vec3 glow;
void main() {
  float r = length(gl_PointCoord - .5) * 2.;
  float g = max(0., 1. - r);
  color = vec4(glow * (pow(g, 4.) * 1.5 + .06 * g * g), 0.);
}`)];

export const car = [vert(`
layout(location = 0) in vec3 a;
layout(location = 1) in vec3 b;
layout(location = 2) in vec2 go; // start, metres a second
layout(location = 3) in vec3 road; // how far along the level part starts and ends, and its height
out vec3 glow;
void main() {
  vec3 d = b - a;
  float span = length(d.xz);
  float gone = fract(go.x + time * go.y / span) * span;
  vec3 p = mix(a, b, gone / span);
  float ramp = gone < road.x ? (road.x - gone) / road.x : max(gone - road.y, 0.) / (span - road.y);
  p.y = mix(road.z, gone < road.x ? a.y : b.y, pow(ramp, 1.25)) + .9;
  vec3 to = eye - p;
  to.y *= mirror;
  float front = dot(normalize(to), d / span);
  gl_Position = view * vec4(p, 1.);
  float w = max(gl_Position.w, 1.);
  float real = 1.1 * screen.y / lens.y / w;
  gl_PointSize = clamp(real, 1.7, 40.);
  glow = (front > 0. ? vec3(1., .93, .8) * (1. + 5. * pow(front, 6.)) : vec3(1., .05, .02) * .8) * night * 4. * min(1., real / gl_PointSize) * exp(-pow(w * haze * .8, 1.25));
}`), lamp[1]];

export const water = [vert(`
layout(location = 0) in vec2 q;
out vec3 at;
void main() { at = vec3(eye.x + q.x * 14000., 0., eye.z + q.y * 14000.); gl_Position = view * vec4(at, 1.); }`), frag(`
in vec3 at;
uniform sampler2D waves, noise, seen;
uniform vec4 boat; // x, z, and the way it points
uniform float speed;
uniform float taps;
void main() {
  vec3 v = eye - at;
  float d = length(v);
  v /= d;
  vec2 p = at.xz;
  mat2 r = mat2(.8, -.6, .6, .8);
  vec3 w1 = texture(waves, p / 61. + time * vec2(.006, .004)).rgb;
  vec3 w2 = texture(waves, r * p / 17. - time * vec2(.017, .006)).rgb;
  vec3 w3 = texture(waves, p.yx / 4.7 + time * vec2(.03, -.043)).rgb;
  float gust = .45 + texture(noise, p / 420. + time * .002).r * 1.1;
  vec2 n = ((w1.rg - .5) * .13 + (w2.rg - .5) * .2 + (w3.rg - .5) * .2 * exp(-d / 90.)) * gust;
  // Our own bow wave.
  vec2 local = vec2(dot(p - boat.xy, vec2(-boat.w, boat.z)), dot(p - boat.xy, boat.zw));
  float back = 6.8 - local.y, behind = max(back, 0.);
  float edge = .1 + behind * mix(.5, 2.1, speed);
  float arm = abs(local.x) - edge;
  float froth = texture(noise, vec2(local.x, local.y + time * 6.) / 3.3).a * .6 + texture(noise, vec2(local.x * 1.3, local.y + time * 7.) / 1.1).a * .5;
  float crest = smoothstep(-.1, .35, back) * exp(-pow(arm / (.2 + behind * .24), 2.));
  float inside = smoothstep(.1, .8, back) * (1. - smoothstep(-.5, .1, arm));
  n += normalize(vec2(-boat.w, boat.z)) * sign(local.x) * crest * speed * .5;
  float foam = (crest * smoothstep(.3, .62, froth) + inside * .55 * smoothstep(.45, .75, froth)) * smoothstep(.12, .7, speed);
  vec3 up = normalize(vec3(-n.x, 1., -n.y));
  float face = clamp(dot(up, v), .02, 1.);
  float f = .02 + .98 * pow(1. - face, 5.);
  f *= mix(1., .8, smoothstep(200., 3000., d));
  // Tilting the water swings what it shows sideways a little and up and down a lot.
  vec2 uv = gl_FragCoord.xy / screen;
  float a = dot(n, right.xz), b = dot(n, normalize(ahead.xz));
  vec2 base = uv + vec2(a * .5, b * .9) / lens * .5;
  float rough = (.012 + .035 * gust * smoothstep(0., 260., d)) / lens.y;
  float level = clamp(log2(1. + d / 60.), 0., 2.6);
  float jig = hash(gl_FragCoord.xy + fract(time)) - .5;
  vec3 mirrored = vec3(0);
  float sum = 0.;
  for (float i = 0.; i < taps; i++) {
    float k = (i + .5 + jig) / taps * 2. - 1.;
    float weight = exp(-k * k * 2.2);
    vec2 q = base + vec2(k * a * .25, k * rough * 1.5);
    mirrored += min(textureLod(seen, clamp(q, .002, .998), level).rgb, 14.) * weight;
    sum += weight;
  }
  mirrored /= sum;
  vec3 deep = vec3(.006, .012, .011) + ambient * vec3(.028, .05, .045);
  vec3 c = mix(deep, mirrored, f);
  c = mix(c, ambient * .95 + keyColor * .5 + night * vec3(.13, .11, .09), clamp(foam, 0., .9));
  color = vec4(foggy(c, at), 1.);
}`)];

export const solid = [vert(`
layout(location = 0) in vec3 p;
layout(location = 1) in vec3 n;
layout(location = 2) in vec3 skin; // material, u, v
uniform mat4 place;
out vec3 at, normal, own;
out vec2 uv;
flat out float kind;
void main() {
  own = p;
  vec4 q = place * vec4(p, 1.);
  at = q.xyz; normal = mat3(place) * n; uv = skin.yz; kind = skin.x;
  gl_Position = view * q;
}`), frag(`
in vec3 at, normal, own;
in vec2 uv;
flat in float kind;
uniform sampler2D noise, labels;
uniform vec3 lamp; // the boat's own light
uniform float label, blink;
void main() {
  if (at.y < 0.) discard;
  vec3 n = normalize(normal), v = normalize(eye - at);
  if (dot(n, v) < 0.) n = -n;
  float grain = texture(noise, vec2(own.x * 2.3, own.z * .16)).a, spots = texture(noise, own.xy * .4 + own.z * .3).r;
  vec3 base = vec3(.5);
  float shine = .04, gloss = 40.;
  vec3 extra = vec3(0);
  if (kind < .5) { // varnished mahogany with pale seams
    float plank = own.x / .115, seam = fract(plank);
    float w = fwidth(plank);
    base = mix(vec3(.15, .045, .012), vec3(.33, .115, .03), grain * .75 + hash(vec2(floor(plank), 3.)) * .35);
    base = mix(base, vec3(.62, .5, .33), (1. - smoothstep(.045, .045 + w, seam)) * step(abs(own.x), 1.2));
    shine = .06; gloss = 260.;
  } else if (kind < 1.5) { base = vec3(.62); shine = .72; gloss = 400.; } // chrome
  else if (kind < 2.5) { base = vec3(.62, .6, .54) * (.8 + .2 * spots); gloss = 90.; } // painted hull
  else if (kind < 3.5) { // buoy body, with the project's name
    vec2 q = (vec2(mod(label, 4.), floor(label / 4.)) + vec2(clamp(fract(uv.x), .004, .996), clamp(uv.y, .004, .996))) / vec2(4., 3.);
    base = pow(textureGrad(labels, q, dFdx(uv) / vec2(4., 3.), dFdy(uv) / vec2(4., 3.)).rgb, vec3(2.2)) * .86;
    gloss = 60.;
  } else if (kind < 4.5) { base = mix(vec3(.02, .021, .02), vec3(.05, .055, .03), spots); base = mix(vec3(.02, .04, .012), base, smoothstep(.02, .3, own.y)); } // rubber float
  else if (kind < 5.5) { base = vec3(.8, .8, .75); extra = vec3(3.4, 2.7, 1.7) * blink * night; } // flashing light
  else if (kind < 6.5) extra = vec3(2.6, .05, .03) * night; // port
  else if (kind < 7.5) extra = vec3(.03, 2.2, .5) * night; // starboard
  else base = vec3(.03);
  if (kind > 10.5) { base = vec3(.27, .28, .28) * (.75 + .5 * spots); shine = .1; gloss = 60.; } // galvanized steel
  else if (kind > 9.5) { // solar cells
    vec2 cell = fract(uv * vec2(4., 5.)), w = fwidth(uv * vec2(4., 5.));
    float line = max(1. - smoothstep(.03, .03 + w.x, cell.x), 1. - smoothstep(.03, .03 + w.y, cell.y));
    base = mix(vec3(.008, .014, .04), vec3(.16), line * .7); shine = .06; gloss = 400.;
  } else if (kind > 8.5) { // orange paint that has been out in the weather
    float wear = texture(noise, own.xy * .9 + own.z * .7).g, run = texture(noise, vec2((own.x + own.z) * 1.7, own.y * .12)).a;
    base = mix(vec3(.62, .115, .012), vec3(.5, .15, .045), spots);
    base = mix(base, vec3(.12, .042, .016), smoothstep(.6, .85, wear * .62 + run * .42));
    base *= mix(.55, 1., smoothstep(-.02, .1, abs(own.y - .16)));
    base = mix(vec3(.025, .045, .015), base, smoothstep(.0, .2, own.y + run * .12 - .06)); // weed at the waterline
    shine = .045; gloss = 70.;
  } else if (kind > 7.5) { base = mix(vec3(.012, .013, .015), vec3(.05, .05, .052), spots * .6 + smoothstep(.6, .0, own.y) * .4); base = mix(base, vec3(.16, .06, .04), smoothstep(.45, .1, own.y) * spots); shine = .05; gloss = 30.; extra = vec3(.026, .025, .026) * night * (.35 + .65 * max(n.y, 0.)) * (.7 + spots * .5); }
  vec3 c = base * lit(n) * (kind > .5 && kind < 1.5 ? .25 : 1.);
  vec3 back = reflect(-v, n);
  float f = shine + (1. - shine) * pow(1. - clamp(dot(n, v), 0., 1.), 5.);
  c += skyBase(vec3(back.x, abs(back.y), back.z)) * f * (kind < .5 ? .5 : kind < 2.5 ? .8 : .3);
  c += keyColor * pow(max(dot(back, keyDir), 0.), gloss) * f * 14.;
  // Our searchlight, soft at the edge.
  vec3 to = at - lamp;
  float far = length(to);
  float beam = smoothstep(.8, .97, dot(to / far, normalize(vec3(ahead.x, 0., ahead.z)))) * exp(-far / 45.);
  if (kind > 2.5) c += base * beam * night * vec3(1., .93, .82) * (.32 + .75 * max(dot(n, -to / far), 0.));
  else c += base * night * vec3(.09, .066, .045);
  color = vec4(foggy(c + extra, at), 1.);
}`)];

export const hood = [vert(`
uniform sampler2D heights;
uniform vec3 from; // the mountain, from here
uniform float grid;
out vec3 at, normal;
float high(ivec2 c) { return texelFetch(heights, clamp(c, ivec2(0), ivec2(199)), 0).r; }
void main() {
  int n = int(grid);
  int quad = gl_VertexID / 6, k = gl_VertexID % 6;
  ivec2 o = ivec2[6](ivec2(0, 0), ivec2(1, 0), ivec2(0, 1), ivec2(0, 1), ivec2(1, 0), ivec2(1, 1))[k];
  ivec2 c = (ivec2(quad % n, quad / n) + o) * (199 / n);
  float h = high(c);
  float edge = 100. - max(abs(float(c.x) - 100.), abs(float(c.y) - 100.));
  at = vec3((float(c.x) - 100.) * 107., h, (float(c.y) - 100.) * 107.);
  normal = normalize(vec3(high(c - ivec2(2, 0)) - high(c + ivec2(2, 0)), 428., high(c - ivec2(0, 2)) - high(c + ivec2(0, 2))));
  vec3 q = from + at;
  q.y = (q.y - 480. - 700. * (1. - smoothstep(0., 40., edge))) * mirror;
  gl_Position = view * vec4(q, 1.);
}`), frag(`
in vec3 at, normal;
uniform sampler2D noise;
void main() {
  float n = texture(noise, at.xz / 5000.).r, m = texture(noise, at.xz / 1300.).g;
  float snow = smoothstep(1300., 1750., at.y + (n - .5) * 900.) * smoothstep(.42, .72, normal.y + (m - .5) * .5);
  vec3 base = mix(vec3(.05, .06, .07), vec3(.85, .88, .95), snow);
  vec3 east = normalize(vec3(sunDir.x, .16, sunDir.z));
  vec3 c = base * (ambient * .75 + keyColor * max(dot(normal, keyDir), 0.) + sunColor * max(dot(normal, east), 0.) * 1.3);
  vec3 air = skyBase(normalize(vec3(ahead.x, .03, ahead.z)));
  color = vec4(mix(c, air, mix(.8, .3, smoothstep(700., 2300., at.y))), 1.);
}`)];

// --- After the picture: glow, then film ---
export const shrink = [full, `#version 300 es
precision highp float;
in vec2 uv; out vec4 color; uniform sampler2D from; uniform vec2 step_; uniform float first;
vec3 get(vec2 o) { vec3 c = texture(from, uv + o * step_).rgb; return first > .5 ? c / (1. + max(c.r, max(c.g, c.b)) * .12) : c; }
void main() {
  vec3 c = get(vec2(0)) * .25;
  c += (get(vec2(-1, -1)) + get(vec2(1, -1)) + get(vec2(-1, 1)) + get(vec2(1, 1))) * .125;
  c += (get(vec2(-2, 0)) + get(vec2(2, 0)) + get(vec2(0, -2)) + get(vec2(0, 2))) * .0625;
  color = vec4(min(c, 40.), 1.);
}`];
export const grow = [full, `#version 300 es
precision highp float;
in vec2 uv; out vec4 color; uniform sampler2D from; uniform vec2 step_; uniform float gain;
void main() {
  vec3 c = texture(from, uv).rgb * 4.;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i & 1, i >> 1) * 2. - 1.;
    c += texture(from, uv + o * step_).rgb * 2. + texture(from, uv + vec2(o.x, 0.) * step_ * (o.y > 0. ? 2. : 0.) + vec2(0., o.x) * step_ * (o.y > 0. ? 0. : 2.)).rgb;
  }
  color = vec4(c / 16. * gain, 1.);
}`];
export const film = [full, `#version 300 es
precision highp float;
in vec2 uv; out vec4 color; uniform sampler2D from, glow; uniform float exposure, time;
void main() {
  vec3 c = mix(texture(from, uv).rgb, texture(glow, uv).rgb, .06);
  vec2 q = uv - .5;
  c *= exposure * (1. - dot(q, q) * .55);
  c = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777) * c;
  c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081);
  c = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * c;
  c = pow(clamp(c, 0., 1.), vec3(1. / 2.2));
  float g = fract(sin(dot(gl_FragCoord.xy + fract(time) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5;
  color = vec4(c + g * .016, 1.);
}`];
