/**
 * The Stills single-use camera and the player its films run in: the model,
 * its textures, the 2D effects the films share, and a frame-exact renderer
 * that also exports frames for stitching. Each film supplies a timeline
 * (`stateAt`) and its own effects (`drawFx`); see intro.js and wrap.js.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
const W = 1080;
const H = 2338;
const FOV = 20;

// ---------------------------------------------------------------- helpers
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, u) => a + (b - a) * u;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const outQuad = (u) => 1 - (1 - u) * (1 - u);
const outCubic = (u) => 1 - (1 - u) ** 3;
const inOutSine = (u) => -(Math.cos(Math.PI * u) - 1) / 2;
const deg = (d) => (d * Math.PI) / 180;
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const rand = (seed) => {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
};

const ASSET = '/story';
const loadImage = (src) =>
  new Promise((resolveImg, reject) => {
    const img = new Image();
    img.onload = () => resolveImg(img);
    img.onerror = reject;
    img.src = src;
  });

async function loadFonts() {
  const faces = [
    new FontFace('Isolde', `url(${ASSET}/fonts/isolde-regular.woff2)`),
    new FontFace('Cormorant Numerals', `url(${ASSET}/fonts/cormorant-italic.woff2)`, { style: 'italic', weight: '500' }),
    new FontFace('Instrument Sans', `url(${ASSET}/fonts/instrument-400.woff2)`, { weight: '400' }),
    new FontFace('Instrument Sans', `url(${ASSET}/fonts/instrument-500.woff2)`, { weight: '500' }),
    new FontFace('Instrument Sans', `url(${ASSET}/fonts/instrument-600.woff2)`, { weight: '600' }),
  ];
  await Promise.all(faces.map((f) => f.load().then((ff) => document.fonts.add(ff))));
}

function canvas2d(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function texture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---------------------------------------------------------------- palette
/** From the app's camera materials (`disposable-camera/materials.ts`). */
const C = {
  body: '#0b0b0d',
  recess: '#060607',
  well: '#070708',
  rim: '#26252b',
  face: '#2a2a2e',
  extrusion: '#111113',
  drum: '#141416',
  rib: '#3a3a40',
  shutter: '#f4232d',
  shutterExtrusion: '#a3121a',
  shutterSeat: '#151517',
  pink: '#ff3d8b',
  paper: '#f3efe7',
  accent: ['#5b35e8', '#a329ec', '#e548cd', '#ff8a98'],
  sky: ['#7a22b8', '#b5249f', '#ea2b8c', '#fe4d8d', '#ff7ea8'],
};

// ---------------------------------------------------------------- camera layout (model units)
// Front is +z. Seen from behind, model +x is on the viewer's left.
// The body follows the classic single-use camera everyone knows: black end
// caps, a waist through the middle, a raised round lens housing with the
// viewfinder hump on top, and an oversized flash up on the right.
const BODY = { w: 3.7, h: 1.8, d: 0.95 };
const FACE = BODY.d / 2;
const BACK = -FACE;
/** The lens, built at full size and scaled into the housing. */
const LENS = { x: -0.55, y: -0.1, r: 0.66, depth: 0.34 };
const LK = 0.76;
const HOUSING = { r: 0.6, hump: 0.3, top: 0.92, t: 0.16 };
const LENS_Z = FACE + HOUSING.t;
const LENS_TOP = LENS_Z + LENS.depth * LK;
const FINDER = { x: LENS.x, y: LENS.y + 0.72, w: 0.4, h: 0.24 };
const FLASH_HEAD = { x: 1.15, y: 0.52, w: 1.0, h: 0.72 };
const FLASH = { x: 1.36, y: -0.3 };
const BUTTON = { r: 0.22, well: 0.29 };
/** A window onto the cartridge, as single-use cameras have, and a ribbed thumb grip under it. */
const CHECK = { x: 0.55, y: 0.48, w: 0.8, h: 0.28 };
const GRIP = { x: 0.55, y: -0.3, w: 0.62, h: 0.66 };
const ZOOM = { x: -0.3, y: -0.36, s: 0.5 };
const SPINNER = { x: -0.95, y: -0.05, w: 0.42, h: 1.02, r: 0.46, len: 0.32, out: 0.2 };
const COUNTER = { x: -1.45, y: -0.05, w: 0.4, h: 1.02 };
const SHUTTER = { x: -1.12, z: 0.02, r: 0.21 };
/** The back door, hinged along the bottom edge, and the film it closes over. */
const DOOR = { t: 0.14 };
const CAN = { x: 1.12, r: 0.25, h: 1.2 };
const SPOOL = { x: -1.15 };

/**
 * The body's outline seen from the front, `inset` in from the outside: taller
 * at the ends than through the middle, with the flash end rising a touch higher.
 */
function silhouette(inset = 0) {
  const sx = (BODY.w / 2 - inset) / (BODY.w / 2);
  const sy = (0.95 - inset) / 0.95;
  const p = (x, y) => [x * sx, y * sy];
  const s = new THREE.Shape();
  s.moveTo(...p(-1.4, 0.9));
  s.bezierCurveTo(...p(-1.0, 0.9), ...p(-0.6, 0.84), ...p(-0.2, 0.84));
  s.lineTo(...p(0.5, 0.84));
  s.bezierCurveTo(...p(0.72, 0.84), ...p(0.78, 0.97), ...p(1.0, 0.97));
  s.lineTo(...p(1.45, 0.97));
  s.bezierCurveTo(...p(1.75, 0.97), ...p(1.85, 0.8), ...p(1.85, 0.55));
  s.lineTo(...p(1.85, -0.5));
  s.bezierCurveTo(...p(1.85, -0.78), ...p(1.68, -0.9), ...p(1.4, -0.9));
  s.bezierCurveTo(...p(1.0, -0.9), ...p(0.7, -0.84), ...p(0.3, -0.84));
  s.lineTo(...p(-0.4, -0.84));
  s.bezierCurveTo(...p(-0.8, -0.84), ...p(-1.1, -0.9), ...p(-1.4, -0.9));
  s.bezierCurveTo(...p(-1.68, -0.9), ...p(-1.85, -0.78), ...p(-1.85, -0.5));
  s.lineTo(...p(-1.85, 0.5));
  s.bezierCurveTo(...p(-1.85, 0.78), ...p(-1.68, 0.9), ...p(-1.4, 0.9));
  return s;
}

/** The lens housing: a round boss with the viewfinder hump rising out of its top. */
function housingShape() {
  const { r, hump, top } = HOUSING;
  const join = Math.sqrt(r * r - hump * hump);
  const a = Math.atan2(join, hump);
  const s = new THREE.Shape();
  s.moveTo(hump, join);
  s.lineTo(hump, top - 0.12);
  s.quadraticCurveTo(hump, top, hump - 0.12, top);
  s.lineTo(-hump + 0.12, top);
  s.quadraticCurveTo(-hump, top, -hump, top - 0.12);
  s.lineTo(-hump, join);
  s.absarc(0, 0, r, Math.PI - a, a + Math.PI * 2, false);
  return s;
}

