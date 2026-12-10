/**
 * The mechanics of the film counter, kept free of React so they can be tested.
 *
 * The counter is a flat strip with every number printed on it, higher numbers
 * above, sliding behind a small convex window. One continuous `position` says
 * which number sits under the middle of the window (fractions are the strip
 * mid-slide), so any in-between value draws a believable state, including the
 * small overshoot a spring produces. The window's fishbowl distortion is in
 * `fishbowl` below.
 */

/**
 * How far the counter winds back before the opening spin.
 *
 * Long enough to read as a mechanism engaging, short enough that it is over
 * in about a second.
 */
export const OPENING_SPIN_STEPS = 20;

/**
 * No limit: the strip has ∞ printed where 100 would be, with a run of numbers
 * below it, so the counter spins up fast through the nineties into ∞ rather
 * than simply showing it.
 */
export const INFINITY_FACE = 100;
export const INFINITY_RUN_FROM = 60;
/**
 * Places left blank just under ∞, so once it settles nothing is printed
 * beneath it: it reads as no limit, not as the number after 99.
 */
const INFINITY_BLANK = 2;

/** The numbers printed below ∞, the run the strip spins up through. */
export function infinityFaces(): number[] {
  const faces: number[] = [];
  for (let n = INFINITY_RUN_FROM; n < INFINITY_FACE - INFINITY_BLANK; n += 1) faces.push(n);
  return faces;
}

/** Where a spin up into ∞ starts: from where the strip is, within the printed run. */
export function infinityRollStart(from: number): number {
  return Math.min(INFINITY_FACE, Math.max(INFINITY_RUN_FROM, from));
}

/** Numbers printed beyond the window's reach, so the drum never looks blank. */
const FACE_MARGIN = 3;

/** The value the shown count should be: whole, and never below zero. */
export function displayableCount(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

/**
 * The numbers to print on the drum for a count of `target`: enough below it
 * to show its lower neighbours, and enough above for the opening spin and for
 * the step back down from a previous count.
 */
export function drumFaces(target: number): number[] {
  const low = Math.max(0, target - FACE_MARGIN);
  const high = target + OPENING_SPIN_STEPS + FACE_MARGIN;
  const faces: number[] = [];
  for (let n = low; n <= high; n += 1) faces.push(n);
  return faces;
}

/**
 * Where a roll to `target` should start from, kept within the printed faces:
 * a jump bigger than the drum carries starts from as far as it can reach.
 */
export function rollStart(from: number, target: number): number {
  const reach = OPENING_SPIN_STEPS;
  return Math.min(target + reach, Math.max(Math.max(0, target - FACE_MARGIN), from));
}

/**
 * How long a step from `from` to `to` should take, in milliseconds.
 *
 * One frame advancing is a deliberate click; a bigger jump rolls through its
 * numbers a little quicker per number so it never drags.
 */
export function stepDurationMs(from: number, to: number): number {
  const distance = Math.abs(to - from);
  if (distance <= 1) return 360;
  return Math.min(900, 300 + distance * 55);
}

/** Type size for a count, so three or more digits still fit the window. */
export function numeralSizeFor(value: number, base: number): number {
  const digits = String(Math.max(0, Math.floor(value))).length;
  if (digits <= 2) return base;
  return Math.round(base * (digits === 3 ? 0.78 : 0.62));
}

/**
 * Where a point printed `offset` points from the middle of the strip appears
 * through the window's convex bubble, and how it is stretched there.
 *
 * Barrel distortion: the middle is magnified by `magnification`, and the
 * further a point lies from it the more the curve of the glass squeezes it
 * towards the rim: pulled inward, flattened, narrowed, and tipped away.
 * `reach` sets how quickly that happens (points from the middle).
 */
export function fishbowl(offset: number, reach: number, magnification: number) {
  'worklet';
  const u = offset / reach;
  const t = Math.tanh(u);
  return {
    /** Apparent offset from the middle of the window. */
    y: reach * t * magnification,
    /** Vertical stretch: the slope of the mapping at that point. */
    scaleY: magnification * (1 - t * t),
    /** Horizontal stretch: the glass narrows what it shows near its rim. */
    scaleX: magnification * (1 - 0.34 * Math.min(1, u * u)),
    /** -1 at the top rim, 0 in the middle, 1 at the bottom. */
    curve: t,
  };
}
