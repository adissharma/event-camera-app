import { useCallback } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { colours, easing, useMotion } from '@/design';
import { FALLBACK_COVER } from '@/features/celebrations/cover-source';
import {
  CameraBottomPlate,
  VIEWFINDER_MARGIN,
  VIEWFINDER_RADIUS,
  filmCounterCentre,
} from '@/features/media/disposable-camera/camera-body';
import { surface } from '@/features/media/disposable-camera/materials';

export interface CaptureLimitPreviewProps {
  limit: number | null | undefined;
}

/**
 * The same default cover the rest of the product falls back to.
 *
 * This preview stands in for a guest's camera, and the host has not taken a
 * photograph yet — so the frame should show the image the app already uses
 * when there is nothing of the host's own, not a stock frame from the sample
 * event that appears nowhere else in their flow.
 */
const STATIC_PREVIEW_SOURCE = FALLBACK_COVER;

const ZOOM_LEVELS = [{ label: '0.5' }, { label: '1x' }, { label: '2' }] as const;

/**
 * The camera is drawn at a phone's width, as guests see it, then scaled into
 * the preview's frame: the foot of the viewfinder, and under it the bottom
 * plate with its zoom wheel, gallery, shutter and the film counter.
 *
 * A large phone's width, so the camera starts well under its own size and the
 * push in to the counter can end at exactly its own size (see
 * `COUNTER_FOCUS_SCALE`).
 */
const CAMERA_WIDTH = 440;
const FRAME_WIDTH = 340;
const FRAME_HEIGHT = 231;
const FIT = FRAME_WIDTH / CAMERA_WIDTH;
/** Where the camera is shrunk to fit the frame from: its top centre. */
const FIT_ORIGIN = { x: CAMERA_WIDTH / 2, y: 0 };
/** How much of the viewfinder shows above the plate. */
const VIEWFINDER_SLICE = 92;

/** The counter, in the camera's own (unscaled) coordinates. */
const COUNTER = (() => {
  const centre = filmCounterCentre(CAMERA_WIDTH);
  return { x: centre.x, y: VIEWFINDER_SLICE + centre.y };
})();

/**
 * The push in to the counter ends with the camera at exactly its own size,
 * never past it. iOS does not redraw a view while a transform animates it:
 * it stretches what was last drawn, so any frame of the push larger than the
 * camera's own size shows pixels until the motion stops. Shrunk, it stays
 * sharp all the way. The counter is drawn toward the middle of the frame as
 * it grows, the translation's share of the way given here, in the camera's
 * own pixels.
 */
const COUNTER_FOCUS_SCALE = 1 / FIT;
const COUNTER_FOCUS_TRANSLATE_X = (CAMERA_WIDTH / 2 - COUNTER.x) * 0.35;
const COUNTER_FOCUS_TRANSLATE_Y = (FRAME_HEIGHT / FIT / 2 - COUNTER.y) * 0.6;

/**
 * Three seconds, well past any motion token.
 *
 * The move is meant to be noticed rather than watched — slow enough that it
 * reads as the frame settling while the host reads the question, not as an
 * animation demanding attention. Reduce-motion still collapses it.
 */
const COUNTER_FOCUS_DURATION_MS = 3000;

/**
 * An inert slice of the guest camera: the bottom plate under the foot of the
 * viewfinder, pushing in slowly to the film counter, which winds to the
 * number of shots each guest will have as the host chooses it.
 */
