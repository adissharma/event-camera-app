import {
  OPENING_SPIN_STEPS,
  displayableCount,
  drumFaces,
  INFINITY_FACE,
  INFINITY_RUN_FROM,
  infinityFaces,
  infinityRollStart,
  fishbowl,
  numeralSizeFor,
  rollStart,
  stepDurationMs,
} from './film-counter-math';

describe('displayableCount', () => {
  it('never shows a negative or fractional count', () => {
    expect(displayableCount(-3)).toBe(0);
    expect(displayableCount(4.9)).toBe(4);
    expect(displayableCount(Number.NaN)).toBe(0);
  });
});

describe('drumFaces', () => {
  it('prints the count, its neighbours, and room for the opening spin', () => {
    const faces = drumFaces(27);
    expect(faces).toContain(26);
    expect(faces).toContain(27);
    expect(faces).toContain(28);
    expect(faces).toContain(27 + OPENING_SPIN_STEPS);
  });

  it('prints nothing below zero', () => {
    expect(Math.min(...drumFaces(0))).toBe(0);
    expect(Math.min(...drumFaces(1))).toBe(0);
  });

  it('is one continuous run of numbers', () => {
    const faces = drumFaces(12);
    faces.forEach((n, i) => {
      if (i > 0) expect(n - faces[i - 1]).toBe(1);
    });
  });
});

describe('rollStart', () => {
  it('starts an ordinary step from where the drum is', () => {
    expect(rollStart(27, 26)).toBe(27);
    expect(rollStart(5, 6)).toBe(5);
  });

  it('starts an oversized jump from as far as the drum is printed', () => {
    expect(rollStart(80, 10)).toBe(10 + OPENING_SPIN_STEPS);
    expect(rollStart(0, 40)).toBe(37);
  });
});

describe('stepDurationMs', () => {
  it('gives a single frame a deliberate click and caps longer rolls', () => {
    expect(stepDurationMs(8, 7)).toBe(360);
    expect(stepDurationMs(30, 2)).toBe(900);
    expect(stepDurationMs(5, 8)).toBeLessThan(900);
  });
});

describe('numeralSizeFor', () => {
  it('keeps one and two digits at full size and shrinks longer counts', () => {
    expect(numeralSizeFor(7, 30)).toBe(30);
    expect(numeralSizeFor(27, 30)).toBe(30);
    expect(numeralSizeFor(120, 30)).toBeLessThan(30);
    expect(numeralSizeFor(1200, 30)).toBeLessThan(numeralSizeFor(120, 30));
  });
});

describe('fishbowl', () => {
  const reach = 44;
  const magnification = 1.25;

  it('magnifies the middle of the window', () => {
    const middle = fishbowl(0, reach, magnification);
    expect(middle.y).toBe(0);
    expect(middle.scaleY).toBeCloseTo(magnification);
    expect(middle.scaleX).toBeCloseTo(magnification);
  });

  it('squeezes numbers more the further they are from the middle', () => {
    const near = fishbowl(30, reach, magnification);
    const far = fishbowl(60, reach, magnification);
    expect(near.scaleY).toBeLessThan(magnification);
    expect(far.scaleY).toBeLessThan(near.scaleY);
    expect(far.scaleX).toBeLessThan(near.scaleX);
    // Pulled inward: the gap shrinks the further out it is.
    expect(far.y - near.y).toBeLessThan(near.y);
  });

  it('is symmetric above and below', () => {
    const above = fishbowl(-30, reach, magnification);
    const below = fishbowl(30, reach, magnification);
    expect(above.y).toBeCloseTo(-below.y);
    expect(above.scaleY).toBeCloseTo(below.scaleY);
    expect(above.curve).toBeCloseTo(-below.curve);
  });

  it('never lets a number cross the rim', () => {
    expect(Math.abs(fishbowl(10_000, reach, magnification).y)).toBeLessThanOrEqual(reach * magnification);
  });
});

describe('infinity', () => {
  it('prints the run below ∞ with a blank stretch just under it', () => {
    const faces = infinityFaces();
    expect(faces[0]).toBe(INFINITY_RUN_FROM);
    expect(faces).not.toContain(INFINITY_FACE);
    // Nothing printed in the window's reach below ∞ once it settles.
    expect(faces).not.toContain(INFINITY_FACE - 1);
    expect(faces).not.toContain(INFINITY_FACE - 2);
  });

  it('spins up into ∞ from where the strip is, within the printed run', () => {
    expect(infinityRollStart(16)).toBe(INFINITY_RUN_FROM);
    expect(infinityRollStart(80)).toBe(80);
    expect(infinityRollStart(140)).toBe(INFINITY_FACE);
  });
});
