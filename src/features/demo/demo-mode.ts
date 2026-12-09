/**
 * Demo mode: the app dressed for screen recordings and marketing shoots.
 *
 * Off in every build unless `EXPO_PUBLIC_DEMO_MODE=1` is set when the bundle
 * is made, which `npm run demo` does for the dev server. Store and TestFlight
 * builds never set it, so none of this reaches a real user.
 *
 * Everything a recording needs changing lives in `DEMO` below. To set up the
 * next round, edit the values here and run `npm run demo`; nothing else in
 * the app needs touching.
 */
export const DEMO_MODE = process.env.EXPO_PUBLIC_DEMO_MODE === '1';

export const DEMO = {
  sample: {
    /** The example album's name. */
    title: 'Sara and Peter’s Wedding Day',
    /** Guests shown as joined. */
    guestsJoined: 126,
    /**
     * Photos actually in the album, the lead photo included. Past the eleven
     * originals the album repeats them under other guests' names.
     */
    photoTotal: 124,
    /** The count on the stat strip, which may claim more than the album holds. */
    displayedPhotoCount: 867,
    /**
     * Hide every photo behind a reveal this many minutes away (rolling, so it
     * never arrives). `null` shows the photos as normal.
     */
    revealInMinutes: (4 * 60 + 17) as number | null,
    /**
     * Let the example's Guestbook be recorded into, as a guest would. The
     * message is kept on the device; the example has nowhere to upload it.
     */
    guestbookRecording: true,
  },
  /** Tapping the Stills logo on the dashboard replays the welcome film. */
  logoReplaysIntro: true,
} as const;

/** `DEMO`'s value when demo mode is on, otherwise `normal`. */
export function demo<T>(value: T, normal: T): T {
  return DEMO_MODE ? value : normal;
}
