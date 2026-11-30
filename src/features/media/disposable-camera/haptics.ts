import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

/**
 * Haptics for the camera body, on the native app only.
 *
 * On the web, expo-haptics falls back to `navigator.vibrate` (a coarse 40–60ms
 * buzz per call on Android) or a hidden-switch trick on iOS Safari. The
 * counter's ratchet ticks would become a continuous buzz there, so the web
 * camera stays silent to the touch and relies on its motion instead.
 */
const enabled = Platform.OS !== 'web';

export const cameraHaptics = {
  /** A detent: a button travelling in, the counter passing a digit. */
  tick() {
    if (enabled) void Haptics.selectionAsync().catch(() => {});
  },
  /** The counter seating on its final number. */
  settle() {
    if (enabled) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  },
  /** The shutter tripping. */
  shutter() {
    if (enabled) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid).catch(() => {});
  },
};
