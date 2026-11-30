/**
 * Stills disposable camera intro.
 *
 * A single-use camera in the shape everyone knows, in our colours, is put
 * together on screen: the lens snaps in first, then it's turned over and the
 * back is loaded, with the controls from the app's camera screen
 * (`src/features/media/disposable-camera`): the flash button, the zoom drum,
 * the film spinner and the film counter, with the red shutter on top. Then it
 * takes a run of snaps, each sending a print up above it, from a wedding, a
 * hen do, a birthday and the Portugal trip. The prints give way to the logo,
 * the landing page's button and a way to skip, while the camera hovers.
 *
 * Everything is a function of time, so any frame renders on its own: `?t=3.4`
 * freezes on that moment.
 *
 * Shots, in order (seconds):
 *   0.00  lensWide      on its back, side-on, the lens floats down to the housing
 *   1.00  lensClose     closer, the lens snaps in (white flash, impact lines)
 *   1.95  lensMacro     the lens face, turning
 *   2.85  back          one move: pulls back out of the glass while it turns over,
 *                       the door swinging open; a new film drops in and is
 *                       drawn across, the door slams
 *   5.55  spinnerDrop   the film spinner drops into the back
 *   6.85  spinnerClose  the spinner winds on and the counter beside it
 *                       spins up from 0 to 27
 *   7.80  flashButton   the flash button presses in and latches on
 *   9.00  final         turned to its front, a burst, eight snaps that each send
 *                       a print up above it on a soft flash, then the logo on
 *                       black, Create your event and Sample Album, while
 *                       the camera hovers
 */
import {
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
  start,
} from './camera.js';

/**
 * `?app` renders the version the app plays on first launch: no button or link
 * drawn in (the app lays its own real ones over the end), and a hover that
 * repeats exactly every LOOP seconds from LOOP_START, so the app can loop that
 * tail seamlessly for as long as the welcome stays up.
 */
const APP = new URLSearchParams(location.search).has('app');
const LOOP = 7.5;
const LOOP_START = 15.15;
const HOVER_W = (2 * Math.PI) / LOOP;
const DURATION = APP ? LOOP_START + LOOP : 16.35;

// ---------------------------------------------------------------- timeline
const T = {
  lensLand: 1.38,
  pull: [2.85, 3.75],
  turn: [3.2, 4.0],
  doorOpen: [3.6, 4.0],
  canDrop: [3.62, 4.18],
  strip: [4.24, 4.52],
  doorClose: [4.58, 4.84],
  spinnerFall: [5.9, 6.43],
  spin: [6.85, 7.8],
  counterRoll: [6.9, 7.75],
  flashPress: 8.15,
  reveal: [9.1, 9.85],
  burst: 9.95,
  snaps: [10.65, 10.97, 11.27, 11.55, 11.81, 12.05, 12.28, 12.5],
  outro: 13.15,
  hover: 12.95,
};
const SHOTS = [
  ['lensWide', 0, 1.0],
  ['lensClose', 1.0, 1.95],
  ['lensMacro', 1.95, 2.85],
  ['back', 2.85, 5.55],
  ['spinnerDrop', 5.55, 6.85],
  ['spinnerClose', 6.85, 7.8],
  ['flashButton', 7.8, 9.0],
  ['final', 9.0, Infinity],
];

/**
 * The prints each snap sends up above the camera, across the kinds of party:
 * a wedding, a hen do, a birthday, the Portugal trip, and round again.
 */
/** Said under the logo as the intro ends. */
const SLOGAN = 'Your day, through everyone’s eyes.';

const CARDS = [
  { src: 'photo/print-p13', x: 0.5, y: 0.3, w: 300, r: -3 },
  { src: 'usecase/bach-1', x: 0.24, y: 0.27, w: 270, r: -11 },
  { src: 'usecase/birthday-1', x: 0.76, y: 0.26, w: 270, r: 10 },
  { src: 'usecase/trip-2', x: 0.37, y: 0.16, w: 250, r: 6 },
  { src: 'photo/print-p07', x: 0.64, y: 0.15, w: 255, r: -7 },
  { src: 'usecase/bach-3', x: 0.14, y: 0.16, w: 220, r: -6 },
  { src: 'usecase/birthday-3', x: 0.86, y: 0.17, w: 220, r: 7 },
  { src: 'usecase/trip-1', x: 0.52, y: 0.21, w: 260, r: 2 },
];

