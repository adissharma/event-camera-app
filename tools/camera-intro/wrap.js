/**
 * The wrap-up: what a host sees once their event has finished.
 *
 * The roll runs out, the film comes out of the camera, and it develops in
 * front of them, negative to print, before the prints settle into a pile above
 * the night's numbers and the way into the album.
 *
 * Shots, in order (seconds):
 *   0.00  last frames   close on the counter: three last shots, each with a
 *                       flash, tick it down to 0
 *   1.75  unload        one move back to the whole camera; the door drops, the
 *                       film rewinds and the cartridge pops out of the top
 *   3.40  developing    the camera sinks away into a darkroom; the strip
 *                       unrolls down through a pink safelight and each frame
 *                       turns from negative to photo as it passes
 *   6.95  prints        the frames lift off the strip as prints and settle
 *                       into a pile
 *   7.70  wrap          That's a wrap, the night in numbers, Open the album
 *                       and Share with guests, while the prints drift
 */
import {
  THREE,
  W,
  H,
  BACK,
  CAN,
  COUNTER,
  ASSET,
  clamp,
  lerp,
  seg,
  outQuad,
  outCubic,
  inOutSine,
  inOutCubic,
  outBack,
  settle,
  deg,
  v3,
  rand,
  canvas2d,
  qBack,
  drawLines,
  star,
  drawCta,
  drawCard,
  drawSkip,
  start,
} from './camera.js';

/** `?app`: no button or link drawn in, and a drift that repeats every LOOP seconds from LOOP_START (see intro.js). */
const APP = new URLSearchParams(location.search).has('app');
const LOOP = 7.5;
const LOOP_START = 9.6;
const DRIFT_W = (2 * Math.PI) / LOOP;
/**
 * `?camera`: only the part every event shares (the counter running out, the
 * film coming out, the darkroom), for the app to play before it draws the
 * event's own photos developing on top. No strip, prints or text.
 */
const CAMERA_ONLY = new URLSearchParams(location.search).has('camera');
const DURATION = CAMERA_ONLY ? 4.1 : APP ? LOOP_START + LOOP : 11.0;

// ---------------------------------------------------------------- timeline
const T = {
  ticks: [0.5, 0.95, 1.38],
  pull: [1.75, 2.95],
  doorOpen: [2.3, 2.72],
  rewind: [2.76, 3.08],
  pop: [3.12, 3.72],
  sink: [3.4, 4.15],
  dark: [3.35, 4.05],
  strip: [3.62, 7.0],
  sweep: [6.3, 6.9],
  lift: 6.95,
  light: [7.0, 8.0],
  label: 7.7,
  title: 7.85,
  stats: 8.35,
  cta: 8.95,
  share: 9.25,
};

/** The event being wrapped: the example wedding the app ships with. */
/**
 * The event being wrapped: the example wedding the app ships with, its title
 * and stat strip exactly as the event page shows them the minute it ends.
 */
const EVENT = {
  title: 'Amelia and James Wedding Day',
  stats: [
    // The app's copy shows what the example album holds; the promo, its fuller marketing count.
    { n: APP ? 11 : 867, label: 'Photos' },
    { n: 56, label: 'Joined' },
    { n: 1, label: 'Min ago' },
  ],
};

/**
 * The event page's type, at this frame's scale: a 390pt-wide phone drawn
 * 1080px wide. Sizes and colours are the app's own (src/design/typography.ts,
 * colours.ts, event-stat-strip.tsx and the event card's title).
 */
const PT = W / 390;
const TYPE = {
  textPrimary: '#F5F2ED',
  textSecondary: '#A29C94',
  eyebrow: { size: 11 * PT, line: 14 * PT, track: 1.6 * PT },
  title: { size: 38 * PT, line: 44 * PT, width: (390 - 2 * (20 + 4)) * PT },
  figure: { size: 24 * PT, line: 26 * PT },
  label: { size: 12 * PT, line: 16 * PT },
  column: { min: 88 * PT, pad: 12 * PT, height: 42 * PT },
  divider: { h: 26 * PT },
};
const SUMMARY_TOP = H * 0.53;

