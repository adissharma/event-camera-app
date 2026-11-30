import { useCallback, useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { AppText } from '@/components/ui/text';
import { useMotion } from '@/design';

import { cameraHaptics } from './haptics';
import { control, shadow, surface } from './materials';
import { WELL_MARGIN, Well } from './raised';

/** The wheel's window, and the well it is set into. */
export const ZOOM_WHEEL_SIZE = 60;
export const ZOOM_WHEEL_OUTER = ZOOM_WHEEL_SIZE + WELL_MARGIN * 2;

/** Degrees of drum between neighbouring zoom levels. */
const STEP_RADIANS = (46 * Math.PI) / 180;
const FACE_PITCH = 40;
/** The drum's radius follows from the face height and the angle between faces. */
const DRUM_RADIUS = FACE_PITCH / (2 * Math.sin(STEP_RADIANS / 2));
/** Points of finger travel per level. */
const DRAG_PER_LEVEL = 34;
const SNAP = { damping: 18, stiffness: 380, mass: 0.6 };

export interface ZoomLevel {
  label: string;
}

/** "1x" → "1", "0.5" stays: the number, printed with a smaller × after it. */
function wheelLabel(label: string) {
  return label.replace(/x$/i, '');
}

/**
 * Zoom as a number wheel: the camera's zoom levels printed round a small
 * drum, higher levels above, turning in a square window. Roll it with a
 * finger and it clicks into the nearest level; tap it to step to the next.
 */
export function ZoomWheel({
  levels,
  activeIndex,
  onSelect,
  style,
}: {
  levels: readonly ZoomLevel[];
  activeIndex: number;
  onSelect: (index: number) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const motion = useMotion();
  const count = levels.length;
  const position = useSharedValue(activeIndex);
  const dragStart = useSharedValue(0);

  useEffect(() => {
    position.set(
      motion.reduceMotion ? withTiming(activeIndex, { duration: 120 }) : withSpring(activeIndex, SNAP),
    );
  }, [activeIndex, motion.reduceMotion, position]);

  const choose = useCallback(
    (index: number) => {
      if (index !== activeIndex) onSelect(index);
    },
    [activeIndex, onSelect],
  );

  // One tick per level the drum passes, whether by finger or by spring.
  useAnimatedReaction(
    () => Math.round(position.get()),
    (current, previous) => {
      if (previous !== null && current !== previous) scheduleOnRN(cameraHaptics.tick);
    },
  );

  const pan = Gesture.Pan()
    .activeOffsetY([-4, 4])
    .onBegin(() => {
      dragStart.set(position.get());
    })
    .onUpdate((event) => {
      // Dragging down brings the level above into the window.
      const raw = dragStart.get() + event.translationY / DRAG_PER_LEVEL;
      // A little resistance past either end, rather than a hard stop.
      const max = count - 1;
      position.set(raw < 0 ? raw * 0.3 : raw > max ? max + (raw - max) * 0.3 : raw);
    })
    .onEnd((event) => {
      const projected = position.get() + (event.velocityY / DRAG_PER_LEVEL) * 0.08;
      const index = Math.max(0, Math.min(count - 1, Math.round(projected)));
      position.set(withSpring(index, SNAP));
      scheduleOnRN(choose, index);
    });

  const tap = Gesture.Tap().onEnd(() => {
    scheduleOnRN(choose, (activeIndex + 1) % count);
  });

  const active = levels[activeIndex];

  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
      <View
        style={style}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Zoom"
        accessibilityValue={{ text: active ? `${wheelLabel(active.label)}×` : '' }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'increment') choose(Math.min(count - 1, activeIndex + 1));
          if (event.nativeEvent.actionName === 'decrement') choose(Math.max(0, activeIndex - 1));
        }}
      >
        <Well diameter={ZOOM_WHEEL_OUTER} radius={14 + WELL_MARGIN}>
          <View style={S.window}>
            {levels.map((level, index) => (
              <WheelFace key={level.label} index={index} label={wheelLabel(level.label)} position={position} />
            ))}
            <LinearGradient
              colors={['rgba(0,0,0,0.9)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.9)']}
              locations={[0, 0.32, 0.68, 1]}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
            <View style={S.rim} pointerEvents="none" />
          </View>
        </Well>
      </View>
    </GestureDetector>
  );
}

function WheelFace({
  index,
  label,
  position,
}: {
  index: number;
  label: string;
  position: SharedValue<number>;
}) {
  const faceStyle = useAnimatedStyle(() => {
    // Higher levels sit above.
    const theta = (index - position.get()) * STEP_RADIANS;
    if (Math.abs(theta) >= Math.PI / 2) {
      return { opacity: 0, transform: [{ translateY: 0 }, { scaleY: 0.001 }] };
    }
    const facing = Math.cos(theta);
    return {
      opacity: 0.25 + 0.75 * Math.pow(facing, 2),
      transform: [{ translateY: -DRUM_RADIUS * Math.sin(theta) }, { scaleY: facing }],
    };
  });

  return (
    <Animated.View style={[S.face, faceStyle]}>
      <AppText style={[S.label, label.length > 1 && S.labelLong]} maxFontSizeMultiplier={1}>
        {label}
        <AppText style={[S.times, label.length > 1 && S.timesLong]} maxFontSizeMultiplier={1}>
          ×
        </AppText>
      </AppText>
    </Animated.View>
  );
}

const S = StyleSheet.create({
  window: {
    marginTop: WELL_MARGIN,
    width: ZOOM_WHEEL_SIZE,
    height: ZOOM_WHEEL_SIZE,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: control.drum,
  },
  face: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: (ZOOM_WHEEL_SIZE - FACE_PITCH) / 2,
    height: FACE_PITCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: 'InstrumentSans_700Bold',
    fontSize: 32,
    lineHeight: FACE_PITCH,
    letterSpacing: -1,
    color: control.glyph,
    includeFontPadding: false,
    fontVariant: ['tabular-nums'],
  },
  labelLong: {
    fontSize: 23,
    letterSpacing: -0.8,
  },
  times: {
    fontFamily: 'InstrumentSans_600SemiBold',
    fontSize: 20,
    letterSpacing: 0,
    color: control.glyph,
  },
  timesLong: {
    fontSize: 15,
  },
  rim: {
    ...StyleSheet.absoluteFill,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: surface.recessEdge,
    boxShadow: `${shadow.faceEdge}, inset 0 -3px 4px rgba(0, 0, 0, 0.4)`,
  },
});