/** How far the lens is above its seat, in full-size lens units, before it snaps in. */
function lensGap(t) {
  if (t >= T.lensLand) return Math.sin(seg(t, T.lensLand, T.lensLand + 0.11) * Math.PI) * 0.06;
  if (t < 1.0) return lerp(4.2, 2.35, seg(t, 0, 1.0)) / LK;
  if (t < 1.28) return lerp(1.03, 0.69, seg(t, 1.0, 1.28));
  const u = seg(t, 1.28, T.lensLand);
  return 0.69 * (1 - u * u);
}

function spinnerGap(t) {
  const [a, b] = T.spinnerFall;
  if (t >= b) return Math.sin(seg(t, b, b + 0.1) * Math.PI) * 0.05;
  return lerp(3.9, 0, seg(t, a, b)) + (t < a ? 1.5 : 0);
}

/** The new film falls in from above the frame, easing out over the opening and down into its bay. */
function canGap(t) {
  const [a, b] = T.canDrop;
  if (t >= b) return -Math.sin(seg(t, b, b + 0.12) * Math.PI) * 0.04;
  return 0.9 * (1 - seg(t, a, b)) ** 2;
}

function canFall(t) {
  const [a, b] = T.canDrop;
  return t >= b ? 0 : 5.4 * (1 - seg(t, a, b) ** 2);
}

function doorAngle(t) {
  const open = outCubic(seg(t, ...T.doorOpen));
  const shut = inCubic(seg(t, ...T.doorClose));
  return deg(-108) * open * (1 - shut);
}

function flashTravel(t) {
  if (t < T.flashPress) return 0;
  if (t < T.flashPress + 0.07) return seg(t, T.flashPress, T.flashPress + 0.07);
  const u = seg(t, T.flashPress + 0.07, T.flashPress + 0.4);
  return 0.55 + 0.45 * Math.exp(-u * 6) * Math.cos(u * 9);
}

/** The counter: blank film reads 0, then spins up to 27 as it's wound on, and counts down a frame a snap. */
function counterAt(t) {
  let n = lerp(0, 27, outCubic(seg(t, ...T.counterRoll)));
  for (const at of T.snaps) n -= outCubic(seg(t, at + 0.05, at + 0.25));
  return n;
}

/** The latest snap, and how long ago it went. */
function snapAt(t) {
  let i = -1;
  for (let k = 0; k < T.snaps.length; k++) if (t >= T.snaps[k]) i = k;
  return i < 0 ? null : { i, since: t - T.snaps[i] };
}

