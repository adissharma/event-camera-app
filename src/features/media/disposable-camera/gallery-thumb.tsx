import { Image, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { cameraHaptics } from './haptics';
import { control, shadow } from './materials';
import { WELL_MARGIN, Well } from './raised';

export const GALLERY_THUMB_SIZE = 60;
export const GALLERY_THUMB_OUTER = GALLERY_THUMB_SIZE + WELL_MARGIN * 2;

/**
 * The way to the event's gallery: the latest shot as a round thumbnail,
 * seated in the body below the zoom wheel. Before there is one, a quiet
 * photos glyph stands in for it.
 */
export function GalleryThumb({ uri, onPress }: { uri: string | null; onPress: () => void }) {
  const pressed = useSharedValue(0);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 - pressed.get() * 0.05 }] }));

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => {
        pressed.set(withTiming(1, { duration: 60 }));
        cameraHaptics.tick();
      }}
      onPressOut={() => pressed.set(withSpring(0, { damping: 15, stiffness: 500, mass: 0.5 }))}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel="Open gallery"
    >
      <Well diameter={GALLERY_THUMB_OUTER}>
        <Animated.View style={[S.thumb, pressStyle]}>
          {uri ? (
            <Image source={{ uri }} style={S.image} resizeMode="cover" />
          ) : (
            <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
              <Rect x={6.5} y={3} width={14.5} height={14.5} rx={3} stroke={control.glyphMuted} strokeWidth={1.8} />
              <Rect x={3} y={6.5} width={14.5} height={14.5} rx={3} fill={control.face} stroke={control.glyph} strokeWidth={1.8} />
            </Svg>
          )}
          <View style={S.edge} pointerEvents="none" />
        </Animated.View>
      </Well>
    </Pressable>
  );
}

const S = StyleSheet.create({
  thumb: {
    marginTop: WELL_MARGIN,
    width: GALLERY_THUMB_SIZE,
    height: GALLERY_THUMB_SIZE,
    borderRadius: GALLERY_THUMB_SIZE / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: control.face,
  },
  image: {
    ...StyleSheet.absoluteFill,
    width: '100%',
    height: '100%',
  },
  edge: {
    ...StyleSheet.absoluteFill,
    borderRadius: GALLERY_THUMB_SIZE / 2,
    boxShadow: `${shadow.faceEdge}, inset 0 -2px 4px rgba(0, 0, 0, 0.35)`,
  },
});