/** The roll, in the order it comes off the cartridge, and where each print lands. */
const FRAMES = [
  { src: 'print-p13', slot: { x: 0.5, y: 0.255, w: 340, r: -2 } },
  { src: 'print-p08', slot: { x: 0.2, y: 0.2, w: 270, r: -10 } },
  { src: 'print-p05', slot: { x: 0.8, y: 0.2, w: 270, r: 9 } },
  { src: 'print-p07', slot: { x: 0.33, y: 0.1, w: 235, r: 6 } },
  { src: 'print-p10', slot: { x: 0.67, y: 0.095, w: 235, r: -7 } },
  { src: 'print-p03', slot: { x: 0.1, y: 0.345, w: 220, r: -4 } },
  { src: 'print-p06', slot: { x: 0.9, y: 0.345, w: 220, r: 5 } },
  { src: 'print-p11', slot: { x: 0.3, y: 0.385, w: 230, r: 7 } },
  { src: 'print-p14', slot: { x: 0.7, y: 0.385, w: 230, r: -6 } },
];
/** Which prints lift first: the ones in view, then the rest fly in from off the strip. */
const LIFT_ORDER = [4, 5, 6, 3, 7, 2, 8, 1, 0];
/** Back to front. */
const DRAW_ORDER = [3, 4, 5, 6, 1, 2, 7, 8, 0];

const STRIP = { fw: 420, fh: 560, margin: 78, gap: 44 };
const SW = STRIP.fw + STRIP.margin * 2;
const PITCH = STRIP.fh + STRIP.gap;
const HEAD_END = 4500;
const BAND = H * 0.42;

// ---------------------------------------------------------------- motion
const counterAt = (t) => {
  let n = 3;
  T.ticks.forEach((at, i) => {
    const u = seg(t, at + 0.04, at + 0.26);
    n -= i === T.ticks.length - 1 ? outBack(u) : outCubic(u);
  });
  return n;
};

/** The latest shot, and how long ago it went. */
function tickAt(t) {
  let i = -1;
  T.ticks.forEach((at, k) => {
    if (t >= at) i = k;
  });
  return i < 0 ? null : { i, since: t - T.ticks[i] };
}

function doorAngle(t) {
  return deg(-108) * outCubic(seg(t, ...T.doorOpen));
}

function stateAt(t) {
  const e = inOutCubic(seg(t, ...T.pull));
  const pop = seg(t, ...T.pop);
  const wound = T.ticks.reduce((n, at) => n + outCubic(seg(t, at + 0.04, at + 0.3)), 0);
  const s = {
    modelQ: qBack.clone(),
    view: null,
    lensGap: 0,
    lensSpin: 0,
    spinnerOn: true,
    spinnerGap: 0,
    spinnerTurn: wound * deg(55),
    counter: counterAt(t),
    flash: 0.55,
    flashOn: true,
    door: doorAngle(t),
    canOn: pop < 1,
    canGap: 1.3 * outQuad(pop),
    canFall: 7.5 * pop * (0.55 + 0.45 * pop),
    canSpin: deg(540) * outQuad(pop),
    canTilt: deg(24) * outQuad(pop),
    strip: 1 - inOutSine(seg(t, ...T.rewind)),
    shadow: e * (1 - seg(t, ...T.sink)),
    white: false,
    glAlpha: 1 - seg(t, T.sink[0] + 0.15, T.sink[1]),
    dark: inOutSine(seg(t, ...T.dark)),
    light: inOutSine(seg(t, ...T.light)),
  };

  // From the counter to the whole back, in one move, then down and away.
  const hit = settle(t, T.ticks[2] + 0.04, 0.35);
  const sink = inOutCubic(seg(t, ...T.sink));
  const zoom = Math.exp(lerp(Math.log(1060), Math.log(250), e));
  const target = new THREE.Vector3()
    .lerpVectors(v3(COUNTER.x + 0.18, COUNTER.y, BACK - 0.05), v3(0, 0, 0), e)
    .applyQuaternion(s.modelQ);
  const from = new THREE.Vector3().lerpVectors(v3(-0.05, 0.1, 1), v3(0, 0.28, 1), e);
  const drift = 1 + 0.03 * seg(t, 0, T.pull[0]);
  s.view = {
    target,
    from,
    up: v3(0, 1, 0),
    S: zoom * drift * (1 + 0.04 * hit),
    ax: 0.5,
    ay: lerp(0.47, 0.5, e) + 0.75 * sink * sink,
  };
  return s;
}