function stateAt(t) {
  const shot = SHOTS.find(([, a, b]) => t >= a && t < b) ?? SHOTS[SHOTS.length - 1];
  const [name, a, b] = shot;
  const u = seg(t, a, b);
  const s = {
    name,
    modelQ: new THREE.Quaternion(),
    view: null,
    lensGap: t < T.lensLand + 0.2 ? lensGap(t) : 0,
    lensSpin: 0,
    spinnerOn: t >= 5.55,
    spinnerGap: t < T.spinnerFall[1] + 0.2 ? spinnerGap(t) : 0,
    spinnerTurn: outCubic(seg(t, ...T.spin)) * deg(200),
    counter: counterAt(t),
    flash: flashTravel(t),
    door: doorAngle(t),
    canOn: t >= T.canDrop[0],
    canGap: canGap(t),
    canFall: canFall(t),
    strip: outCubic(seg(t, ...T.strip)),
    shadow: 0,
    white: false,
    endFade: 0,
    fadeIn: 1 - seg(t, 0, 0.3),
    flashOn: t >= T.flashPress + 0.04,
  };

  switch (name) {
    case 'lensWide':
      // On its back, side-on, the lens floating down towards the housing.
      s.view = { target: v3(LENS.x, 0, LENS_Z), from: v3(0, -1, 0.02), up: v3(0, 0, 1), S: lerp(216, 246, u), ax: 0.5, ay: 0.62 };
      break;
    case 'lensClose':
      s.view = { target: v3(LENS.x, 0, LENS_Z), from: v3(0, -1, 0.02), up: v3(0, 0, 1), S: lerp(470, 486, u) / LK, ax: 0.5, ay: 0.5 };
      s.white = t >= T.lensLand && t < T.lensLand + 0.085;
      break;
    case 'lensMacro':
      s.view = { target: v3(LENS.x, LENS.y, LENS_TOP), from: v3(-0.16, 0.1, 1), up: v3(0, 1, 0), S: lerp(1440, 1490, u) / LK, ax: 1.0, ay: 0.5 };
      s.lensSpin = lerp(0, deg(-24), u);
      break;
    case 'back': {
      // One move out of the glass: the same view pulls back from the lens, and
      // as it does the camera turns over to its back, the door already swinging
      // open, then a new film goes in and the door slams.
      const e = inOutCubic(seg(t, ...T.pull));
      const turn = turnOver(t, T.turn, 0);
      s.modelQ = t < T.turn[1] ? turn.q : qBack.clone();
      s.lensSpin = deg(-24) - deg(16) * outQuad(seg(t, 2.85, 4.05));
      const lean = inOutSine(seg(t, 3.6, 4.3)) * (1 - inOutSine(seg(t, 4.85, 5.45)));
      const zoom = Math.exp(lerp(Math.log(1490 / LK), Math.log(240), e));
      const S = zoom * (1 + 0.2 * turn.lift) * (1 + 0.025 * turn.land) * (1 + 0.14 * lean - 0.02 * settle(t, T.doorClose[1], 0.3)) * (1 + 0.05 * seg(t, 3.8, 5.55));
      // Track the lens as it swings away, easing over to the middle of the body.
      const target = new THREE.Vector3().lerpVectors(v3(LENS.x, LENS.y, LENS_TOP), v3(0, 0, 0), e).applyQuaternion(s.modelQ);
      target.y -= 0.12 * lean;
      const from = new THREE.Vector3().lerpVectors(v3(-0.16, 0.1, 1), v3(0, 0, 1), e);
      from.y += 0.42 * lean;
      s.view = { target, from, up: v3(0, 1, 0), S, ax: lerp(1.0, 0.5, e), ay: 0.5, roll: deg(8) * Math.sin(Math.PI * e) };
      s.shadow = e * (1 - 0.6 * turn.lift);
      break;
    }
    case 'spinnerDrop':
      s.view = { target: v3(-BODY.w / 2, 0, BACK), from: v3(0, 1, -0.02), up: v3(0, 0, -1), S: 344, ax: 0.27, ay: 0.56 };
      break;
    case 'spinnerClose':
      s.view = { target: v3((SPINNER.x + COUNTER.x) / 2 + 0.02, SPINNER.y, BACK - 0.1), from: v3(0.05, 0.12, -1), up: v3(0, 1, 0), S: lerp(980, 1040, u), ax: 0.5, ay: 0.47 };
      break;
    case 'flashButton':
      s.view = { target: v3(FLASH.x, FLASH.y + 0.02, BACK - 0.08), from: v3(-0.16, 0.2, -1), up: v3(0, 1, 0), S: lerp(930, 990, u), ax: 0.5, ay: 0.46 };
      break;
    case 'final': {
      // The whole back, turned over to its front, then down a little to make room above for the prints.
      const turn = turnOver(t, T.reveal, Math.PI);
      // Once it's all done, it hovers and drifts, turning a little this way and that.
      const hover = inOutSine(seg(t, T.hover, T.hover + 1.2));
      const tau = t - T.hover;
      const sway = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        hover * deg(9) * Math.sin(tau * HOVER_W * 2),
        hover * deg(20) * Math.sin(tau * HOVER_W),
        hover * deg(4) * Math.sin(tau * HOVER_W * 2 + 1),
      ));
      s.modelQ = (t < T.reveal[1] ? turn.q : qFront.clone()).premultiply(sway);
      const room = inOutCubic(seg(t, T.snaps[0] - 0.45, T.snaps[0] - 0.05));
      const snap = snapAt(t);
      const dip = snap ? Math.exp(-snap.since * 14) * (snap.since < 0.02 ? snap.since / 0.02 : 1) : 0;
      const S = lerp(240, 196, outCubic(seg(t, ...T.reveal))) * (1 + 0.2 * turn.lift) * (1 + 0.025 * turn.land) * (1 - 0.025 * dip);
      s.view = {
        target: v3(0, 0, 0), from: v3(0, 0, 1), up: v3(0, 1, 0), S,
        ax: 0.5 + hover * 0.018 * Math.sin(tau * HOVER_W + 0.6),
        ay: lerp(0.5, 0.6, room) + hover * 0.012 * Math.sin(tau * HOVER_W * 2 + 2),
      };
      s.shadow = (1 - 0.6 * turn.lift) * (1 - seg(t, T.outro, T.outro + 0.3));
      s.endFade = seg(t, T.outro, T.outro + 0.5);
      break;
    }
  }
  return s;
}

