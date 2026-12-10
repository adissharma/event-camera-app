/**
 * The disposable camera's film counter and wind wheel, as the app draws them
 * (`src/features/media/disposable-camera/film-counter.tsx`, `film-spinner.tsx`):
 * numbers printed on a flat strip behind a convex window, and a ribbed wheel
 * geared to the strip. Shared by the static page and the timeline, so the
 * first frame the page serves is the same one the timeline then draws.
 */

/** Numbers either side of the middle one that the window can show. */
export const COUNTER_SLOTS = 3;
/** Distance between numbers on the strip. */
const PITCH = 36;
const LENS_REACH = 36;
const LENS_MAGNIFICATION = 1.34;
const LENS_TILT = 52;

const r = (v: number) => Math.round(v * 1000) / 1000;

/** How a number printed `offset` px from the strip's middle looks through the glass. */
export function lensed(offset: number) {
  if (Math.abs(offset) > PITCH * 3.2) return { transform: 'scaleY(0)', opacity: 0 };
  const u = offset / LENS_REACH;
  const t = Math.tanh(u);
  const y = LENS_REACH * t * LENS_MAGNIFICATION;
  const scaleY = Math.max(0.001, LENS_MAGNIFICATION * (1 - t * t));
  const scaleX = LENS_MAGNIFICATION * (1 - 0.34 * Math.min(1, u * u));
  const beyondRim = Math.min(1, Math.max(0, (Math.abs(offset) / PITCH - 1.2) / 0.5));
  return {
    transform: `perspective(240px) translateY(${r(y)}px) rotateX(${r(-t * LENS_TILT)}deg) scale(${r(scaleX)},${r(scaleY)})`,
    opacity: r((1 - 0.82 * Math.pow(Math.abs(t), 1.1)) * (1 - beyondRim)),
  };
}

/** The numbers the window shows with the strip at `position`, from the top slot down. */
export function counterFaces(position: number) {
  const middle = Math.round(position);
  const faces: { label: string; transform: string; opacity: number }[] = [];
  for (let k = -COUNTER_SLOTS; k <= COUNTER_SLOTS; k++) {
    // Higher numbers sit above: the strip moves up as the count goes down.
    const n = middle - k;
    const look = lensed((position - n) * PITCH);
    faces.push({ label: n >= 0 ? String(n) : '', ...look });
  }
  return faces;
}

export const RIBS = 44;
const RIB_STEP = (2 * Math.PI) / RIBS;
/** The wheel turns three ribs for every frame the film advances. */
const TURN_PER_FRAME = RIB_STEP * 3;
const WHEEL_RADIUS = 65;

/** One rib of the wind wheel, with the film at `position`. */
export function rib(index: number, position: number) {
  let theta = (index * RIB_STEP - position * TURN_PER_FRAME) % (2 * Math.PI);
  if (theta > Math.PI) theta -= 2 * Math.PI;
  if (theta <= -Math.PI) theta += 2 * Math.PI;
  if (Math.abs(theta) >= Math.PI / 2) return { transform: 'scaleY(0)', opacity: 0 };
  const facing = Math.cos(theta);
  return {
    transform: `translateY(${r(WHEEL_RADIUS * Math.sin(theta))}px) scaleY(${r(facing)})`,
    opacity: r(0.35 + 0.65 * facing),
  };
}
