import { useCallback } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { cameraHaptics } from './haptics';
import { shadow, surface } from './materials';

export const SPINNER_WIDTH = 60;
export const SPINNER_HEIGHT = 140;

const INSET = 5;
const WHEEL_HEIGHT = SPINNER_HEIGHT - INSET * 2;
const WHEEL_RADIUS = WHEEL_HEIGHT / 2;
const RIBS = 44;
const RIB_STEP = (2 * Math.PI) / RIBS;
/** The wheel turns three ribs for every frame the film counter advances. */
const TURN_PER_FRAME = RIB_STEP * 3;
const RIB_THICKNESS = 6;
const RIB_INDICES = Array.from({ length: RIBS }, (_, i) => i);

export interface FilmSpinnerProps {
  /**
   * The film counter's position. The wheel is geared to it, so it turns as
   * the counter spins up on opening and as each frame advances.
   */
  linkedTo?: SharedValue<number>;
  /**
   * Called once per detent as someone turns the wheel by hand: +1 one way,
   * -1 the other. The wheel has no job in the camera yet, so nothing is
   * assigned here by default; it turns, clicks and settles on its own.
   */
  onDetent?: (direction: 1 | -1) => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * The film-advance wheel: a ribbed cylinder seen side-on through a narrow
 * opening in the body. Drag it and it turns with the finger, carries on a
 * little after release, and seats itself in the nearest detent with a tick.
 */
export function FilmSpinner({ linkedTo, onDetent, style }: FilmSpinnerProps) {
  const turned = useSharedValue(0);
  const dragStart = useSharedValue(0);
  const fallback = useSharedValue(0);
  const film = linkedTo ?? fallback;

  const detent = useCallback(
    (direction: 1 | -1) => {
      cameraHaptics.tick();
      onDetent?.(direction);
    },
    [onDetent],
  );

  useAnimatedReaction(
    () => Math.round(turned.get() / RIB_STEP),
    (current, previous) => {
      if (previous === null || current === previous) return;
      scheduleOnRN(detent, current > previous ? 1 : -1);
    },
    [detent],
  );

  const pan = Gesture.Pan()
    .activeOffsetY([-4, 4])
    .onBegin(() => {
      dragStart.set(turned.get());
    })
    .onUpdate((event) => {
      turned.set(dragStart.get() + event.translationY / WHEEL_RADIUS);
    })
    .onEnd((event) => {
      // A flick carries on a little, then settles into the nearest detent.
      const velocity = event.velocityY / WHEEL_RADIUS;
      const projected = turned.get() + velocity * 0.12;
      const resting = Math.round(projected / RIB_STEP) * RIB_STEP;
      turned.set(withSpring(resting, { velocity, damping: 20, stiffness: 180, mass: 0.8 }));
    });

  return (
    <GestureDetector gesture={pan}>
      <View
        style={[S.opening, style]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View style={S.wheel}>
          {RIB_INDICES.map((index) => (
            <Rib key={index} index={index} turned={turned} film={film} />
          ))}
          <LinearGradient
            colors={['rgba(0,0,0,0.92)', 'rgba(0,0,0,0)', 'rgba(255,255,255,0.03)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.92)']}
            locations={[0, 0.3, 0.45, 0.68, 1]}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
        </View>
      </View>
    </GestureDetector>
  );
}

function Rib({
  index,
  turned,
  film,
}: {
  index: number;
  turned: SharedValue<number>;
  film: SharedValue<number>;
}) {
  const ribStyle = useAnimatedStyle(() => {
    const total = index * RIB_STEP + turned.get() - film.get() * TURN_PER_FRAME;
    // Wrap to (-π, π]: 0 faces the viewer, ±π/2 is the wheel's top and bottom.
    let theta = total % (2 * Math.PI);
    if (theta > Math.PI) theta -= 2 * Math.PI;
    if (theta <= -Math.PI) theta += 2 * Math.PI;
    if (Math.abs(theta) >= Math.PI / 2) {
      return { opacity: 0, transform: [{ translateY: 0 }, { scaleY: 0.001 }] };
    }
    const facing = Math.cos(theta);
    return {
      opacity: 0.35 + 0.65 * facing,
      transform: [{ translateY: WHEEL_RADIUS * Math.sin(theta) }, { scaleY: facing }],
    };
  });

  return <Animated.View style={[S.rib, ribStyle]} />;
}

const S = StyleSheet.create({
  opening: {
    width: SPINNER_WIDTH,
    height: SPINNER_HEIGHT,
    padding: INSET,
    borderRadius: 16,
    backgroundColor: surface.recess,
    borderWidth: 1,
    borderColor: surface.recessEdge,
    boxShadow: shadow.recess,
  },
  wheel: {
    flex: 1,
    borderRadius: 11,
    overflow: 'hidden',
    backgroundColor: '#141416',
  },
  rib: {
    position: 'absolute',
    left: 3,
    right: 3,
    top: WHEEL_RADIUS - RIB_THICKNESS / 2,
    height: RIB_THICKNESS,
    borderRadius: RIB_THICKNESS / 2,
    backgroundColor: '#2E2E33',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.16)',
  },
});