/** The front wrap, in our colours where the familiar one has yellow and red. */
function frontWrapTexture(box) {
  const w = 2048;
  const h = Math.round((w * (box.max.y - box.min.y)) / (box.max.x - box.min.x));
  const [c, g] = canvas2d(w, h);
  const X = (x) => ((x - box.min.x) / (box.max.x - box.min.x)) * w;
  const Y = (y) => ((box.max.y - y) / (box.max.y - box.min.y)) * h;
  g.fillStyle = '#0d0c10';
  g.fillRect(0, 0, w, h);

  // The band across the middle, between the black ends.
  const band = new Path2D();
  band.moveTo(X(-1.22), Y(1.1));
  band.lineTo(X(1.5), Y(1.1));
  band.bezierCurveTo(X(1.32), Y(0.35), X(1.68), Y(-0.35), X(1.42), Y(-1.1));
  band.lineTo(X(-1.3), Y(-1.1));
  band.bezierCurveTo(X(-1.62), Y(-0.4), X(-1.62), Y(0.4), X(-1.22), Y(1.1));
  const purple = g.createLinearGradient(0, 0, w * 0.6, h);
  purple.addColorStop(0, '#6a3cf0');
  purple.addColorStop(1, '#4b26c9');
  g.fillStyle = purple;
  g.fill(band);

  // The swoosh, sweeping up from the bottom to the flash.
  g.save();
  g.clip(band);
  const swoosh = new Path2D();
  swoosh.moveTo(X(0.02), Y(-1.1));
  swoosh.bezierCurveTo(X(0.2), Y(-0.45), X(0.32), Y(0.08), X(0.6), Y(0.14));
  swoosh.lineTo(X(1.9), Y(0.14));
  swoosh.lineTo(X(1.9), Y(-1.1));
  swoosh.closePath();
  const pink = g.createLinearGradient(X(0.2), 0, X(1.5), 0);
  pink.addColorStop(0, '#d43fc4');
  pink.addColorStop(1, '#ff5f9e');
  g.fillStyle = pink;
  g.fill(swoosh);
  g.strokeStyle = '#2e1180';
  g.lineWidth = 16;
  g.beginPath();
  g.moveTo(X(0.02), Y(-1.1));
  g.bezierCurveTo(X(0.2), Y(-0.45), X(0.32), Y(0.08), X(0.6), Y(0.14));
  g.lineTo(X(1.9), Y(0.14));
  g.stroke();
  g.restore();

  // The flash-ready badge.
  const bx = X(1.0);
  const by = Y(-0.4);
  g.fillStyle = '#ffe9f3';
  g.beginPath();
  g.arc(bx, by, 54, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#e0349a';
  g.save();
  g.translate(bx - 30, by - 30);
  g.scale(60 / 24, 60 / 24);
  g.fill(new Path2D('M13.5 2.5L5 13.6h6.2L10.3 21.5 19 10.3h-6.2l.7-7.8z'));
  g.restore();

  // Our dot, where the name would be.
  const dx = X(-1.22);
  const dy = Y(0.44);
  const dot = g.createLinearGradient(dx - 48, dy - 48, dx + 48, dy + 48);
  dot.addColorStop(0, '#ff7a6a');
  dot.addColorStop(0.45, '#ef4fa6');
  dot.addColorStop(1, '#8a2cf2');
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(dx, dy, 56, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = dot;
  g.beginPath();
  g.arc(dx, dy, 48, 0, Math.PI * 2);
  g.fill();
  return texture(c);
}

function fresnelTexture() {
  const [c, g] = canvas2d(512, 320);
  const base = g.createLinearGradient(0, 0, 0, 320);
  base.addColorStop(0, '#f6f3f8');
  base.addColorStop(1, '#c9c3d2');
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 320);
  for (let y = 10; y < 320; y += 26) {
    g.fillStyle = 'rgba(120,110,140,.3)';
    g.fillRect(0, y, 512, 7);
    g.fillStyle = 'rgba(255,255,255,.8)';
    g.fillRect(0, y + 9, 512, 3);
  }
  const spot = g.createRadialGradient(256, 160, 0, 256, 160, 150);
  spot.addColorStop(0, 'rgba(255,255,255,.7)');
  spot.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = spot;
  g.fillRect(0, 0, 512, 320);
  return texture(c);
}

/** ShapeGeometry uvs come out in shape units: spread them 0 to 1 over the shape's own box. */
function remapUVBox(geo) {
  geo.computeBoundingBox();
  const box = geo.boundingBox;
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (pos.getX(i) - box.min.x) / (box.max.x - box.min.x), (pos.getY(i) - box.min.y) / (box.max.y - box.min.y));
  }
  return box;
}

// ---------------------------------------------------------------- textures
function lensFaceTexture() {
  const s = 1024;
  const [c, g] = canvas2d(s, s);
  const ring = g.createRadialGradient(s / 2, s / 2, s * 0.28, s / 2, s / 2, s * 0.5);
  ring.addColorStop(0, '#0e0d11');
  ring.addColorStop(0.6, '#1d1b22');
  ring.addColorStop(1, '#141217');
  g.fillStyle = ring;
  g.fillRect(0, 0, s, s);
  const arcText = (text, radius, start, spread, flip) => {
    g.save();
    g.translate(s / 2, s / 2);
    const chars = [...text];
    const step = spread / (chars.length - 1);
    chars.forEach((ch, i) => {
      g.save();
      g.rotate(flip ? start - i * step : start + i * step);
      g.translate(0, flip ? radius : -radius);
      g.fillText(ch, 0, 0);
      g.restore();
    });
    g.restore();
  };
  g.fillStyle = '#d8d1e2';
  g.font = '600 46px "Instrument Sans"';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  arcText('STILLS · SINGLE-USE OPTICS', s * 0.405, deg(-82), deg(164), false);
  g.font = '500 40px "Instrument Sans"';
  arcText('1:10/30  ·  ISO 400  ·  27 EXP', s * 0.405, deg(72), deg(144), true);
  return texture(c);
}

