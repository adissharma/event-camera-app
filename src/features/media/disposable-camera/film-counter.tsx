import { useCallback, useEffect, useId, useMemo, useRef } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, Ellipse, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { AppText } from '@/components/ui/text';
import { useMotion } from '@/design';

import {
  INFINITY_FACE,
  INFINITY_RUN_FROM,
  OPENING_SPIN_STEPS,
  displayableCount,
  infinityFaces,
  infinityRollStart,
  drumFaces,
  fishbowl,
  numeralSizeFor,
  rollStart,
  stepDurationMs,
} from './film-counter-math';
import { cameraHaptics } from './haptics';
import { counter, shadow, surface } from './materials';

/**
 * `number`: shots remaining. `'∞'`: no limit applies. `null`: not known yet
 * (the strip shows blank until the real count arrives, then winds to it).
 */
export type FilmCounterValue = number | '∞' | null;

export interface FilmCounterProps {
  value: FilmCounterValue;
  /**
   * While true, the counter keeps showing what it already shows and ignores
   * new values. Used while the shot being posted is out of sight under its
   * preview, so the frame advancing happens where the guest can see it.
   */
  hold?: boolean;
  /**
   * The strip's position, when something else on the camera is geared to it
   * (the wind wheel). Owned here if not supplied.
   */
  position?: SharedValue<number>;
  /** Delay before the opening wind, so it lands after the screen arrives. */
  openingDelayMs?: number;
  /**
   * False keeps the wind silent: for a picture of the camera (the creation
   * preview) whose own control already gives the feedback.
   */
  haptics?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const COUNTER_WIDTH = 60;
export const COUNTER_HEIGHT = 140;
const RADIUS = 18;

/** Distance between numbers as printed on the flat strip. */
const PITCH = 36;
/** How far from the middle the glass's curve takes hold, and how much it enlarges. */
const LENS_REACH = 36;
const LENS_MAGNIFICATION = 1.34;
/** How far the glass tips what it shows near its rim, at most. */
const LENS_TILT_DEGREES = 52;
const NUMERAL_SIZE = 28;
/** Haptic ticks closer together than this merge into the blur of the wind. */
const TICK_INTERVAL_MS = 55;

/** URL-safe, page-unique ids for the glass's SVG gradients. */
function useSvgId(prefix: string) {
  return `${prefix}${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

/**
 * The signature exposure counter, built like a real disposable's: numbers
 * printed on a flat strip, with a dot between each, sliding behind a small
 * convex window. The strip itself is flat and moves straight up and down; all
 * the curvature comes from the glass, which magnifies the number under its
 * middle and squeezes, narrows and tips the ones near its rim, fishbowl-style.
 *
 * One continuous `position` drives the strip, so however the motion runs it
 * always comes to rest exactly on the real count. It is a display: nothing
 * about it can be dragged or changed by touch.
 */
export function FilmCounter({
  value,
  hold = false,
  position: externalPosition,
  openingDelayMs = 260,
  haptics = true,
  style,
}: FilmCounterProps) {
  const motion = useMotion();
  const infinite = value === '∞';
  // No limit is wound to like a number: ∞ is printed where 100 would be.
  const target = infinite ? INFINITY_FACE : typeof value === 'number' ? displayableCount(value) : null;

  // Start wound back with the numbers hidden, so the first frame drawn is
  // never a number that isn't the count: they appear as the wind begins.
  const ownPosition = useSharedValue(
    target === null ? 0 : infinite ? INFINITY_RUN_FROM : target + OPENING_SPIN_STEPS,
  );
  const position = externalPosition ?? ownPosition;
  const ready = useSharedValue(0);
  const hasOpened = useRef(false);
  const lastTickAt = useRef(0);

  const faces = useMemo(
    () => (target === null ? [] : infinite ? infinityFaces() : drumFaces(target)),
    [infinite, target],
  );
  const numeralSize = numeralSizeFor(infinite ? INFINITY_FACE - 1 : target ?? 0, NUMERAL_SIZE);

  const tick = useCallback(() => {
    const now = Date.now();
    if (now - lastTickAt.current < TICK_INTERVAL_MS) return;
    lastTickAt.current = now;
    if (haptics) cameraHaptics.tick();
  }, [haptics]);

  const settle = useCallback(() => {
    if (haptics) cameraHaptics.settle();
  }, [haptics]);

  useAnimatedReaction(
    () => Math.round(position.get()),
    (current, previous) => {
      if (previous === null || current === previous || ready.get() < 0.5) return;
      scheduleOnRN(tick);
    },
    [tick],
  );

  useEffect(() => {
    if (target === null) return;

    const onSettled = (finished?: boolean) => {
      'worklet';
      if (finished) scheduleOnRN(settle);
    };

    if (!hasOpened.current) {
      hasOpened.current = true;

      if (motion.reduceMotion) {
        position.set(target);
        ready.set(withTiming(1, { duration: motion.duration('micro') }));
        return;
      }

      if (infinite) {
        // No limit: the strip spins up, gathering speed through the sixties
        // and seventies and racing through the nineties, into ∞.
        position.set(INFINITY_RUN_FROM);
        ready.set(withDelay(openingDelayMs, withTiming(1, { duration: 120 })));
        position.set(
          withDelay(
            openingDelayMs,
            withSequence(
              withTiming(target + 0.1, { duration: 1300, easing: Easing.bezier(0.5, 0, 0.18, 1) }),
              withSpring(target, { damping: 13, stiffness: 320, mass: 0.7 }, onSettled),
            ),
          ),
        );
        return;
      }

      // Wind back, then let the mechanism run down onto the real count: fast
      // at first, slowing with inertia, a hair past, and back into the detent.
      position.set(target + OPENING_SPIN_STEPS);
      ready.set(withDelay(openingDelayMs, withTiming(1, { duration: 120 })));
      position.set(
        withDelay(
          openingDelayMs,
          withSequence(
            withTiming(target - 0.1, {
              duration: 1050,
              easing: Easing.bezier(0.12, 0.6, 0.24, 1),
            }),
            withSpring(target, { damping: 13, stiffness: 320, mass: 0.7 }, onSettled),
          ),
        ),
      );
      return;
    }

    if (hold) return;

    const from = infinite ? infinityRollStart(position.get()) : rollStart(position.get(), target);
    if (Math.abs(from - target) < 0.001) return;

    if (motion.reduceMotion) {
      cancelAnimation(position);
      position.set(target);
      settle();
      return;
    }

    // A frame advancing: the strip gathers, slides over, and seats itself in
    // the detent with a small overshoot.
    const direction = Math.sign(target - from);
    position.set(from);
    position.set(
      withSequence(
        withTiming(target + direction * 0.08, {
          // The run up into ∞ races; a count steps.
          duration: infinite ? 950 : stepDurationMs(from, target),
          easing: Easing.bezier(0.55, 0, 0.15, 1),
        }),
        withSpring(target, { damping: 15, stiffness: 420, mass: 0.6 }, onSettled),
      ),
    );
  }, [hold, infinite, motion, openingDelayMs, position, ready, settle, target]);

  const accessibilityLabel =
    value === '∞'
      ? 'No shot limit'
      : target === null
        ? 'Shots left: loading'
        : `${target} ${target === 1 ? 'shot' : 'shots'} left`;

  return (
    <View
      style={[S.window, style]}
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel}
      accessibilityLiveRegion="polite"
    >
      <View style={S.strip}>
        {faces.map((n, i) => (
          <PrintedNumber key={n} n={n} position={position} ready={ready} size={numeralSize} withDot={i > 0} />
        ))}
        {infinite ? (
          // Printed where 100 would be, above a blank stretch of strip.
          <PrintedNumber
            n={INFINITY_FACE}
            label="∞"
            position={position}
            ready={ready}
            size={NUMERAL_SIZE + 3}
            withDot={false}
          />
        ) : null}
      </View>

      <IndexMarks />
      <Bubble />
    </View>
  );
}

/**
 * One printed number (and the dot printed just below it), as seen through
 * the bubble: flat on the strip, distorted only by the glass.
 */
function PrintedNumber({
  n,
  label,
  position,
  ready,
  size,
  withDot,
}: {
  n: number;
  /** Printed instead of the number at this place on the strip (∞). */
  label?: string;
  position: SharedValue<number>;
  ready: SharedValue<number>;
  size: number;
  withDot: boolean;
}) {
  const numberStyle = useAnimatedStyle(() => lensed((position.get() - n) * PITCH, ready.get(), true));
  // The dot is printed halfway to the number below.
  const dotStyle = useAnimatedStyle(() => lensed((position.get() - n + 0.5) * PITCH, ready.get(), false));

  return (
    <>
      <Animated.View style={[S.slot, numberStyle]}>
        <AppText style={[S.numeral, { fontSize: size }]} maxFontSizeMultiplier={1}>
          {label ?? n}
        </AppText>
      </Animated.View>
      {withDot ? (
        <Animated.View style={[S.slot, dotStyle]}>
          <View style={S.dot} />
        </Animated.View>
      ) : null}
    </>
  );
}

/** Places something printed `offset` points from the strip's middle, as the glass shows it. */
function lensed(offset: number, ready: number, tilt: boolean) {
  'worklet';
  if (Math.abs(offset) > PITCH * 3.2) {
    return { opacity: 0, transform: [{ perspective: 240 }, { translateY: 0 }, { rotateX: '0deg' }, { scaleX: 1 }, { scaleY: 0.001 }] };
  }
  const view = fishbowl(offset, LENS_REACH, LENS_MAGNIFICATION);
  // Past the first neighbours the glass curves away too steeply to see
  // through: what is printed there fades into the shadowed rim.
  const distance = Math.abs(offset) / PITCH;
  const beyondRim = Math.min(1, Math.max(0, (distance - 1.2) / 0.5));
  // Only the number under the middle of the glass is read clearly; anything
  // the bubble has curved away is a dim glimpse.
  return {
    opacity: ready * (1 - 0.82 * Math.pow(Math.abs(view.curve), 1.1)) * (1 - beyondRim),
    transform: [
      { perspective: 240 },
      { translateY: view.y },
      // Tipped away from the middle, so the far edge of each number narrows
      // the way print does on the shoulder of a magnifier.
      { rotateX: `${tilt ? -view.curve * LENS_TILT_DEGREES : 0}deg` },
      { scaleX: view.scaleX },
      { scaleY: Math.max(0.001, view.scaleY) },
    ],
  };
}

/** Small printed index marks either side, pointing at the current number. */
function IndexMarks() {
  return (
    <Svg width={COUNTER_WIDTH} height={COUNTER_HEIGHT} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Path
        d={`M3 ${COUNTER_HEIGHT / 2 - 3.5}L7.5 ${COUNTER_HEIGHT / 2}L3 ${COUNTER_HEIGHT / 2 + 3.5}Z`}
        fill="rgba(255,255,255,0.5)"
      />
      <Path
        d={`M${COUNTER_WIDTH - 3} ${COUNTER_HEIGHT / 2 - 3.5}L${COUNTER_WIDTH - 7.5} ${COUNTER_HEIGHT / 2}L${COUNTER_WIDTH - 3} ${COUNTER_HEIGHT / 2 + 3.5}Z`}
        fill="rgba(255,255,255,0.5)"
      />
    </Svg>
  );
}

/**
 * The convex glass over the strip: a shadowed rim where it curves down into
 * the body, a bright highlight where it catches the light above, and a faint
 * glow at its lower edge where that light comes back out.
 */
function Bubble() {
  const rimId = useSvgId('rim');
  const glintId = useSvgId('glint');
  const glowId = useSvgId('glow');
  const w = COUNTER_WIDTH;
  const h = COUNTER_HEIGHT;

  return (
    <View style={[StyleSheet.absoluteFill, S.bubble]} pointerEvents="none">
      <Svg width={w} height={h}>
        <Defs>
          <RadialGradient id={rimId} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#000000" stopOpacity={0} />
            <Stop offset="0.36" stopColor="#000000" stopOpacity={0} />
            <Stop offset="0.6" stopColor="#000000" stopOpacity={0.35} />
            <Stop offset="0.82" stopColor="#000000" stopOpacity={0.8} />
            <Stop offset="1" stopColor="#000000" stopOpacity={0.98} />
          </RadialGradient>
          <RadialGradient id={glintId} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.3} />
            <Stop offset="0.6" stopColor="#FFFFFF" stopOpacity={0.08} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={glowId} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.06} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={-w * 0.12} y={-h * 0.06} width={w * 1.24} height={h * 1.12} fill={`url(#${rimId})`} />
        {/* The light above, caught on the bubble's upper shoulder. */}
        <Ellipse cx={w * 0.4} cy={h * 0.1} rx={w * 0.3} ry={h * 0.05} fill={`url(#${glintId})`} />
        <Ellipse cx={w * 0.5} cy={h * 0.9} rx={w * 0.26} ry={h * 0.04} fill={`url(#${glowId})`} />
      </Svg>
    </View>
  );
}

const S = StyleSheet.create({
  window: {
    width: COUNTER_WIDTH,
    height: COUNTER_HEIGHT,
    borderRadius: RADIUS,
    overflow: 'hidden',
    backgroundColor: counter.drum,
    borderWidth: 1,
    borderColor: surface.recessEdge,
  },
  strip: {
    ...StyleSheet.absoluteFill,
  },
  slot: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: (COUNTER_HEIGHT - PITCH) / 2 - 1,
    height: PITCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numeral: {
    fontFamily: 'InstrumentSans_700Bold',
    fontSize: NUMERAL_SIZE,
    lineHeight: PITCH,
    letterSpacing: -0.4,
    color: counter.numeral,
    textAlign: 'center',
    includeFontPadding: false,
    fontVariant: ['tabular-nums'],
  },
  dot: {
    width: 3.5,
    height: 3.5,
    borderRadius: 1.75,
    backgroundColor: 'rgba(255, 255, 255, 0.7)',
  },
  bubble: {
    borderRadius: RADIUS,
    boxShadow: shadow.recess,
  },
});
