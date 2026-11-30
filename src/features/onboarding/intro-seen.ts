import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Whether this device has watched the first-launch camera intro.
 *
 * Device-local, and deliberately not tied to the account: signing out, or in
 * as someone else, must not replay it at a device that has already watched
 * it. A new key rather than the poem's, so the intro plays once on devices
 * that only ever saw the poem.
 */
const SEEN_KEY = '__seen_camera_intro';

/**
 * REVIEW SWITCH: `true` plays the intro on every launch, signed in or not, so
 * it can be looked at more than once without clearing app storage or signing
 * out. MUST be `false` to ship. Only the read is bypassed; `markIntroSeen`
 * still writes the flag.
 */
export const REPLAY_INTRO_EVERY_LAUNCH = false;

export async function hasSeenIntro(): Promise<boolean> {
  if (REPLAY_INTRO_EVERY_LAUNCH) return false;
  try {
    return (await AsyncStorage.getItem(SEEN_KEY)) === '1';
  } catch {
    // Storage unavailable: show the intro. Once too many beats never.
    return false;
  }
}

export async function markIntroSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Non-fatal: worst case it plays once more.
  }
}