function glassTexture() {
  const s = 1024;
  const [c, g] = canvas2d(s, s);
  const base = g.createRadialGradient(s * 0.5, s * 0.52, 0, s * 0.5, s * 0.5, s * 0.5);
  base.addColorStop(0, '#2a6d66');
  base.addColorStop(0.55, '#1a4c49');
  base.addColorStop(1, '#071619');
  g.fillStyle = base;
  g.fillRect(0, 0, s, s);
  g.filter = 'blur(26px)';
  const top = g.createRadialGradient(s * 0.5, s * 0.02, 0, s * 0.5, s * 0.02, s * 0.42);
  top.addColorStop(0, 'rgba(255,246,248,1)');
  top.addColorStop(0.55, 'rgba(240,210,220,.75)');
  top.addColorStop(1, 'rgba(240,210,220,0)');
  g.fillStyle = top;
  g.beginPath();
  g.ellipse(s * 0.5, s * 0.06, s * 0.46, s * 0.2, 0, 0, Math.PI * 2);
  g.fill();
  g.filter = 'blur(4px)';
  g.strokeStyle = 'rgba(160,220,210,.35)';
  g.lineWidth = 10;
  g.beginPath();
  g.arc(s * 0.5, s * 0.52, s * 0.3, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = 'rgba(8,30,32,.55)';
  g.beginPath();
  g.arc(s * 0.5, s * 0.52, s * 0.29, 0, Math.PI * 2);
  g.fill();
  const rainbow = (cx, cy, rx, ry, a) => {
    const gr = g.createLinearGradient(cx, cy - ry, cx, cy + ry);
    gr.addColorStop(0, `rgba(255,70,60,${a})`);
    gr.addColorStop(0.3, `rgba(255,200,60,${a})`);
    gr.addColorStop(0.55, `rgba(60,200,120,${a})`);
    gr.addColorStop(0.8, `rgba(40,110,230,${a})`);
    gr.addColorStop(1, 'rgba(40,110,230,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
  };
  g.filter = 'blur(18px)';
  rainbow(s * 0.5, s * 0.4, s * 0.11, s * 0.05, 0.85);
  rainbow(s * 0.5, s * 0.72, s * 0.2, s * 0.075, 0.9);
  const sheen = g.createRadialGradient(s * 0.5, s * 1.02, 0, s * 0.5, s * 1.02, s * 0.3);
  sheen.addColorStop(0, 'rgba(150,240,220,.8)');
  sheen.addColorStop(1, 'rgba(150,240,220,0)');
  g.fillStyle = sheen;
  g.fillRect(0, s * 0.6, s, s * 0.4);
  g.filter = 'none';
  return texture(c);
}

/** The app's flip and flash glyphs, white on clear, drawn from the same 24-unit paths. */
function glyphTexture(kind) {
  const [c, g] = canvas2d(256, 256);
  g.scale(256 / 24, 256 / 24);
  g.translate(2, 2);
  g.scale(20 / 24, 20 / 24);
  g.strokeStyle = '#fff';
  g.fillStyle = '#fff';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const bolt = new Path2D('M13.5 2.5L5 13.6h6.2L10.3 21.5 19 10.3h-6.2l.7-7.8z');
  if (kind === 'flip') {
    g.lineWidth = 2.1;
    for (const d of ['M4.5 10a7.6 7.6 0 0 1 13.8-3.4', 'M19 3.2v4h-4', 'M19.5 14a7.6 7.6 0 0 1-13.8 3.4', 'M5 20.8v-4h4']) g.stroke(new Path2D(d));
    g.fill(new Path2D('M12 9.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6z'));
  } else if (kind === 'flashOff') {
    g.lineWidth = 1.8;
    g.stroke(bolt);
    g.lineWidth = 2;
    g.stroke(new Path2D('M4 4l16 16'));
  } else {
    g.fill(bolt);
    g.lineWidth = 1;
    g.stroke(bolt);
  }
  return texture(c);
}

/** A raised control's face: lighter at the top, as the app's soft top light. */
function faceTexture() {
  const [c, g] = canvas2d(128, 128);
  const gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, '#3a3a40');
  gr.addColorStop(0.7, C.face);
  gr.addColorStop(1, C.face);
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return texture(c);
}

/** The brand's dot: the gradient full stop from the logo. */
function dotTexture() {
  const [c, g] = canvas2d(256, 256);
  const gr = g.createLinearGradient(40, 40, 216, 216);
  gr.addColorStop(0, '#ff7a6a');
  gr.addColorStop(0.45, '#ef4fa6');
  gr.addColorStop(1, '#8a2cf2');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(128, 128, 120, 0, Math.PI * 2);
  g.fill();
  return texture(c);
}

/** The film window on the back: the new cartridge's label, seen through tinted plastic. */
function checkWindowTexture() {
  const [c, g] = canvas2d(512, Math.round((512 * CHECK.h) / CHECK.w));
  const h = c.height;
  const gr = g.createLinearGradient(0, 0, 512, 0);
  C.accent.forEach((col, i) => gr.addColorStop(i / 3, col));
  g.fillStyle = gr;
  g.fillRect(0, 0, 512, h);
  g.fillStyle = '#fff';
  g.font = '600 64px "Instrument Sans"';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('STILLS 400 · 27', 256, h / 2 + 3);
  const glass = g.createLinearGradient(0, 0, 0, h);
  glass.addColorStop(0, 'rgba(255,255,255,.28)');
  glass.addColorStop(0.45, 'rgba(255,255,255,0)');
  glass.addColorStop(1, 'rgba(0,0,0,.35)');
  g.fillStyle = glass;
  g.fillRect(0, 0, 512, h);
  return texture(c);
}

function zoomTexture() {
  const [c, g] = canvas2d(256, 256);
  g.fillStyle = C.drum;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '600 104px "Instrument Sans"';
  g.fillText('1', 112, 132);
  g.font = '600 64px "Instrument Sans"';
  g.fillText('×', 176, 140);
  g.globalAlpha = 0.35;
  g.font = '600 56px "Instrument Sans"';
  g.fillText('2', 128, 14);
  g.fillText('.5', 128, 246);
  g.globalAlpha = 1;
  const shade = g.createLinearGradient(0, 0, 0, 256);
  shade.addColorStop(0, 'rgba(0,0,0,.9)');
  shade.addColorStop(0.3, 'rgba(0,0,0,0)');
  shade.addColorStop(0.7, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(0,0,0,.9)');
  g.fillStyle = shade;
  g.fillRect(0, 0, 256, 256);
  return texture(c);
}

/** The film counter's drum: numbers rolling past a pair of pointers, as in the app. */
function counterTexture() {
  const cw = 256;
  const ch = Math.round((cw * COUNTER.h) / COUNTER.w);
  const [c, g] = canvas2d(cw, ch);
  const tex = texture(c);
  const pitch = 190;
  tex.draw = (position) => {
    g.fillStyle = '#050505';
    g.fillRect(0, 0, cw, ch);
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '600 120px "Instrument Sans"';
    const base = Math.floor(position);
    for (let n = Math.max(0, base - 2); n <= base + 2; n++) {
      const y = ch / 2 + (n - position) * pitch;
      g.fillText(String(n), cw / 2, y + 6);
    }
    const shade = g.createLinearGradient(0, 0, 0, ch);
    shade.addColorStop(0, 'rgba(5,5,5,1)');
    shade.addColorStop(0.3, 'rgba(5,5,5,0)');
    shade.addColorStop(0.7, 'rgba(5,5,5,0)');
    shade.addColorStop(1, 'rgba(5,5,5,1)');
    g.fillStyle = shade;
    g.fillRect(0, 0, cw, ch);
    g.fillStyle = 'rgba(255,255,255,.7)';
    for (const [x, d] of [[12, 1], [cw - 12, -1]]) {
      g.beginPath();
      g.moveTo(x, ch / 2 - 16);
      g.lineTo(x + d * 20, ch / 2);
      g.lineTo(x, ch / 2 + 16);
      g.fill();
    }
    tex.needsUpdate = true;
  };
  tex.draw(27);
  return tex;
}

function softShadowTexture() {
  const [c, g] = canvas2d(512, 256);
  const gr = g.createRadialGradient(256, 128, 10, 256, 128, 250);
  gr.addColorStop(0, 'rgba(0,0,0,.75)');
  gr.addColorStop(0.5, 'rgba(0,0,0,.35)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.save();
  g.scale(1, 0.5);
  g.fillRect(0, 0, 512, 512);
  g.restore();
  return texture(c);
}

// ---------------------------------------------------------------- geometry
function gearShape(R, teeth, notch, holeR, sharp = 14) {
  const shape = new THREE.Shape();
  const n = teeth * 14;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = R - notch * (0.5 + 0.5 * Math.cos(teeth * a)) ** sharp;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  if (holeR) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, holeR, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  return shape;
}

function roundRectShape(w, h, r) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2);
  s.absarc(w / 2 - r, -h / 2 + r, r, -Math.PI / 2, 0);
  s.lineTo(w / 2, h / 2 - r);
  s.absarc(w / 2 - r, h / 2 - r, r, 0, Math.PI / 2);
  s.lineTo(-w / 2 + r, h / 2);
  s.absarc(-w / 2 + r, h / 2 - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-w / 2, -h / 2 + r);
  s.absarc(-w / 2 + r, -h / 2 + r, r, Math.PI, Math.PI * 1.5);
  return s;
}

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...opts });

