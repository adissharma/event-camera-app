import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { ShimmerButton } from '@/components/ui/shimmer-button';
import { AppText } from '@/components/ui/text';
import { spacing } from '@/design';

import { FilmScreen } from './film-screen';

/**
 * The first-launch intro: a disposable camera put together piece by piece,
 * loaded with film and shot, ending on the logo while the camera hovers.
 *
 * Rendered by tools/camera-intro (`?app`), which leaves the bottom of the
 * last scene empty for the real buttons below. Times are seconds of film.
 */
const INTRO_FILM = require('../../../assets/video/camera-intro.mp4');
/** Where the closing hover starts repeating. */
const LOOP_START = 15.15;
/** When the film's button would have arrived. */
const CONTROLS_AT = 13.75;
/** Where the film leaves room for the buttons, as a share of its height. */
const CONTROLS_CENTRE = 0.835;

export function CameraIntro({
  onCreate,
  onSample,
}: {
  onCreate: () => void;
  onSample: () => void;
}) {
  return (
    <FilmScreen source={INTRO_FILM} loopStart={LOOP_START} controlsAt={CONTROLS_AT}>
      <FilmControls>
        <ShimmerButton label="Create your event" onPress={onCreate} />
        <FilmLink label="Sample Album" hint="Opens an example album" onPress={onSample} />
      </FilmControls>
    </FilmScreen>
  );
}

/**
 * The controls' place over a film: centred where the film left them room.
 * The films are rendered at the shape of a modern phone, so on one the room
 * lands where it was drawn; on a squarer screen `cover` crops the sides.
 */
export function FilmControls({ children }: { children: ReactNode }) {
  const { height } = useWindowDimensions();
  return (
    <View style={[S.controls, { top: height * CONTROLS_CENTRE - 40 }]} pointerEvents="box-none">
      {children}
    </View>
  );
}

/** A quiet, underlined way out under the main button. */
export function FilmLink({ label, hint, onPress }: { label: string; hint?: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={12}
      accessibilityRole="link"
      accessibilityLabel={label}
      accessibilityHint={hint}
      style={({ pressed }) => [S.link, pressed && S.linkPressed]}
    >
      <AppText variant="body" style={S.linkText}>
        {label}
      </AppText>
    </Pressable>
  );
}

const S = StyleSheet.create({
  controls: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    gap: spacing.xl,
  },
  link: { paddingVertical: spacing.xs },
  linkPressed: { opacity: 0.6 },
  linkText: {
    color: 'rgba(255, 255, 255, 0.75)',
    textDecorationLine: 'underline',
  },
});
