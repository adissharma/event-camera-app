import { useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { cameraHaptics } from './haptics';
import { EXTRUSION, control, shadow } from './materials';

const PRESS_IN = { duration: 60 };
const PRESS_OUT = { damping: 15, stiffness: 520, mass: 0.55 };

/**
 * How far a control's face has travelled towards its base: 0 at rest, 1
 * bottomed out. A latched control rests partly down.
 */
export function usePressTravel(latched = false) {
  const rest = latched ? 0.55 : 0;
  const travel = useSharedValue(rest);

  useEffect(() => {
    travel.set(withSpring(rest, PRESS_OUT));
  }, [rest, travel]);

  return {
    travel,
    pressIn: () => travel.set(withTiming(1, PRESS_IN)),
    /** Holds the face down, for as long as something (a recording) lasts. */
    hold: () => travel.set(withTiming(1, PRESS_IN)),
    pressOut: () => travel.set(withSpring(rest, PRESS_OUT)),
  };
}

/**
 * A disc standing `depth` points proud of the body: its extrusion beneath, a
 * short shadow, and a face that slides down onto the extrusion as `travel`
 * goes from 0 to 1. Purely visual; the caller owns the touch.
 */
export function RaisedDisc({
  size,
  travel,
  depth = EXTRUSION,
  faceColour = control.face,
  faceLight = control.faceLight,
  extrusionColour = control.extrusion,
  solid = false,
  children,
  style,
}: {
  size: number;
  travel: SharedValue<number>;
  depth?: number;
  faceColour?: string;
  faceLight?: string;
  extrusionColour?: string;
  /** A single flat colour on the face, without the soft top-light gradient. */
  solid?: boolean;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const radius = size / 2;

  const faceStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: travel.get() * depth * 0.85 }],
  }));
  const castStyle = useAnimatedStyle(() => ({
    opacity: interpolate(travel.get(), [0, 1], [1, 0.35]),
  }));

  return (
    <View style={[{ width: size, height: size + depth }, style]} pointerEvents="none">
      <Animated.View
        style={[
          S.layer,
          { top: depth, width: size, height: size, borderRadius: radius, backgroundColor: extrusionColour },
          S.cast,
          castStyle,
        ]}
      />
      <Animated.View
        style={[
          S.layer,
          S.face,
          { width: size, height: size, borderRadius: radius, backgroundColor: faceColour },
          faceStyle,
        ]}
      >
        {solid ? null : (
          <LinearGradient
            colors={[faceLight, faceColour]}
            locations={[0, 0.7]}
            style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
          />
        )}
        <View style={[StyleSheet.absoluteFill, S.faceEdge, { borderRadius: radius }]} />
        <View style={S.content}>{children}</View>
      </Animated.View>
    </View>
  );
}

/** The ring of recess round a control seated in the body. */
export const WELL_MARGIN = 6;

/**
 * A round recess pressed into the body for a control to sit in: deeper in
 * shadow under its upper lip, as every recess on the camera is.
 */
export function Well({
  diameter,
  height,
  radius,
  children,
}: {
  diameter: number;
  /** For a recess taller than it is wide; square by default. */
  height?: number;
  /** Corner radius; round by default. */
  radius?: number;
  children: ReactNode;
}) {
  return (
    <View
      style={[S.well, { width: diameter, height: height ?? diameter, borderRadius: radius ?? diameter / 2 }]}
    >
      {children}
    </View>
  );
}

/** A round push-button: a raised disc with a glyph, pressing in on touch. */
export function RaisedButton({
  size = 44,
  depth = EXTRUSION,
  well = false,
  onPress,
  disabled = false,
  latched = false,
  accessibilityLabel,
  accessibilityState,
  children,
  style,
}: {
  size?: number;
  depth?: number;
  /** Seat the button in its own recess, as the camera's main controls are. */
  well?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  latched?: boolean;
  accessibilityLabel: string;
  accessibilityState?: { checked?: boolean | 'mixed'; disabled?: boolean };
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { travel, pressIn, pressOut } = usePressTravel(latched);

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => {
        pressIn();
        cameraHaptics.tick();
      }}
      onPressOut={pressOut}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, ...accessibilityState }}
      style={[{ opacity: disabled ? 0.4 : 1 }, style]}
    >
      {well ? (
        <Well diameter={size + WELL_MARGIN * 2}>
          <RaisedDisc size={size} depth={depth} travel={travel} style={S.seated}>
            {children}
          </RaisedDisc>
        </Well>
      ) : (
        <RaisedDisc size={size} depth={depth} travel={travel}>
          {children}
        </RaisedDisc>
      )}
    </Pressable>
  );
}

const S = StyleSheet.create({
  well: {
    alignItems: 'center',
    backgroundColor: control.well,
    boxShadow: shadow.recess,
  },
  seated: {
    // Raised controls sit a little high in their wells: the extrusion fills
    // the shadowed lower lip.
    marginTop: WELL_MARGIN - 3,
  },
  layer: {
    position: 'absolute',
    left: 0,
  },
  cast: {
    boxShadow: shadow.cast,
  },
  face: {
    top: 0,
    overflow: 'hidden',
  },
  faceEdge: {
    boxShadow: shadow.faceEdge,
  },
  content: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
});