/** A flat part on the back, facing out (−z), a hair proud of the body. */
function onBack(mesh, x, y, lift = 0.004) {
  mesh.rotation.y = Math.PI;
  mesh.position.set(x, y, BACK - lift);
  return mesh;
}

/** A disc's cylinder geometry with its axis along z. */
function discGeo(r, h, segments = 56) {
  const geo = new THREE.CylinderGeometry(r, r, h, segments);
  geo.rotateX(Math.PI / 2);
  return geo;
}

/** The inside of the back, seen when the door is open: film rails, the gate, and the two chambers. */
function interiorTexture() {
  const w = 1024;
  const h = Math.round((w * (BODY.h - 0.3)) / (BODY.w - 0.3));
  const [c, g] = canvas2d(w, h);
  g.fillStyle = '#08080a';
  g.fillRect(0, 0, w, h);
  // Seen from behind, model +x (the cartridge chamber) is on the left of this canvas.
  const px = (x) => ((BODY.w / 2 - 0.15 - x) / (BODY.w - 0.3)) * w;
  g.fillStyle = '#121216';
  g.beginPath();
  g.roundRect(px(0.75), h * 0.18, px(-0.75) - px(0.75), h * 0.64, 18);
  g.fill();
  g.strokeStyle = '#2a2a31';
  g.lineWidth = 4;
  g.stroke();
  for (const y of [0.12, 0.85]) {
    const gr = g.createLinearGradient(0, h * y, 0, h * y + 22);
    gr.addColorStop(0, '#9c99a6');
    gr.addColorStop(1, '#4a4852');
    g.fillStyle = gr;
    g.fillRect(px(0.85), h * y, px(-0.85) - px(0.85), 22);
  }
  for (const x of [CAN.x, SPOOL.x]) {
    g.fillStyle = '#040405';
    g.beginPath();
    g.roundRect(px(x) - 80, h * 0.06, 160, h * 0.88, 70);
    g.fill();
  }
  return texture(c);
}

/** The new film: a cartridge in the brand's pink, with its label. */
function canisterTexture() {
  const [c, g] = canvas2d(1024, 512);
  const gr = g.createLinearGradient(0, 0, 1024, 0);
  C.accent.forEach((col, i) => gr.addColorStop(i / 3, col));
  g.fillStyle = gr;
  g.fillRect(0, 0, 1024, 512);
  g.fillStyle = '#0b0b0c';
  g.fillRect(0, 60, 1024, 24);
  g.fillRect(0, 428, 1024, 24);
  g.fillStyle = '#fff';
  g.font = '600 92px "Instrument Sans"';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.save();
  g.translate(512, 256);
  g.rotate(-Math.PI / 2);
  g.fillText('STILLS 400', 0, -60);
  g.font = '600 64px "Instrument Sans"';
  g.fillText('27 EXP', 0, 60);
  g.restore();
  return texture(c);
}

/** The film leader: amber, with sprocket holes along both edges. */
function filmTexture() {
  const [c, g] = canvas2d(1024, 420);
  g.fillStyle = '#6b3d12';
  g.fillRect(0, 0, 1024, 420);
  const sheen = g.createLinearGradient(0, 0, 0, 420);
  sheen.addColorStop(0, 'rgba(255,190,110,.35)');
  sheen.addColorStop(0.5, 'rgba(255,190,110,0)');
  sheen.addColorStop(1, 'rgba(255,190,110,.25)');
  g.fillStyle = sheen;
  g.fillRect(0, 0, 1024, 420);
  g.fillStyle = '#0b0805';
  for (let x = 12; x < 1024; x += 44) {
    g.beginPath();
    g.roundRect(x, 16, 24, 34, 5);
    g.roundRect(x, 370, 24, 34, 5);
    g.fill();
  }
  return texture(c);
}

