import { useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CloseIcon } from '@/components/ui/icons';
import { AppText } from '@/components/ui/text';
import { colours, easing, layout, radii, spacing } from '@/design';

const MAX_SCALE = 6;
const MIN_PINCH_SCALE = 0.8;
/** How far a double tap zooms in from the fitted plan. */
const DOUBLE_TAP_SCALE = 2.5;
/** How long the gesture hint stays if the guest never touches the plan. */
const HINT_MS = 4500;

type Size = { width: number; height: number };

function clamp(value: number, min: number, max: number) {
  'worklet';
  return Math.min(Math.max(value, min), max);
}

/**
 * The host's floor plan, fitted to the space it is given. Pinching is the only
 * thing that changes its size; dragging with one finger moves it around.
 *
 * Panning is bounded so the plan can never be dragged off screen, and a pinch
 * below its fitted size springs back rather than leaving a postage stamp. A
 * double tap zooms in on the spot tapped, and back out again.
 */
export function FloorplanViewer({
  uri,
  style,
  interactive = true,
  hint,
  children,
}: {
  uri: string | null;
  style?: StyleProp<ViewStyle>;
  /** False for a still preview inside a scrolling screen, where a drag must scroll. */
  interactive?: boolean;
  /** A short line over the plan that fades at the first touch, e.g. how to zoom. */
  hint?: string | null;
  /** Laid over the foot of the plan, e.g. the guest's own table. Never takes a touch. */
  children?: ReactNode;
}) {
  const [frame, setFrame] = useState<Size | null>(null);
  const [natural, setNatural] = useState<Size | null>(null);

  // Fitted ("contain") size of the plan inside the frame at scale 1.
  const fitted = frame && natural
    ? (() => {
      const ratio = Math.min(frame.width / natural.width, frame.height / natural.height);
      return { width: natural.width * ratio, height: natural.height * ratio };
    })()
    : null;
  const frameWidth = frame?.width ?? 0;
  const frameHeight = frame?.height ?? 0;
  const fittedWidth = fitted?.width ?? 0;
  const fittedHeight = fitted?.height ?? 0;

  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  // Each gesture keeps its own starting point, so neither can disturb the other.
  const pinchStart = useSharedValue({ scale: 1, x: 0, y: 0, focalX: 0, focalY: 0 });
  const panStart = useSharedValue({ x: 0, y: 0 });
  const hintOpacity = useSharedValue(0);
  const showHint = Boolean(hint) && interactive;

  // Shows once the plan has drawn, then leaves on its own if never touched.
  const planReady = Boolean(natural);
  useEffect(() => {
    if (!showHint || !planReady) return;
    hintOpacity.value = withSequence(
      withTiming(1, { duration: 260 }),
      withDelay(HINT_MS, withTiming(0, { duration: 400 })),
    );
  }, [showHint, planReady, hintOpacity]);

  const dismissHint = () => {
    'worklet';
    if (hintOpacity.value > 0) hintOpacity.value = withTiming(0, { duration: 200 });
  };

  const bounds = (atScale: number) => {
    'worklet';
    return {
      x: Math.max(0, (fittedWidth * atScale - frameWidth) / 2),
      y: Math.max(0, (fittedHeight * atScale - frameHeight) / 2),
    };
  };

  const pinch = Gesture.Pinch()
    .enabled(interactive)
    .onBegin(dismissHint)
    .onStart((event) => {
      pinchStart.value = {
        scale: scale.value,
        x: x.value,
        y: y.value,
        focalX: event.focalX - frameWidth / 2,
        focalY: event.focalY - frameHeight / 2,
      };
    })
    .onUpdate((event) => {
      // Once a finger lifts, the focal point jumps to the one left behind.
      if (event.numberOfPointers !== 2) return;
      const start = pinchStart.value;
      const next = clamp(start.scale * event.scale, MIN_PINCH_SCALE, MAX_SCALE);
      const ratio = next / start.scale;
      // The point first pinched stays under the fingers as they move and spread.
      scale.value = next;
      x.value = event.focalX - frameWidth / 2 - (start.focalX - start.x) * ratio;
      y.value = event.focalY - frameHeight / 2 - (start.focalY - start.y) * ratio;
    })
    .onEnd(() => {
      const nextScale = Math.max(scale.value, 1);
      const limit = bounds(nextScale);
      if (nextScale !== scale.value) scale.value = withTiming(nextScale);
      x.value = withTiming(clamp(x.value, -limit.x, limit.x));
      y.value = withTiming(clamp(y.value, -limit.y, limit.y));
    });

  // One finger only, and it only ever moves the plan: reaching an edge stops
  // the drag and leaves the zoom exactly as the guest set it.
  const pan = Gesture.Pan()
    .enabled(interactive)
    .maxPointers(1)
    .onBegin(dismissHint)
    .onStart(() => {
      panStart.value = { x: x.value, y: y.value };
    })
    .onUpdate((event) => {
      const limit = bounds(scale.value);
      x.value = clamp(panStart.value.x + event.translationX, -limit.x, limit.x);
      y.value = clamp(panStart.value.y + event.translationY, -limit.y, limit.y);
    });

  // Zooms in keeping the tapped point under the finger; from any zoom, back to fit.
  const doubleTap = Gesture.Tap()
    .enabled(interactive)
    .numberOfTaps(2)
    .maxDelay(260)
    .onEnd((event, success) => {
      if (!success) return;
      dismissHint();
      const timing = { duration: 320, easing: easing.standard };
      if (scale.value > 1.05) {
        scale.value = withTiming(1, timing);
        x.value = withTiming(0, timing);
        y.value = withTiming(0, timing);
        return;
      }
      const ratio = DOUBLE_TAP_SCALE / scale.value;
      const pointX = event.x - frameWidth / 2;
      const pointY = event.y - frameHeight / 2;
      const limit = bounds(DOUBLE_TAP_SCALE);
      scale.value = withTiming(DOUBLE_TAP_SCALE, timing);
      x.value = withTiming(clamp(pointX - (pointX - x.value) * ratio, -limit.x, limit.x), timing);
      y.value = withTiming(clamp(pointY - (pointY - y.value) * ratio, -limit.y, limit.y), timing);
    });

  const gesture = Gesture.Simultaneous(pinch, pan, doubleTap);

  const hintStyle = useAnimatedStyle(() => ({
    opacity: hintOpacity.value,
    transform: [{ translateY: (1 - hintOpacity.value) * -6 }],
  }));

  const planStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }));

  // Keeps the same object for the same size. On the web an image reloads when its
  // `onLoad` changes, so a new object each time would load it round and round.
  function rememberNaturalSize(width: number, height: number) {
    setNatural((current) =>
      current?.width === width && current?.height === height ? current : { width, height },
    );
  }

  function onLayout(event: LayoutChangeEvent) {
    const { width, height } = event.nativeEvent.layout;
    setFrame((current) => (current?.width === width && current?.height === height ? current : { width, height }));
  }

  return (
    <View
      style={[styles.frame, style]}
      onLayout={onLayout}
      accessible
      accessibilityRole="image"
      accessibilityLabel={interactive ? 'Seating floor plan. Pinch to zoom.' : 'Seating floor plan'}
    >
      <GestureDetector gesture={gesture}>
        <View style={styles.surface} collapsable={false}>
          {uri ? (
            <Animated.View
              style={[
                fitted ? [styles.paper, { width: fitted.width, height: fitted.height }] : StyleSheet.absoluteFill,
                planStyle,
              ]}
            >
              <Image
                // React Native's own Image rather than expo-image: the App Clip
                // leaves expo-image out, and guests reach this from the join screen.
                source={{ uri }}
                style={StyleSheet.absoluteFill}
                resizeMode="contain"
                onLoad={(event) => {
                  // Native reports the size here. The web's load event doesn't,
                  // and with no size to work from every drag was limited to nothing.
                  const size = event.nativeEvent.source;
                  if (size?.width && size?.height) {
                    rememberNaturalSize(size.width, size.height);
                  } else {
                    Image.getSize(uri, rememberNaturalSize);
                  }
                }}
              />
            </Animated.View>
          ) : null}
          {!natural ? <ActivityIndicator color={colours.textSecondary} style={styles.spinner} /> : null}
        </View>
      </GestureDetector>
      {showHint ? (
        <Animated.View style={[styles.hint, hintStyle]} pointerEvents="none">
          <AppText variant="caption" style={styles.hintText}>{hint}</AppText>
        </Animated.View>
      ) : null}
      {children ? (
        <View style={styles.overlay} pointerEvents="none">
          {children}
        </View>
      ) : null}
    </View>
  );
}

