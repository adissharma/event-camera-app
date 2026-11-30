import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useEvent, useEventListener } from 'expo';
import { VideoView, useVideoPlayer, type VideoSource } from 'expo-video';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

/** Pure black: the films are rendered on it, so the edges never show a seam. */
const BLACK = '#000000';

interface FilmScreenProps {
  /** A film rendered by tools/camera-intro with `?app`: no buttons drawn in. */
  source: VideoSource;
  /**
   * Where the film's closing hover starts repeating. The film is rendered so
   * the frame at its end is the frame at this time, so seeking back here
   * when it ends loops the tail with no visible join.
   */
  loopStart: number;
  /** When the controls arrive, in seconds of film, where the rendered film leaves room for them. */
  controlsAt: number;
  /** The real buttons, laid over the end of the film. */
  children: ReactNode;
}

/**
 * A full-screen film that plays once, then keeps its last moments moving,
 * with the screen's real controls fading in over it at the cue.
 *
 * The controls always arrive: on time if the film plays, straight away on
 * black if it fails to load, and by a ceiling if a player stalls without
 * reporting either, so nobody is ever stranded on a film with nothing to tap.
 */
export function FilmScreen({ source, loopStart, controlsAt, children }: FilmScreenProps) {
  const [controlsShown, setControlsShown] = useState(false);
  const filmOpacity = useSharedValue(0);
  const controlsOpacity = useSharedValue(0);

  const player = useVideoPlayer(source, (instance) => {
    instance.muted = true;
    instance.loop = false;
    instance.timeUpdateEventInterval = 0.1;
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });

  const showControls = useCallback(() => setControlsShown(true), []);

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (currentTime >= controlsAt) showControls();
  });

  useEventListener(player, 'playToEnd', () => {
    player.currentTime = loopStart;
    player.play();
    showControls();
  });

  useEffect(() => {
    if (status === 'readyToPlay') {
      player.play();
      filmOpacity.value = withTiming(1, { duration: 240, easing: Easing.out(Easing.quad) });
    } else if (status === 'error') {
      showControls();
    }
  }, [filmOpacity, player, showControls, status]);

  // A film that never loads, or loads and stalls, still hands over the controls.
  useEffect(() => {
    const unready = setTimeout(() => {
      if (player.status !== 'readyToPlay') showControls();
    }, 3500);
    const ceiling = setTimeout(showControls, (controlsAt + 4) * 1000);
    return () => {
      clearTimeout(unready);
      clearTimeout(ceiling);
    };
  }, [controlsAt, player, showControls]);

  useEffect(() => {
    if (controlsShown) {
      controlsOpacity.value = withTiming(1, { duration: 600, easing: Easing.out(Easing.cubic) });
    }
  }, [controlsOpacity, controlsShown]);

  const filmStyle = useAnimatedStyle(() => ({ opacity: filmOpacity.value }));
  const controlsStyle = useAnimatedStyle(() => ({
    opacity: controlsOpacity.value,
    transform: [{ translateY: (1 - controlsOpacity.value) * 24 }],
  }));

  return (
    <View style={S.root}>
      <Animated.View
        style={[StyleSheet.absoluteFill, filmStyle]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <VideoView
          player={player}
          // Explicit size as well as the insets: on web a <video> does not
          // stretch between insets, and would draw at its own 1080×2338.
          style={S.video}
          contentFit="cover"
          nativeControls={false}
          allowsPictureInPicture={false}
          playsInline
        />
      </Animated.View>
      <Animated.View
        style={[StyleSheet.absoluteFill, controlsStyle]}
        pointerEvents={controlsShown ? 'box-none' : 'none'}
      >
        {controlsShown ? children : null}
      </Animated.View>
    </View>
  );
}

const S = StyleSheet.create({
  root: { flex: 1, backgroundColor: BLACK },
  video: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
});