const LENS_LINES = [
  { a: 135, r: 330, len: 120 },
  { a: 74, r: 300, len: 130 },
  { a: -14, r: 330, len: 80, delay: 0.05 },
];
const SPINNER_LINES = [
  { a: 150, r: 150, len: 90 },
  { a: 128, r: 175, len: 70, delay: 0.08 },
  { a: 40, r: 150, len: 110 },
  { a: 192, r: 140, len: 80, delay: 0.05 },
  { a: -78, r: 160, len: 70, delay: 0.1 },
];
const CAN_LINES = [
  { a: 100, r: 110, len: 80 },
  { a: 55, r: 120, len: 90, delay: 0.06 },
  { a: 140, r: 110, len: 70, delay: 0.1 },
];
const SLAM_LINES = [
  { a: 150, r: 520, len: 110 },
  { a: 30, r: 520, len: 110, delay: 0.05 },
  { a: 95, r: 300, len: 90, delay: 0.08 },
  { a: 200, r: 500, len: 80, delay: 0.1 },
  { a: -20, r: 500, len: 80, delay: 0.12 },
];
const BURST = (() => {
  const r = rand(42);
  return Array.from({ length: 22 }, (_, i) => ({ a: (i / 22) * 360 + r() * 14, r: 150 + r() * 70, len: 150 + r() * 160, w: 5 + r() * 4, delay: r() * 0.25 }));
})();
const SPARKLES = [
  { x: 0.3, y: 0.565, t: 0.12, s: 30 },
  { x: 0.72, y: 0.4, t: 0.24, s: 18 },
  { x: 0.16, y: 0.47, t: 0.34, s: 14 },
  { x: 0.83, y: 0.6, t: 0.4, s: 22 },
  { x: 0.42, y: 0.37, t: 0.5, s: 12 },
  { x: 0.6, y: 0.62, t: 0.56, s: 16 },
].map((sp) => ({ ...sp, t: T.burst + sp.t }));