function buildCamera() {
  const root = new THREE.Group();
  const parts = {};

  // Black plastic: a low sheen, so the faces stay black head-on and only the edges catch the light.
  const plastic = new THREE.MeshPhysicalMaterial({ color: C.body, roughness: 0.5, metalness: 0, specularIntensity: 0.22 });

  // The front shell, in the classic outline, short of the back by the door's thickness.
  const shellDepth = BODY.d - DOOR.t;
  const shellGeo = new THREE.ExtrudeGeometry(silhouette(0.05), {
    depth: shellDepth - 0.1, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 5, curveSegments: 40,
  });
  shellGeo.translate(0, 0, FACE - shellDepth + 0.05);
  root.add(new THREE.Mesh(shellGeo, plastic));

  // ---- front: the wrap, the lens housing with its viewfinder, the flash.
  const wrapGeo = new THREE.ShapeGeometry(silhouette(0.05), 40);
  const wrapBox = remapUVBox(wrapGeo);
  const wrap = new THREE.Mesh(wrapGeo, new THREE.MeshStandardMaterial({ map: frontWrapTexture(wrapBox), roughness: 0.55 }));
  wrap.position.z = FACE + 0.002;
  root.add(wrap);

  const housingGeo = new THREE.ExtrudeGeometry(housingShape(), {
    depth: HOUSING.t - 0.06, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 4, curveSegments: 48,
  });
  housingGeo.translate(LENS.x, LENS.y, FACE + 0.03);
  root.add(new THREE.Mesh(housingGeo, plastic));
  const seat = new THREE.Mesh(new THREE.CircleGeometry(LENS.r * LK - 0.02, 64), mat('#0b0a10', { roughness: 0.9 }));
  seat.position.set(LENS.x, LENS.y, LENS_Z + 0.003);
  root.add(seat);
  const shutterPlate = new THREE.Mesh(new THREE.CircleGeometry(0.2, 48), mat('#173a38', { roughness: 0.5 }));
  shutterPlate.position.set(LENS.x, LENS.y, LENS_Z + 0.005);
  root.add(shutterPlate);
  const finderFrame = new THREE.Mesh(new THREE.ShapeGeometry(roundRectShape(FINDER.w + 0.06, FINDER.h + 0.06, 0.05), 8), mat('#050507', { roughness: 0.6 }));
  finderFrame.position.set(FINDER.x, FINDER.y, LENS_Z + 0.003);
  root.add(finderFrame);
  const finderGlass = new THREE.Mesh(new THREE.PlaneGeometry(FINDER.w, FINDER.h), mat('#2a3350', { roughness: 0.12, metalness: 0.3 }));
  finderGlass.position.set(FINDER.x, FINDER.y, LENS_Z + 0.005);
  root.add(finderGlass);

  const flashGeo = new THREE.ExtrudeGeometry(roundRectShape(FLASH_HEAD.w, FLASH_HEAD.h, 0.3), {
    depth: 0.08, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 4, curveSegments: 24,
  });
  flashGeo.translate(FLASH_HEAD.x, FLASH_HEAD.y, FACE + 0.035);
  root.add(new THREE.Mesh(flashGeo, plastic));
  const fresnel = new THREE.Mesh(new THREE.ShapeGeometry(roundRectShape(FLASH_HEAD.w - 0.28, FLASH_HEAD.h - 0.26, 0.06), 8), new THREE.MeshBasicMaterial({ map: fresnelTexture() }));
  remapUVBox(fresnel.geometry);
  fresnel.position.set(FLASH_HEAD.x, FLASH_HEAD.y, FACE + 0.153);
  root.add(fresnel);

  // ---- the lens, which snaps into the housing.
  const lens = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.ExtrudeGeometry(gearShape(LENS.r, 20, 0.06, 0.47), {
      depth: LENS.depth, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.022, bevelSegments: 3, curveSegments: 64,
    }),
    mat(C.pink, { roughness: 0.5 }),
  );
  lens.add(ring);
  const faceRing = new THREE.Mesh(new THREE.RingGeometry(0.29, 0.475, 96), new THREE.MeshStandardMaterial({ map: lensFaceTexture(), roughness: 0.6 }));
  faceRing.position.z = LENS.depth - 0.03;
  lens.add(faceRing);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.14, 64, 1, true), mat('#09080b', { side: THREE.DoubleSide }));
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = LENS.depth - 0.1;
  lens.add(barrel);
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.42, 64, 24, 0, Math.PI * 2, 0, 0.8), new THREE.MeshBasicMaterial({ map: glassTexture() }));
  glass.rotation.x = Math.PI / 2;
  glass.scale.set(0.71, 0.5, 0.71);
  glass.position.z = LENS.depth - 0.2;
  const uv = glass.geometry.attributes.uv;
  const pos = glass.geometry.attributes.position;
  const rMax = 0.42 * Math.sin(0.8);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + pos.getX(i) / (2 * rMax), 0.5 - pos.getZ(i) / (2 * rMax));
  lens.add(glass);
  lens.scale.setScalar(LK);
  lens.position.set(LENS.x, LENS.y, LENS_Z);
  root.add(lens);
  parts.lens = lens;
  parts.lensSpin = [ring, faceRing];

  // ---- top: the shutter, a red disc on its darker red extrusion, in a seat.
  const topY = 0.88;
  const shutterSeat = new THREE.Mesh(new THREE.CylinderGeometry(SHUTTER.r + 0.06, SHUTTER.r + 0.06, 0.03, 64), mat(C.shutterSeat));
  shutterSeat.position.set(SHUTTER.x, topY + 0.005, SHUTTER.z);
  root.add(shutterSeat);
  const shutterBase = new THREE.Mesh(new THREE.CylinderGeometry(SHUTTER.r, SHUTTER.r, 0.08, 64), mat(C.shutterExtrusion, { roughness: 0.5 }));
  shutterBase.position.set(SHUTTER.x, topY + 0.05, SHUTTER.z);
  root.add(shutterBase);
  const shutterFace = new THREE.Mesh(new THREE.CylinderGeometry(SHUTTER.r, SHUTTER.r, 0.05, 64), mat(C.shutter, { roughness: 0.4 }));
  shutterFace.position.set(SHUTTER.x, topY + 0.11, SHUTTER.z);
  root.add(shutterFace);

  // ---- inside the back: what shows while the door is open.
  const interior = new THREE.Mesh(new THREE.PlaneGeometry(BODY.w - 0.5, BODY.h - 0.4), new THREE.MeshStandardMaterial({ map: interiorTexture(), roughness: 0.8 }));
  interior.rotation.y = Math.PI;
  interior.position.z = BACK + DOOR.t - 0.004;
  root.add(interior);
  const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.2, 40), mat('#1d1d22', { roughness: 0.4 }));
  spool.position.set(SPOOL.x, 0, BACK + DOOR.t + 0.02);
  root.add(spool);

  // The new film: a cartridge that drops into its chamber, and its leader drawn across to the spool.
  const canister = new THREE.Group();
  const canBody = new THREE.Mesh(new THREE.CylinderGeometry(CAN.r, CAN.r, CAN.h, 64), [
    new THREE.MeshStandardMaterial({ map: canisterTexture(), roughness: 0.4 }),
    mat('#b9b6c2', { roughness: 0.3, metalness: 0.6 }),
    mat('#b9b6c2', { roughness: 0.3, metalness: 0.6 }),
  ]);
  canBody.rotation.y = Math.PI / 2;
  canister.add(canBody);
  for (const y of [1, -1]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(CAN.r * 0.42, CAN.r * 0.42, 0.12, 32), mat('#9c99a6', { roughness: 0.3, metalness: 0.6 }));
    cap.position.y = y * (CAN.h / 2 + 0.05);
    canister.add(cap);
  }
  root.add(canister);
  parts.canister = canister;

  const stripW = CAN.x - CAN.r - SPOOL.x;
  const stripGeo = new THREE.PlaneGeometry(stripW, 0.78);
  stripGeo.translate(-stripW / 2, 0, 0);
  const strip = new THREE.Mesh(stripGeo, new THREE.MeshStandardMaterial({ map: filmTexture(), roughness: 0.35, side: THREE.DoubleSide }));
  strip.rotation.y = Math.PI;
  strip.position.set(CAN.x - CAN.r + 0.02, 0, BACK + DOOR.t - 0.012);
  root.add(strip);
  parts.strip = strip;

  // ---- the back door: hinged along the bottom edge, carrying the controls.
  const doorPivot = new THREE.Group();
  doorPivot.position.set(0, -BODY.h / 2, BACK);
  const door = new THREE.Group();
  door.position.set(0, BODY.h / 2, -BACK);
  doorPivot.add(door);
  root.add(doorPivot);
  parts.doorPivot = doorPivot;

  const doorGeo = new THREE.ExtrudeGeometry(silhouette(0.07), {
    depth: DOOR.t - 0.06, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 4, curveSegments: 40,
  });
  doorGeo.translate(0, 0, BACK + 0.03);
  door.add(new THREE.Mesh(doorGeo, plastic));

  // The eyepiece, behind the viewfinder.
  const eyepiece = new THREE.Mesh(new RoundedBoxGeometry(FINDER.w + 0.04, FINDER.h + 0.04, 0.1, 3, 0.05), mat('#0a090c', { roughness: 0.35 }));
  eyepiece.position.set(FINDER.x, FINDER.y - 0.06, BACK - 0.02);
  door.add(eyepiece);
  door.add(onBack(new THREE.Mesh(new THREE.PlaneGeometry(FINDER.w - 0.06, FINDER.h - 0.06), mat('#2a3350', { roughness: 0.12, metalness: 0.3 })), FINDER.x, FINDER.y - 0.06, 0.073));

  const well = (r) => new THREE.Mesh(new THREE.CircleGeometry(r, 64), mat(C.well, { roughness: 0.95 }));
  const rim = (r) => new THREE.Mesh(new THREE.RingGeometry(r - 0.012, r, 64), new THREE.MeshBasicMaterial({ color: C.rim }));

  // The flash button, raised in its well, as in the app.
  door.add(onBack(well(BUTTON.well), FLASH.x, FLASH.y));
  const flashRing = onBack(rim(BUTTON.well), FLASH.x, FLASH.y, 0.005);
  door.add(flashRing);
  const extrusion = new THREE.Mesh(discGeo(BUTTON.r, 0.07), mat(C.extrusion));
  extrusion.position.set(FLASH.x, FLASH.y - 0.02, BACK - 0.035);
  door.add(extrusion);
  const flashFace = new THREE.Group();
  // Cylinder groups are side, top, bottom; turned onto z, the bottom cap faces out of the back.
  flashFace.add(new THREE.Mesh(discGeo(BUTTON.r, 0.05), [
    mat(C.face, { roughness: 0.5 }),
    mat(C.face, { roughness: 0.5 }),
    new THREE.MeshStandardMaterial({ map: faceTexture(), roughness: 0.5 }),
  ]));
  const off = glyphTexture('flashOff');
  const glyph = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), new THREE.MeshBasicMaterial({ map: off, transparent: true }));
  glyph.rotation.y = Math.PI;
  glyph.position.z = -0.027;
  flashFace.add(glyph);
  flashFace.position.set(FLASH.x, FLASH.y, BACK - 0.095);
  door.add(flashFace);
  parts.flash = { group: flashFace, glyph, ring: flashRing, off, on: glyphTexture('flashOn') };

  // The film window, and the thumb grip below it.
  const checkWell = new THREE.Mesh(new THREE.ShapeGeometry(roundRectShape(CHECK.w + 0.08, CHECK.h + 0.08, 0.08), 12), mat(C.recess, { roughness: 0.9 }));
  door.add(onBack(checkWell, CHECK.x, CHECK.y));
  const check = new THREE.Mesh(new THREE.ShapeGeometry(roundRectShape(CHECK.w, CHECK.h, 0.05), 12), new THREE.MeshBasicMaterial({ map: checkWindowTexture() }));
  remapUV(check.geometry, CHECK.w, CHECK.h);
  door.add(onBack(check, CHECK.x, CHECK.y, 0.006));
  for (let i = 0; i < 8; i++) {
    const rib = new THREE.Mesh(new RoundedBoxGeometry(0.045, GRIP.h, 0.04, 2, 0.02), mat('#1b1a20', { roughness: 0.5 }));
    rib.position.set(GRIP.x - GRIP.w / 2 + (i * GRIP.w) / 7, GRIP.y, BACK - 0.01);
    door.add(rib);
  }

  const zoomWell = new THREE.Mesh(new THREE.ShapeGeometry(roundRectShape(ZOOM.s + 0.12, ZOOM.s + 0.12, 0.17), 12), mat(C.well, { roughness: 0.95 }));
  door.add(onBack(zoomWell, ZOOM.x, ZOOM.y));
  const zoomDrum = new THREE.Mesh(new THREE.ShapeGeometry(roundRectShape(ZOOM.s, ZOOM.s, 0.12), 12), new THREE.MeshBasicMaterial({ map: zoomTexture() }));
  remapUV(zoomDrum.geometry, ZOOM.s, ZOOM.s);
  door.add(onBack(zoomDrum, ZOOM.x, ZOOM.y, 0.006));

  const counterWell = new THREE.Mesh(new THREE.ShapeGeometry(roundRectShape(COUNTER.w + 0.1, COUNTER.h + 0.1, 0.17), 12), mat(C.well, { roughness: 0.95 }));
  door.add(onBack(counterWell, COUNTER.x, COUNTER.y));
  const counterTex = counterTexture();
  const counter = new THREE.Mesh(new THREE.ShapeGeometry(roundRectShape(COUNTER.w, COUNTER.h, 0.12), 12), new THREE.MeshBasicMaterial({ map: counterTex }));
  remapUV(counter.geometry, COUNTER.w, COUNTER.h);
  door.add(onBack(counter, COUNTER.x, COUNTER.y, 0.006));
  parts.counterTex = counterTex;

  const opening = new THREE.Mesh(new THREE.ShapeGeometry(roundRectShape(SPINNER.w + 0.08, SPINNER.h + 0.08, 0.14), 12), mat(C.recess, { roughness: 0.95 }));
  door.add(onBack(opening, SPINNER.x, SPINNER.y));
  const spinnerGeo = new THREE.ExtrudeGeometry(gearShape(SPINNER.r, 44, 0.03, 0, 4), {
    depth: SPINNER.len, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 64,
  });
  spinnerGeo.translate(0, 0, -SPINNER.len / 2);
  spinnerGeo.rotateY(Math.PI / 2);
  const spinner = new THREE.Mesh(spinnerGeo, mat(C.rib, { roughness: 0.45 }));
  const spinnerSlot = new THREE.Group();
  spinnerSlot.add(spinner);
  door.add(spinnerSlot);
  parts.spinner = spinner;
  parts.spinnerSlot = spinnerSlot;

  parts.shadow = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshBasicMaterial({ map: softShadowTexture(), transparent: true, depthWrite: false }));

  return { root, parts };
}