// ---------------------------------------------------------------- the strip
const stripWave = (y, t) => W / 2 + 64 * Math.sin(y / 520 - Math.min(t, T.strip[1]) * 1.3);
const stripSlope = (y, t) => (64 / 520) * Math.cos(y / 520 - Math.min(t, T.strip[1]) * 1.3);
const headAt = (t) => lerp(-40, HEAD_END, outQuad(seg(t, ...T.strip)));
const bandAt = (t) => lerp(BAND, -500, inOutSine(seg(t, ...T.sweep)));

/** Where frame k sits on the strip, and how far it has developed. */
function framePose(k, t) {
  const y = headAt(t) - (k + 0.5) * PITCH;
  const x = stripWave(y, t);
  const a = -Math.atan(stripSlope(y, t));
  const d = clamp((y - bandAt(t) + 40) / 300);
  return { x, y, a, d: d * d * (3 - 2 * d) };
}

const liftAt = (k) => T.lift + LIFT_ORDER.indexOf(k) * 0.065;

/** Each photo as a positive and as the orange negative it starts as. */
function prepare(img) {
  img.frames = img.photos.map((im) => {
    const make = (negative) => {
      const [c, g] = canvas2d(STRIP.fw, STRIP.fh);
      const k = Math.max(STRIP.fw / im.width, STRIP.fh / im.height);
      const sw = STRIP.fw / k;
      const sh = STRIP.fh / k;
      if (negative) g.filter = 'invert(1) saturate(0.55) contrast(0.9)';
      g.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, 0, 0, STRIP.fw, STRIP.fh);
      g.filter = 'none';
      if (negative) {
        g.globalCompositeOperation = 'multiply';
        g.fillStyle = '#f0a05a';
        g.fillRect(0, 0, STRIP.fw, STRIP.fh);
        g.globalCompositeOperation = 'screen';
        g.fillStyle = 'rgba(70,24,0,.55)';
        g.fillRect(0, 0, STRIP.fw, STRIP.fh);
        g.globalCompositeOperation = 'source-over';
      }
      return c;
    };
    return { pos: make(false), neg: make(true) };
  });
}

function drawStrip(g, t, img, alpha) {
  if (alpha <= 0) return;
  const { fw, fh, margin } = STRIP;
  for (let k = FRAMES.length - 1; k >= 0; k--) {
    const f = framePose(k, t);
    if (f.y < -PITCH || f.y > H + PITCH) continue;
    const lifted = t >= liftAt(k);
    g.save();
    g.globalAlpha = alpha;
    g.translate(f.x, f.y);
    g.rotate(f.a);
    // The film base, a touch longer than a frame so neighbours join.
    g.fillStyle = '#2a1509';
    g.fillRect(-SW / 2, -PITCH / 2 - 1, SW, PITCH + 2);
    // Sprocket holes, cut right through.
    g.globalCompositeOperation = 'destination-out';
    for (let j = 0; j < 6; j++) {
      const hy = -PITCH / 2 + (j + 0.5) * (PITCH / 6);
      for (const side of [-1, 1]) {
        g.beginPath();
        g.roundRect(side * (fw / 2 + margin / 2) - 13, hy - 18, 26, 36, 6);
        g.fill();
      }
    }
    g.globalCompositeOperation = 'source-over';
    // Edge printing, as on real film.
    g.fillStyle = 'rgba(242,154,60,.85)';
    g.font = '600 22px "Instrument Sans"';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.save();
    g.translate(-(fw / 2 + margin / 2) - 26, 0);
    g.rotate(-Math.PI / 2);
    g.fillText(`STILLS 400   ${k + 1}`, 0, 0);
    g.restore();
    g.save();
    g.translate(fw / 2 + margin / 2 + 26, 0);
    g.rotate(Math.PI / 2);
    g.fillText(`${k + 1}A  ▸`, 0, 0);
    g.restore();
    // The frame: negative, developing into the photo.
    if (!lifted) {
      // Developed wherever the frame has passed the light: a wipe down the
      // frame that follows the line, glowing where it is still coming up.
      const fr = img.frames[k];
      const cut = clamp(bandAt(t) - f.y, -fh / 2 - 40, fh / 2 + 40);
      g.drawImage(fr.neg, -fw / 2, -fh / 2);
      if (cut < fh / 2) {
        const top = Math.max(-fh / 2, cut);
        g.save();
        g.beginPath();
        g.rect(-fw / 2, top, fw, fh / 2 - top);
        g.clip();
        g.drawImage(fr.pos, -fw / 2, -fh / 2);
        g.globalCompositeOperation = 'lighter';
        const glow = g.createLinearGradient(0, cut, 0, cut + 220);
        glow.addColorStop(0, `rgba(255,95,174,${0.55 * alpha * clamp((cut + fh / 2) / 140)})`);
        glow.addColorStop(1, 'rgba(255,95,174,0)');
        g.fillStyle = glow;
        g.fillRect(-fw / 2, top, fw, 240);
        g.restore();
      }
    } else {
      g.fillStyle = '#140a05';
      g.fillRect(-fw / 2, -fh / 2, fw, fh);
    }
    g.restore();
  }
}

