import { Platform } from 'react-native';
import { Redirect, useRouter } from 'expo-router';

import { ShimmerButton } from '@/components/ui/shimmer-button';
import { SAMPLE_CELEBRATION_ID } from '@/features/celebrations/sample-event';
import { FilmControls } from '@/features/onboarding/camera-intro';
import { FilmScreen } from '@/features/onboarding/film-screen';

/**
 * The wrap-up a host sees when their event finishes, played for the sample
 * album: the roll runs out, the film develops, and the prints settle over the
 * event's title and stat strip. Then into the album itself, which for the
 * example has no summary modal of its own.
 *
 * Rendered by tools/camera-intro (`?film=wrap&app`). Times are seconds of film.
 */
const WRAP_FILM = require('../../assets/video/wrap-reveal.mp4');
const LOOP_START = 9.6;
const CONTROLS_AT = 8.95;

export default function SampleRevealScreen() {
  const router = useRouter();
  // The wrap-up film is an app moment; on the web the album opens directly.
  if (Platform.OS === 'web') return <Redirect href={`/celebration/${SAMPLE_CELEBRATION_ID}`} />;
  return (
    <FilmScreen source={WRAP_FILM} loopStart={LOOP_START} controlsAt={CONTROLS_AT}>
      <FilmControls>
        <ShimmerButton
          label="Open the album"
          onPress={() => router.replace(`/celebration/${SAMPLE_CELEBRATION_ID}`)}
        />
      </FilmControls>
    </FilmScreen>
  );
}
