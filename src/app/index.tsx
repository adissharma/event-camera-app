import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';

import { useAuth } from '@/features/auth/context';
import { CameraIntro } from '@/features/onboarding/camera-intro';
import {
  REPLAY_INTRO_EVERY_LAUNCH,
  hasSeenIntro,
  markIntroSeen,
} from '@/features/onboarding/intro-seen';
import { resetToAuthenticatedRoot } from '@/lib/navigation/session-root';
import { fetchMyProfile, firstNameFrom, updateDisplayName } from '@/services/profile';

/** Pure black: the intro is a cinema screen, and the redirects pass over it. */
const BLACK = '#000000';

/**
 * Launch entry point.
 *
 * On a device's first launch, someone signed out sees the camera intro,
 * which ends on two ways in: create an event, or look round the sample
 * album (by way of the wrap-up a host sees when their own event finishes).
 *
 * Otherwise this screen only routes. No account is asked for at the door:
 * someone signed out goes straight to the dashboard and is asked to sign in
 * when publishing needs it. Someone signed in goes on to their dashboard, or
 * to the name step if their profile never finished onboarding.
 */
export default function WelcomeScreen() {
  const router = useRouter();
  const { isSignedIn, isRestoring } = useAuth();
  /** `null` until storage has answered; the screen stays black until then. */
  const [introSeen, setIntroSeen] = useState<boolean | null>(null);
  const routed = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void hasSeenIntro().then((seen) => {
      if (!cancelled) setIntroSeen(seen);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const routeSignedIn = useCallback(async () => {
    try {
      const profile = await fetchMyProfile();
      if (profile?.onboarding_completed_at) {
        resetToAuthenticatedRoot(router);
        return;
      }
      // Google and Apple accounts arrive with a name, so don't ask for it again.
      // It can still be changed from the profile.
      const providerName = firstNameFrom(profile);
      if (providerName) {
        await updateDisplayName(providerName);
        resetToAuthenticatedRoot(router);
        return;
      }
      router.replace('/your-name');
    } catch {
      // A profile read failure should never silently bypass onboarding.
      router.replace('/your-name');
    }
  }, [router]);

  // The intro is for someone arriving fresh. A signed-in host, restored on a
  // new install, has been here before and goes straight on.
  const showIntro =
    introSeen === false && !isRestoring && (!isSignedIn || REPLAY_INTRO_EVERY_LAUNCH);

  useEffect(() => {
    if (introSeen === null || isRestoring || showIntro || routed.current) return;
    routed.current = true;
    if (isSignedIn) void routeSignedIn();
    else router.replace('/home');
  }, [introSeen, isRestoring, isSignedIn, routeSignedIn, router, showIntro]);

  /** Leaves the intro for the dashboard, with the chosen screen on top of it. */
  const leaveIntro = useCallback(
    (destination: Href) => {
      if (routed.current) return;
      routed.current = true;
      void markIntroSeen();
      router.replace('/home');
      router.push(destination);
    },
    [router],
  );

  if (showIntro) {
    return (
      <CameraIntro
        onCreate={() => leaveIntro('/create')}
        onSample={() => leaveIntro('/sample-reveal')}
      />
    );
  }
  return <View style={{ flex: 1, backgroundColor: BLACK }} />;
}