/** The safelight: a soft pink line the film develops as it passes through. */
function drawSafelight(g, t, a) {
  if (a <= 0) return;
  const y = bandAt(t);
  g.save();
  g.globalCompositeOperation = 'lighter';
  const wash = g.createLinearGradient(0, y - 260, 0, y + 260);
  wash.addColorStop(0, 'rgba(255,70,160,0)');
  wash.addColorStop(0.5, `rgba(255,70,160,${0.26 * a})`);
  wash.addColorStop(1, 'rgba(255,70,160,0)');
  g.fillStyle = wash;
  g.fillRect(0, y - 260, W, 520);
  const line = g.createLinearGradient(0, y - 6, 0, y + 6);
  line.addColorStop(0, 'rgba(255,200,230,0)');
  line.addColorStop(0.5, `rgba(255,220,238,${0.8 * a})`);
  line.addColorStop(1, 'rgba(255,200,230,0)');
  g.fillStyle = line;
  g.fillRect(0, y - 6, W, 12);
  g.restore();
}

// ---------------------------------------------------------------- the wrap
function drawPrints(g, t, img) {
  for (const k of DRAW_ORDER) {
    const at = liftAt(k);
    if (t < at) continue;
    const f = framePose(k, at);
    const { slot } = FRAMES[k];
    const p = seg(t, at, at + 0.62);
    const e = outBack(p);
    const m = outCubic(p);
    const sx = slot.x * W;
    const sy = slot.y * H;
    // Once down, each print drifts a little on its own.
    const tau = t - at - 0.62;
    const hover = tau > 0 ? inOutSine(clamp(tau / 1.2)) : 0;
    const dx = hover * 6 * Math.sin(tau * DRIFT_W + k * 1.7);
    const dy = hover * 9 * Math.sin(tau * DRIFT_W * 2 + k);
    const dr = hover * 1.4 * Math.sin(tau * DRIFT_W + k * 2.3);
    const x = lerp(f.x, sx, e) + dx;
    const y = lerp(f.y, sy, e) + dy;
    const w = lerp(STRIP.fw, slot.w, m) * (1 + 0.08 * Math.sin(Math.PI * p));
    const r = lerp((f.a * 180) / Math.PI, slot.r, e) + dr;
    drawCard(g, img.photos[k], x, y, w, r, 1);
  }
}