function drawFx(g, t, project, img) {
  g.clearRect(0, 0, W, H);
  if (t >= 1.45 && t < 1.95) {
    const [x, y] = project(v3(LENS.x, LENS.y, LENS_TOP));
    drawLines(g, x, y - 60, LENS_LINES, seg(t, 1.45, 1.93));
  }
  // Film in: lines as the cartridge seats, and again as the door slams.
  if (t >= T.canDrop[1] && t < T.canDrop[1] + 0.4) {
    const [x, y] = project(v3(CAN.x, CAN.h / 2, BACK));
    drawLines(g, x, y, CAN_LINES, seg(t, T.canDrop[1], T.canDrop[1] + 0.4));
  }
  if (t >= T.doorClose[1] && t < T.doorClose[1] + 0.45) {
    const [x, y] = project(v3(0, 0, BACK));
    drawLines(g, x, y, SLAM_LINES, seg(t, T.doorClose[1], T.doorClose[1] + 0.45));
  }
  if (t >= 5.55 && t < 6.0) {
    const r = rand(3);
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 5; i++) {
      const x0 = 0.38 + r() * 0.2;
      const sp = 0.25 + r() * 0.25;
      const y = 0.08 + r() * 0.08 + (t - 5.55) * sp;
      g.save();
      g.translate(x0 * W, y * H);
      g.rotate((t - 5.55) * (3 + r() * 4));
      g.fillRect(-6, -4, 12, 8);
      g.restore();
    }
  }
  if (t >= T.spinnerFall[1] + 0.1 && t < 6.85) {
    const [x, y] = project(v3(SPINNER.x, SPINNER.y, BACK - SPINNER.out - 0.3));
    drawLines(g, x, y, SPINNER_LINES, seg(t, T.spinnerFall[1] + 0.1, 6.85));
  }
  // Built: a burst and sparkles.
  if (t >= T.burst && t < T.burst + 0.9) {
    const [x, y] = project(v3(LENS.x, LENS.y, LENS_TOP));
    const rays = seg(t, T.burst, T.burst + 0.12);
    if (rays > 0 && rays < 1) {
      g.strokeStyle = 'rgba(255,255,255,.5)';
      g.lineWidth = 3;
      g.globalAlpha = 1 - rays;
      for (const l of BURST.slice(0, 9)) {
        const a = deg(l.a + 7);
        const r1 = 60 + 300 * outQuad(rays);
        g.beginPath();
        g.moveTo(x + Math.cos(a) * 40, y - Math.sin(a) * 40);
        g.lineTo(x + Math.cos(a) * r1, y - Math.sin(a) * r1);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    drawLines(g, x, y, BURST, seg(t, T.burst + 0.02, T.burst + 0.56));
    g.fillStyle = '#fff';
    for (const sp of SPARKLES) {
      const q = seg(t, sp.t, sp.t + 0.3);
      if (q <= 0 || q >= 1) continue;
      g.shadowColor = 'rgba(255,220,240,.9)';
      g.shadowBlur = 14;
      star(g, sp.x * W, sp.y * H, sp.s * Math.sin(q * Math.PI) * 1.6);
      g.shadowBlur = 0;
    }
  }
  // The snaps: each sends a print up out of the top of the camera to settle above it.
  const fadeOut = seg(t, T.outro, T.outro + 0.6);
  if (t >= T.snaps[0] && fadeOut < 1) {
    const [cx, cy] = project(v3(0, 0.86, 0));
    T.snaps.forEach((at, i) => {
      if (t < at) return;
      const c = CARDS[i];
      const p = seg(t, at + 0.03, at + 0.42);
      const e = outBack(p);
      const x = lerp(cx, c.x * W, e);
      const y = lerp(cy, c.y * H, e) - fadeOut * 50;
      const w = c.w * lerp(0.25, 1, outCubic(p)) * (1 - 0.04 * fadeOut);
      drawCard(g, img.cards[i], x, y, w, c.r * e + (1 - e) * 20, clamp(p * 4) * (1 - fadeOut));
    });
  }
  // A soft flash with each snap, from the flash.
  const snap = snapAt(t);
  if (snap && t < T.outro) {
    const a = 0.55 * Math.exp(-snap.since * 10) * (snap.since < 0.03 ? snap.since / 0.03 : 1);
    if (a > 0.005) {
      const [x, y] = project(v3(FLASH_HEAD.x, FLASH_HEAD.y, FACE + 0.15));
      const bloom = g.createRadialGradient(x, y, 0, x, y, H * 0.75);
      bloom.addColorStop(0, `rgba(255,252,246,${a})`);
      bloom.addColorStop(0.45, `rgba(255,246,240,${a * 0.7})`);
      bloom.addColorStop(1, `rgba(255,240,236,${a * 0.35})`);
      g.fillStyle = bloom;
      g.fillRect(0, 0, W, H);
    }
  }
  // As the prints go, the logo arrives where they were, then the button and the way out.
  const la = outCubic(seg(t, T.outro + 0.2, T.outro + 0.8));
  if (la > 0) {
    const lw = 560;
    const lh = (lw * img.lockup.height) / img.lockup.width;
    g.globalAlpha = la;
    g.drawImage(img.lockup, W / 2 - lw / 2, H * 0.27 - lh / 2 + (1 - la) * 30, lw, lh);
    g.globalAlpha = 1;
  }
  // The line under the logo: the whole day, seen by everyone who was there.
  const sl = outCubic(seg(t, T.outro + 0.75, T.outro + 1.35));
  if (sl > 0) {
    g.save();
    g.globalAlpha = sl;
    g.fillStyle = 'rgba(245,242,237,.82)';
    g.font = '54px "Isolde"';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(SLOGAN, W / 2, H * 0.27 + 200 + (1 - sl) * 24);
    g.restore();
  }
  const ca = outCubic(seg(t, T.outro + 0.6, T.outro + 1.2));
  if (ca > 0 && !APP) drawCta(g, W / 2, H * 0.835 + (1 - ca) * 40, t, ca);
  const sa = outCubic(seg(t, T.outro + 0.95, T.outro + 1.5));
  if (sa > 0 && !APP) drawSkip(g, W / 2, H * 0.835 + 150 + (1 - sa) * 30, sa);
  // Up from black at the start.
  const fadeIn = 1 - seg(t, 0, 0.3);
  if (fadeIn > 0) {
    g.fillStyle = `rgba(0,0,0,${fadeIn})`;
    g.fillRect(0, 0, W, H);
  }
}


start({
  duration: DURATION,
  stateAt,
  drawFx,
  images: {
    lockup: '/brand/logo-lockup.png',
    cards: CARDS.map((c) => `${ASSET}/${c.src}.webp`),
  },
});