/** ShapeGeometry uvs come out in shape units: spread them 0 to 1 over the shape's box. */
function remapUV(geo, w, h) {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
}

const SPINNER_REST_Z = BACK - SPINNER.out + SPINNER.r;
const CAN_REST_Z = BACK + DOOR.t + CAN.r - 0.12;

// ---------------------------------------------------------------- backdrop
/** A quiet violet, the landing page's own, lit softly behind the camera. */
function buildBackdrop() {
  const [c, g] = canvas2d(W, H);
  const gr = g.createRadialGradient(W / 2, H * 0.47, 0, W / 2, H * 0.47, H * 0.72);
  gr.addColorStop(0, '#3d1878');
  gr.addColorStop(0.45, '#220c4c');
  gr.addColorStop(1, '#0c0420');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  return c;
}

const qFront = new THREE.Quaternion();
const qBack = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0));
const inCubic = (u) => u * u * u;
const inOutCubic = (u) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);
const outBack = (u) => 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2;
/** A small settle after a landing: 1 at the hit, dying away. */
const settle = (t, at, len = 0.3) => (t < at ? 0 : Math.exp(-seg(t, at, at + len) * 5) * Math.cos(seg(t, at, at + len) * 9));

/** Half a turn about the vertical, lifting toward us and landing: from one face to the other. */
function turnOver(t, [a, b], from) {
  const e = inOutCubic(seg(t, a, b));
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3 * Math.sin(Math.PI * e), from + Math.PI * e, 0));
  // The landing bounce grows from nothing, so the end of the turn doesn't jump.
  const k = seg(t, b, b + 0.4);
  return { q, lift: Math.sin(Math.PI * e), land: t < b ? 0 : Math.exp(-k * 4) * Math.sin(k * 8) };
}