/** Breaks the title into lines no wider than the event card allows, as the app wraps it. */
function titleLines(g) {
  const lines = [];
  let line = '';
  for (const word of EVENT.title.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > TYPE.title.width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  lines.push(line);
  return lines;
}

/**
 * The wrap's heading: "That's a wrap" as the eyebrow over the event's own
 * title, then the event page's stat strip beneath it, as the host will find
 * them when they open the event.
 */
function drawSummary(g, t) {
  let y = SUMMARY_TOP;
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  // Eyebrow: wide-tracked uppercase sans, secondary.
  const ea = outCubic(seg(t, T.label, T.label + 0.5));
  if (ea > 0) {
    g.globalAlpha = ea;
    g.fillStyle = TYPE.textSecondary;
    g.font = `500 ${TYPE.eyebrow.size}px "Instrument Sans"`;
    g.letterSpacing = `${TYPE.eyebrow.track}px`;
    g.fillText("THAT'S A WRAP!", W / 2 + TYPE.eyebrow.track / 2, y + TYPE.eyebrow.line / 2 + (1 - ea) * 16);
    g.letterSpacing = '0px';
  }
  y += TYPE.eyebrow.line + 8 * PT;

  // Title: the display serif, primary, wrapping rather than shrinking.
  g.font = `${TYPE.title.size}px "Isolde"`;
  titleLines(g).forEach((line, i) => {
    const u = outCubic(seg(t, T.title + i * 0.12, T.title + i * 0.12 + 0.55));
    if (u > 0) {
      g.globalAlpha = u;
      g.fillStyle = TYPE.textPrimary;
      g.fillText(line, W / 2, y + TYPE.title.line * (i + 0.5) + (1 - u) * 36);
    }
  });
  y += TYPE.title.line * titleLines(g).length + 4 * PT;

  // The stat strip: italic serif figures, small secondary labels, short hairlines.
  g.font = `italic 500 ${TYPE.figure.size}px "Cormorant Numerals"`;
  const values = EVENT.stats.map((st) => st.n.toLocaleString('en-GB'));
  g.font = `${TYPE.label.size}px -apple-system, system-ui, sans-serif`;
  const widths = EVENT.stats.map((st, i) => {
    g.font = `italic 500 ${TYPE.figure.size}px "Cormorant Numerals"`;
    const fw = g.measureText(values[i]).width;
    g.font = `${TYPE.label.size}px -apple-system, system-ui, sans-serif`;
    return Math.max(TYPE.column.min, Math.max(fw, g.measureText(st.label).width) + TYPE.column.pad * 2);
  });
  const total = widths.reduce((a, b) => a + b, 0);
  const mid = y + TYPE.column.height / 2;
  const block = TYPE.figure.line + TYPE.label.line;
  let x = W / 2 - total / 2;
  EVENT.stats.forEach((st, i) => {
    const at = T.stats + i * 0.12;
    const a = outCubic(seg(t, at, at + 0.45));
    const cx = x + widths[i] / 2;
    if (i > 0) {
      const la = outCubic(seg(t, at - 0.05, at + 0.4));
      g.globalAlpha = la;
      g.fillStyle = 'rgba(255,255,255,.22)';
      g.fillRect(x - 0.5, mid - (TYPE.divider.h * la) / 2, 1.5, TYPE.divider.h * la);
    }
    if (a > 0) {
      const n = Math.round(st.n * outCubic(seg(t, at, at + 0.9)));
      const rise = (1 - a) * 18;
      g.globalAlpha = a;
      g.fillStyle = TYPE.textPrimary;
      g.font = `italic 500 ${TYPE.figure.size}px "Cormorant Numerals"`;
      g.fillText(n.toLocaleString('en-GB'), cx, mid - block / 2 + TYPE.figure.line / 2 + rise);
      g.fillStyle = TYPE.textSecondary;
      g.font = `${TYPE.label.size}px -apple-system, system-ui, sans-serif`;
      g.fillText(st.label, cx, mid + block / 2 - TYPE.label.line / 2 + rise);
    }
    x += widths[i];
  });
  g.restore();
}

const TITLE_SPARKS = (() => {
  const r = rand(7);
  return Array.from({ length: 9 }, (_, i) => ({
    x: 0.14 + (i / 8) * 0.72 + (r() - 0.5) * 0.06,
    y: SUMMARY_TOP / H + 0.045 + (r() - 0.5) * 0.08,
    t: T.title + 0.3 + r() * 0.5,
    s: 10 + r() * 16,
  }));
})();

// ---------------------------------------------------------------- effects
const ZERO_LINES = [
  { a: 150, r: 300, len: 110 },
  { a: 35, r: 290, len: 120, delay: 0.05 },
  { a: 95, r: 330, len: 90, delay: 0.08 },
  { a: -30, r: 300, len: 90, delay: 0.1 },
  { a: 210, r: 300, len: 80, delay: 0.12 },
];
const POP_LINES = [
  { a: 110, r: 120, len: 90 },
  { a: 60, r: 130, len: 100, delay: 0.05 },
  { a: 150, r: 120, len: 80, delay: 0.08 },
  { a: 20, r: 120, len: 70, delay: 0.1 },
];

function drawFx(g, t, project, img) {
  g.clearRect(0, 0, W, H);

  // Each of the last shots fires the flash; the light spills into the close-up.
  const tick = tickAt(t);
  if (tick && t < T.pull[0] + 0.3) {
    const a = 0.5 * Math.exp(-tick.since * 9) * (tick.since < 0.03 ? tick.since / 0.03 : 1);
    if (a > 0.005) {
      const bloom = g.createRadialGradient(W * 0.85, H * 0.1, 0, W * 0.85, H * 0.1, H * 0.9);
      bloom.addColorStop(0, `rgba(255,252,246,${a})`);
      bloom.addColorStop(1, `rgba(255,240,236,${a * 0.3})`);
      g.fillStyle = bloom;
      g.fillRect(0, 0, W, H);
    }
  }
  const zero = T.ticks[2] + 0.12;
  if (t >= zero && t < zero + 0.45) {
    const [x, y] = project(v3(COUNTER.x, COUNTER.y, BACK - 0.05));
    drawLines(g, x, y, ZERO_LINES, seg(t, zero, zero + 0.45));
  }
  if (t >= T.pop[0] && t < T.pop[0] + 0.4) {
    const [x, y] = project(v3(CAN.x, CAN.h / 2, BACK));
    drawLines(g, x, y, POP_LINES, seg(t, T.pop[0], T.pop[0] + 0.4));
  }

  // The darkroom: the strip unrolls down through the safelight and develops.
  const stripAlpha = 1 - seg(t, T.lift + 0.1, T.lift + 0.55);
  if (!CAMERA_ONLY && t >= T.strip[0]) drawStrip(g, t, img, stripAlpha);
  drawSafelight(g, t, seg(t, T.strip[0] - 0.3, T.strip[0] + 0.2) * (1 - seg(t, T.sweep[1] - 0.1, T.sweep[1] + 0.2)));
  // The prints, the wrap and the way in.
  if (!CAMERA_ONLY) drawPrints(g, t, img);
  if (!CAMERA_ONLY) drawSummary(g, t);
  g.fillStyle = '#fff';
  for (const sp of TITLE_SPARKS) {
    const q = seg(t, sp.t, sp.t + 0.4);
    if (q <= 0 || q >= 1) continue;
    g.shadowColor = 'rgba(255,200,235,.9)';
    g.shadowBlur = 14;
    star(g, sp.x * W, sp.y * H, sp.s * Math.sin(q * Math.PI));
    g.shadowBlur = 0;
  }
  const ca = outCubic(seg(t, T.cta, T.cta + 0.6));
  if (ca > 0 && !APP) drawCta(g, W / 2, H * 0.835 + (1 - ca) * 40, t, ca, 'Open the album');
  const sa = outCubic(seg(t, T.share, T.share + 0.55));
  if (sa > 0 && !APP) drawSkip(g, W / 2, H * 0.835 + 150 + (1 - sa) * 30, sa, 'Share with guests');

  const fadeIn = 1 - seg(t, 0, 0.3);
  if (fadeIn > 0) {
    g.fillStyle = `rgba(0,0,0,${fadeIn})`;
    g.fillRect(0, 0, W, H);
  }
}

// ---------------------------------------------------------------- backdrop
function drawBg(g, s, t, backdrop) {
  g.drawImage(backdrop, 0, 0);
  // Into the darkroom.
  if (s.dark > 0) {
    g.fillStyle = `rgba(8,3,12,${0.92 * s.dark})`;
    g.fillRect(0, 0, W, H);
    const y = bandAt(t);
    const glow = g.createRadialGradient(W / 2, y, 0, W / 2, y, H * 0.62);
    const a = s.dark * (1 - s.light) * 0.32;
    glow.addColorStop(0, `rgba(190,30,110,${a})`);
    glow.addColorStop(1, 'rgba(190,30,110,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);
  }
  // And up into a soft violet for the wrap, lit behind the prints.
  if (s.light > 0) {
    const glow = g.createRadialGradient(W / 2, H * 0.26, 0, W / 2, H * 0.26, H * 0.55);
    glow.addColorStop(0, `rgba(92,40,190,${0.55 * s.light})`);
    glow.addColorStop(0.6, `rgba(40,14,90,${0.35 * s.light})`);
    glow.addColorStop(1, 'rgba(10,4,24,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);
  }
}

start({
  duration: DURATION,
  stateAt,
  drawFx,
  drawBg,
  prepare,
  images: {
    photos: FRAMES.map((f) => `${ASSET}/photo/${f.src}.webp`),
  },
});
