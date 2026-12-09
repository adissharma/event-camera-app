import { useRouter } from 'expo-router';

import { CameraIntro } from '@/features/onboarding/camera-intro';

/**
 * The camera intro, replayed from the dashboard by tapping the Stills logo.
 *
 * Same film and the same two ways out as on first launch; each replaces this
 * screen, so going back from either lands on the dashboard again.
 */
export default function IntroReplayScreen() {
  const router = useRouter();
  return (
    <CameraIntro
      onCreate={() => router.replace('/create')}
      onSample={() => router.replace('/sample-reveal')}
    />
  );
}