// ---------------------------------------------------------------- effects (2D, over the 3D)
function drawLines(g, cx, cy, lines, p) {
  g.strokeStyle = '#fff';
  g.lineCap = 'round';
  for (const l of lines) {
    const q = clamp((p - (l.delay ?? 0)) / (1 - (l.delay ?? 0)));
    if (q <= 0 || q >= 1) continue;
    const a = deg(l.a);
    const r0 = lerp(l.r, l.r * 1.5, outCubic(q));
    const len = l.len * (1 - q) ** 1.4;
    g.globalAlpha = q < 0.85 ? 1 : (1 - q) / 0.15;
    g.lineWidth = l.w ?? 7;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r0, cy - Math.sin(a) * r0);
    g.lineTo(cx + Math.cos(a) * (r0 + len), cy - Math.sin(a) * (r0 + len));
    g.stroke();
  }
  g.globalAlpha = 1;
}

function star(g, x, y, s) {
  g.beginPath();
  g.moveTo(x, y - s);
  g.quadraticCurveTo(x, y, x + s, y);
  g.quadraticCurveTo(x, y, x, y + s);
  g.quadraticCurveTo(x, y, x - s, y);
  g.quadraticCurveTo(x, y, x, y - s);
  g.fill();
}

/** The landing page's button: white, on a turning purple-to-pink ring, glowing as it turns. */
function drawCta(g, cx, cy, t, alpha, label = 'Create your event') {
  const w = 640;
  const h = 150;
  g.save();
  g.globalAlpha = alpha;
  g.translate(cx, cy);
  const glow = Math.max(0, Math.sin(((t % 3.8) / 3.8) * Math.PI * 2 - 0.4));
  g.shadowColor = `rgba(229,72,205,${0.75 * glow})`;
  g.shadowBlur = 60;
  g.beginPath();
  g.roundRect(-w / 2, -h / 2, w, h, h / 2);
  g.save();
  g.clip();
  g.rotate(((t % 3.8) / 3.8) * Math.PI * 2 * 1.4);
  const ring = g.createConicGradient(0, 0, 0);
  [['#5b35e8', 0], ['#a329ec', 70], ['#e548cd', 130], ['#ff8a98', 165], ['#ffffff', 180], ['#ff8a98', 195], ['#e548cd', 230], ['#a329ec', 290], ['#5b35e8', 360]].forEach(([col, d]) => ring.addColorStop(d / 360, col));
  g.fillStyle = ring;
  g.fillRect(-w, -w, w * 2, w * 2);
  g.restore();
  g.shadowBlur = 0;
  g.fillStyle = '#fff';
  g.beginPath();
  g.roundRect(-w / 2 + 7, -h / 2 + 7, w - 14, h - 14, (h - 14) / 2);
  g.fill();
  g.fillStyle = '#0b0b0c';
  g.font = '600 50px "Instrument Sans"';
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  const tw = g.measureText(label).width;
  const x0 = -(tw + 26 + 46) / 2;
  g.fillText(label, x0, 2);
  g.translate(x0 + tw + 26, -23);
  g.scale(46 / 24, 46 / 24);
  g.strokeStyle = '#0b0b0c';
  g.lineWidth = 2.4;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.stroke(new Path2D('M4 12h15M13 6l6 6-6 6'));
  g.restore();
}

/** A print on its paper, as on the landing page, its photo cropped to fill. */
function drawCard(g, im, x, y, w, rot, alpha) {
  const h = (w * 4) / 3;
  const pad = w * 0.045;
  g.save();
  g.globalAlpha = alpha;
  g.translate(x, y);
  g.rotate(deg(rot));
  g.shadowColor = 'rgba(8,2,24,.55)';
  g.shadowBlur = 40;
  g.shadowOffsetY = 18;
  g.fillStyle = C.paper;
  g.fillRect(-w / 2 - pad, -h / 2 - pad, w + pad * 2, h + pad * 2);
  g.shadowColor = 'transparent';
  const k = Math.max(w / im.width, h / im.height);
  const sw = w / k;
  const sh = h / k;
  g.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, -w / 2, -h / 2, w, h);
  g.restore();
}

/** A quiet way out under the button, for anyone not making an event yet. */
function drawSkip(g, cx, cy, alpha, label = 'Sample Album') {
  g.save();
  g.globalAlpha = alpha * 0.75;
  g.fillStyle = '#fff';
  g.font = '400 40px "Instrument Sans"';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, cx, cy);
  const tw = g.measureText(label).width;
  g.fillRect(cx - tw / 2, cy + 26, tw, 2.5);
  g.restore();
}