export function CaptureLimitPreview({ limit }: CaptureLimitPreviewProps) {
  const motion = useMotion();
  const filmPosition = useSharedValue(0);
  const focusProgress = useSharedValue(0);
  const delayMs = motion.reduceMotion ? 0 : 360;
  const focusDuration = motion.reduceMotion
    ? motion.duration('emotionalSlow')
    : COUNTER_FOCUS_DURATION_MS;
  const focusScale = motion.reduceMotion ? 1 : COUNTER_FOCUS_SCALE;
  const focusTranslateX = motion.translate(COUNTER_FOCUS_TRANSLATE_X);
  const focusTranslateY = motion.translate(COUNTER_FOCUS_TRANSLATE_Y);

  useFocusEffect(
    useCallback(() => {
      focusProgress.set(0);
      focusProgress.set(withDelay(
        delayMs,
        withTiming(1, { duration: focusDuration, easing: easing.inOut }),
      ));

      return () => {
        cancelAnimation(focusProgress);
        focusProgress.set(0);
      };
    }, [delayMs, focusDuration, focusProgress]),
  );

  // One transform does both jobs: fitting the phone-width camera into the
  // frame (a shrink about its top centre) and the push in to the counter
  // (about the counter). Nesting them as two scaled views made iOS draw the
  // whole camera at low resolution, which the push then blew up into pixels.
  const focusStyle = useAnimatedStyle(() => {
    const p = focusProgress.get();
    const push = 1 + (focusScale - 1) * p;
    // fit(push(x)) about the counter: fit about the top centre, applied after
    // the push and its translation, folded into a single scale and shift.
    const shiftX = FIT_ORIGIN.x + FIT * (COUNTER.x + focusTranslateX * p - FIT_ORIGIN.x) - COUNTER.x;
    const shiftY = FIT_ORIGIN.y + FIT * (COUNTER.y + focusTranslateY * p - FIT_ORIGIN.y) - COUNTER.y;
    return {
      transform: [{ translateX: shiftX }, { translateY: shiftY }, { scale: FIT * push }],
    };
  });

  return (
    <Animated.View
      // Named so the web page can fade the edges with a mask over its own sky.
      nativeID="capture-preview"
      style={S.frame}
      accessibilityLabel="Guest camera capture-limit preview"
    >
      {/* A picture of the camera: nothing in it takes a touch. */}
      <View style={S.fit} pointerEvents="none">
        <Animated.View style={[S.camera, focusStyle]}>
          <LinearGradient
            colors={[surface.body, surface.body, '#170a1b']}
            locations={[0, 0.55, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />

          <View style={S.viewfinder}>
            <Image source={STATIC_PREVIEW_SOURCE} style={S.viewfinderImage} resizeMode="cover" />
            <LinearGradient
              colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.35)']}
              style={StyleSheet.absoluteFill}
            />
          </View>

          <CameraBottomPlate
            bottomInset={0}
            scale={1}
            zoom={{ levels: ZOOM_LEVELS, activeIndex: 1, onSelect: () => {} }}
            gallery={{ uri: null, onPress: () => {} }}
            shutter={{
              onTap: () => {},
              glyph: 'camera',
              recording: false,
              disabled: false,
              accessibilityLabel: 'Shutter',
            }}
            counter={limit === undefined ? null : limit === null ? '∞' : limit}
            holdCounter={false}
            filmPosition={filmPosition}
            quiet
          />
        </Animated.View>
      </View>

      <LinearGradient
        colors={[colours.background, 'rgba(11,11,12,0.72)', 'rgba(11,11,12,0)']}
        locations={[0, 0.36, 1]}
        nativeID="capture-preview-fade-top"
        style={S.topFade}
        pointerEvents="none"
      />
      <LinearGradient
        colors={['rgba(11,11,12,0)', 'rgba(11,11,12,0.72)', colours.background]}
        locations={[0, 0.64, 1]}
        nativeID="capture-preview-fade-bottom"
        style={S.bottomFade}
        pointerEvents="none"
      />
    </Animated.View>
  );
}

const S = StyleSheet.create({
  frame: {
    width: '100%',
    maxWidth: FRAME_WIDTH,
    height: FRAME_HEIGHT,
    borderBottomLeftRadius: 48,
    borderBottomRightRadius: 48,
    overflow: 'hidden',
    backgroundColor: surface.body,
    alignItems: 'center',
  },
  // The phone-width camera's box, centred on the frame. Its shrink to fit
  // lives in the camera's own animated transform (see `focusStyle`).
  fit: {
    width: CAMERA_WIDTH,
    height: FRAME_HEIGHT / FIT,
  },
  camera: {
    width: CAMERA_WIDTH,
    height: FRAME_HEIGHT / FIT,
    overflow: 'hidden',
    transformOrigin: `${COUNTER.x}px ${COUNTER.y}px`,
  },
  viewfinder: {
    height: VIEWFINDER_SLICE,
    marginHorizontal: VIEWFINDER_MARGIN,
    borderBottomLeftRadius: VIEWFINDER_RADIUS,
    borderBottomRightRadius: VIEWFINDER_RADIUS,
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 0,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  viewfinderImage: {
    width: '100%',
    height: VIEWFINDER_SLICE * 3,
    position: 'absolute',
    bottom: 0,
  },
  topFade: {
    position: 'absolute',
    top: 0,
    right: 0,
    left: 0,
    height: 54,
    zIndex: 50,
  },
  bottomFade: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    left: 0,
    height: 54,
    zIndex: 50,
  },
});