/**
 * The floor plan on its own, full screen. A modal is a separate native root,
 * so it carries its own gesture root for the viewer's pinch and pan.
 */
export function FloorplanModal({
  visible,
  uri,
  caption,
  onClose,
}: {
  visible: boolean;
  uri: string | null;
  /** A line under the plan, e.g. the guest's own table, so they know what to look for. */
  caption?: string | null;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="fade" presentationStyle="fullScreen" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.modalRoot}>
        <View style={[styles.modalHeader, { paddingTop: insets.top + spacing.sm }]}>
          <AppText variant="titleMedium">Floor plan</AppText>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={({ pressed }) => [styles.close, pressed && styles.pressed]}
          >
            <CloseIcon size={14} />
          </Pressable>
        </View>
        <FloorplanViewer uri={uri} style={styles.modalViewer} hint="Double-tap or pinch to zoom" />
        <View style={[styles.modalFooter, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
          <AppText variant="bodySmall" tone="secondary" align="center">
            {caption || 'Pinch or double-tap to zoom, and drag to look around.'}
          </AppText>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    backgroundColor: colours.background,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.gutter,
    paddingBottom: spacing.base,
  },
  modalViewer: {
    flex: 1,
    marginHorizontal: layout.gutter,
  },
  modalFooter: {
    paddingHorizontal: layout.gutter,
    paddingTop: spacing.base,
  },
  close: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colours.surface,
    borderWidth: layout.hairline,
    borderColor: colours.borderSubtle,
  },
  pressed: {
    opacity: 0.8,
  },
  frame: {
    overflow: 'hidden',
    borderRadius: radii.xl,
    backgroundColor: colours.surface,
  },
  surface: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spinner: {
    position: 'absolute',
  },
  hint: {
    position: 'absolute',
    top: spacing.md,
    alignSelf: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.pill,
    backgroundColor: colours.overlayDark,
  },
  hintText: {
    color: colours.textPrimary,
  },
  overlay: {
    position: 'absolute',
    left: spacing.base,
    right: spacing.base,
    bottom: spacing.base,
    alignItems: 'center',
  },
  // Plans are drawn for paper, and a PDF page often has no fill of its own:
  // without this its black lines would vanish into the dark frame.
  paper: {
    backgroundColor: '#FFFFFF',
  },
});