// ---------------------------------------------------------------- render
export async function run(film) {
  const { stateAt, drawFx } = film;
  const DURATION = film.duration;
  const [glC, bgC, fxC] = ['gl', 'bg', 'fx'].map((id) => document.getElementById(id));
  const bgG = bgC.getContext('2d');
  const fxG = fxC.getContext('2d');

  await loadFonts();
  const img = {};
  await Promise.all(Object.entries(film.images).map(async ([key, src]) => {
    img[key] = Array.isArray(src) ? await Promise.all(src.map(loadImage)) : await loadImage(src);
  }));
  film.prepare?.(img);
  const backdrop = buildBackdrop();

  const renderer = new THREE.WebGLRenderer({ canvas: glC, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(FOV, W / H, 0.02, 400);
  scene.add(cam);
  scene.add(new THREE.AmbientLight(0xffffff, 0.5));
  // Lights ride with the camera, so every shot is lit from the top left, as the reference.
  const light = (color, intensity, x, y, z) => {
    const l = new THREE.DirectionalLight(color, intensity);
    l.position.set(x, y, z);
    cam.add(l);
    cam.add(l.target);
    l.target.position.set(0, 0, -10);
  };
  light(0xffffff, 2.4, -3, 4, 4);
  light(0xffd6ec, 0.4, 4, -1, 3);
  // The app's purple and pink wash across the black body, from the right.
  light(0xa01e70, 1.1, 5, 1, -1);
  light(0x8a1e86, 0.8, 3, 4, -3);

  const { root, parts } = buildCamera();
  const model = new THREE.Group();
  model.add(root);
  scene.add(model);
  scene.add(parts.shadow);

  let lastCounter = -1;

  function applyView(v) {
    const d = H / (2 * v.S * Math.tan(deg(FOV) / 2));
    cam.position.copy(v.target).addScaledVector(v.from.clone().normalize(), d);
    cam.up.copy(v.up);
    cam.lookAt(v.target);
    if (v.roll) cam.rotateZ(v.roll);
    cam.near = d * 0.3;
    cam.far = d + 30;
    cam.setViewOffset(W, H, -(v.ax - 0.5) * W, -(v.ay - 0.5) * H, W, H);
    cam.updateMatrixWorld(true);
  }

  const project = (p) => {
    const q = p.clone().applyMatrix4(model.matrixWorld).project(cam);
    return [(q.x * 0.5 + 0.5) * W, (-q.y * 0.5 + 0.5) * H];
  };

  function drawBg(s, t) {
    if (film.drawBg) return film.drawBg(bgG, s, t, backdrop);
    if (s.white) {
      bgG.fillStyle = '#fff';
      bgG.fillRect(0, 0, W, H);
      return;
    }
    bgG.drawImage(backdrop, 0, 0);
    if (s.endFade > 0) {
      bgG.fillStyle = `rgba(0,0,0,${s.endFade})`;
      bgG.fillRect(0, 0, W, H);
    }
  }

  function render(t) {
    const s = stateAt(t);
    drawBg(s, t);

    model.quaternion.copy(s.modelQ);
    model.position.copy(s.modelPos ?? v3(0, 0, 0));
    model.updateMatrixWorld(true);
    applyView(s.view);

    parts.lens.position.z = LENS_Z + s.lensGap * LK;
    for (const m of parts.lensSpin) m.rotation.z = s.lensSpin;

    parts.doorPivot.rotation.x = s.door;
    parts.canister.visible = s.canOn;
    parts.canister.position.set(CAN.x, s.canFall, CAN_REST_Z - s.canGap);
    parts.canister.rotation.set(0, s.canSpin ?? 0, s.canTilt ?? 0);
    parts.strip.visible = s.strip > 0.001;
    parts.strip.scale.x = -Math.max(0.001, s.strip);

    parts.spinnerSlot.visible = s.spinnerOn;
    parts.spinnerSlot.position.set(SPINNER.x, SPINNER.y, SPINNER_REST_Z - s.spinnerGap);
    parts.spinner.rotation.x = s.spinnerTurn;
    if (s.counter !== lastCounter) {
      parts.counterTex.draw(s.counter);
      lastCounter = s.counter;
    }

    const f = parts.flash;
    f.group.position.z = BACK - 0.095 + s.flash * 0.045;
    const on = s.flashOn;
    f.glyph.material.map = on ? f.on : f.off;
    f.ring.material.color.set(on ? '#ff4d8d' : C.rim);

    parts.shadow.visible = s.shadow > 0.01;
    parts.shadow.position.set(0.1, -0.55, -1.1);
    parts.shadow.material.opacity = s.shadow * 0.7;

    glC.style.opacity = String(s.glAlpha ?? 1);
    renderer.render(scene, cam);
    drawFx(fxG, t, project, img, s);
    return s;
  }

  // ------------------------------------------------------------ playback
  const params = new URLSearchParams(location.search);
  const ui = Object.fromEntries(['play', 'replay', 'scrub', 'time', 'compare', 'ref'].map((id) => [id, document.getElementById(id)]));
  ui.scrub.max = String(DURATION);
  const stage = document.getElementById('stage');
  const frame = document.getElementById('frame');
  const refFrame = document.getElementById('refFrame');
  let comparing = params.has('compare');

  function layout() {
    const availH = window.innerHeight - 70;
    const availW = (window.innerWidth - 40) / (comparing ? 2 : 1);
    const k = Math.min(availH / H, availW / W);
    stage.style.transform = `scale(${k})`;
    for (const f of [frame, refFrame]) {
      f.style.width = `${W * k}px`;
      f.style.height = `${H * k}px`;
    }
    document.body.classList.toggle('compare', comparing);
  }
  window.addEventListener('resize', layout);
  layout();

  let t = params.has('t') ? Number(params.get('t')) : 0;
  let playing = !params.has('t');
  let last = performance.now();

  const show = (time) => {
    t = time;
    render(t);
    ui.scrub.value = String(t);
    ui.time.value = t.toFixed(2);
    if (comparing) ui.ref.src = `/ref/${String(Math.min(322, Math.round(t * 30))).padStart(4, '0')}.jpg`;
  };

  ui.play.textContent = playing ? 'Pause' : 'Play';
  ui.play.onclick = () => {
    playing = !playing;
    ui.play.textContent = playing ? 'Pause' : 'Play';
    last = performance.now();
  };
  ui.replay.onclick = () => {
    playing = true;
    ui.play.textContent = 'Pause';
    last = performance.now();
    show(0);
  };
  ui.scrub.oninput = () => {
    playing = false;
    ui.play.textContent = 'Play';
    show(Number(ui.scrub.value));
  };
  ui.compare.onclick = () => {
    comparing = !comparing;
    layout();
    show(t);
  };
  window.addEventListener('keydown', (e) => {
    if (e.key === ' ') ui.play.onclick();
    if (e.key === 'ArrowRight') show(Math.min(DURATION, t + (e.shiftKey ? 0.1 : 1 / 60)));
    if (e.key === 'ArrowLeft') show(Math.max(0, t - (e.shiftKey ? 0.1 : 1 / 60)));
  });

  function tick(now) {
    if (playing) {
      const next = t + (now - last) / 1000;
      // Runs on past the end, so the camera keeps hovering until Replay.
      show(next);
    }
    last = now;
    requestAnimationFrame(tick);
  }

  // Frame export: composite the three layers and post frames to the server.
  const [outC, outG] = canvas2d(W, H);
  window.renderFrame = (time) => {
    const s = render(time);
    outG.drawImage(bgC, 0, 0);
    outG.globalAlpha = s.glAlpha ?? 1;
    outG.drawImage(glC, 0, 0);
    outG.globalAlpha = 1;
    outG.drawImage(fxC, 0, 0);
    return outC;
  };
  const post = async (c, name) => {
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    await fetch(`/frame?i=${name}`, { method: 'POST', body: blob });
  };
  /** Every frame from i0 to i1 (exclusive), named by index. */
  window.exportRange = async (i0, i1, fps = 60) => {
    playing = false;
    for (let i = i0; i < i1; i++) await post(window.renderFrame(i / fps), i);
  };
  /** Single moments, named by milliseconds, for checking. */
  window.snap = async (times) => {
    playing = false;
    for (const time of times) await post(window.renderFrame(time), Math.round(time * 1000));
    return times.length;
  };
  window.DURATION = DURATION;
  window.stateAt = stateAt;

  document.getElementById('loading')?.remove();
  show(t);
  requestAnimationFrame(tick);
}

/** Starts a film, showing any failure where the frame would be. */
export function start(film) {
  run(film).catch((err) => {
    const el = document.getElementById('loading');
    if (el) el.textContent = String(err);
    console.error(err);
  });
}


export {
  THREE,
  ASSET,
  BACK,
  BODY,
  BUTTON,
  C,
  CAN,
  CAN_REST_Z,
  CHECK,
  COUNTER,
  DOOR,
  FACE,
  FINDER,
  FLASH,
  FLASH_HEAD,
  FOV,
  GRIP,
  H,
  HOUSING,
  LENS,
  LENS_TOP,
  LENS_Z,
  LK,
  SHUTTER,
  SPINNER,
  SPINNER_REST_Z,
  SPOOL,
  W,
  ZOOM,
  buildBackdrop,
  buildCamera,
  canisterTexture,
  canvas2d,
  checkWindowTexture,
  clamp,
  counterTexture,
  deg,
  discGeo,
  dotTexture,
  drawCard,
  drawCta,
  drawLines,
  drawSkip,
  faceTexture,
  filmTexture,
  fresnelTexture,
  frontWrapTexture,
  gearShape,
  glassTexture,
  glyphTexture,
  housingShape,
  inCubic,
  inOutCubic,
  inOutSine,
  interiorTexture,
  lensFaceTexture,
  lerp,
  loadFonts,
  loadImage,
  mat,
  onBack,
  outBack,
  outCubic,
  outQuad,
  qBack,
  qFront,
  rand,
  remapUV,
  remapUVBox,
  roundRectShape,
  seg,
  settle,
  silhouette,
  softShadowTexture,
  star,
  texture,
  turnOver,
  v3,
  zoomTexture,
};
