import { Image } from 'react-native';
import { DEMO, demo } from '@/features/demo/demo-mode';

/**
 * The example album.
 *
 * A finished wedding a new host can open before they have made anything of
 * their own — the fastest way to answer "what does this actually give me?"
 * without a tour, a video or a tutorial screen.
 *
 * ── Why this is a constant and not seeded rows ──
 *
 * Everything the product promises about it — always present, identical for
 * everyone, impossible to delete, free of storage and guest limits, unchanged
 * across sign-out — is true by construction here and would have to be
 * separately enforced if it lived in `celebrations`. Seeded rows would also
 * need creating for every new account, would count against quotas, and would
 * be one `delete` away from a host losing the only example they had.
 *
 * The cost is that its media are bundled assets rather than storage paths, so
 * anything resolving a signed URL has to tolerate a local `require()`. That is
 * `resolveSampleMedia`'s job, and it is the only seam this feature adds.
 *
 * ── Removing it ──
 *
 * Delete this module and the four `isSampleCelebrationId` call sites it
 * exports for. Nothing else knows the example exists.
 */

/**
 * The id every surface recognises.
 *
 * Deliberately not a UUID: a real celebration id can never collide with it,
 * and it is obvious in a log or a route that this is the example.
 */
export const SAMPLE_CELEBRATION_ID = 'sample-amelia-and-james';

export function isSampleCelebrationId(id: string | null | undefined): boolean {
  return id === SAMPLE_CELEBRATION_ID;
}

/** Shown in the album card's top corner. */
export const SAMPLE_EVENT_LABEL = 'Sample album';

/**
 * When the sample reception happened.
 *
 * Always last night, rather than a fixed date: the album is shown as an event
 * that has just finished and is waiting on its reveal (see `sampleRevealAt`),
 * so a host sees the summary and the countdown a real guest would see the
 * morning after.
 *
 * 23:59 on the previous day, so it is always over and every photo
 * (15:00 + `minutesIntoDay`) lands before it.
 *
 * Computed per call rather than at module load so a long-running app does not
 * hold on to the date it started with.
 */
export function sampleEventEndsAt(now: Date = new Date()): string {
  const ended = new Date(now);
  ended.setDate(ended.getDate() - 1);
  ended.setHours(23, 59, 0, 0);
  return ended.toISOString();
}

/**
 * When the sample photos reveal: always two and a half days away.
 *
 * Rolling, so the example never reaches its reveal — it exists to show the
 * "Reveals in 2 days" state, not to count down to it. The extra half day keeps
 * the single-unit copy on the grid at "2 days" for the whole time the album is
 * likely to be open.
 */
export function sampleRevealAt(now: Date = new Date()): string {
  const minutes = demo(DEMO.sample.revealInMinutes, null) ?? 2.5 * 24 * 60;
  return new Date(now.getTime() + minutes * 60 * 1000).toISOString();
}

/**
 * Guests joined.
 *
 * Fixed sample metadata — a small reception's worth. The photo count is NOT
 * fixed: it is derived from `SAMPLE_PHOTOS` below, so the gallery can never
 * claim more moments than it can show.
 */
export const SAMPLE_GUESTS_JOINED = demo(DEMO.sample.guestsJoined, 56);


/**
 * The package the example is shown on.
 *
 * The top tier, deliberately: the example exists to show what a finished
 * event looks like, and one with the Guestbook and Challenges locked would be
 * showing the paywall instead. It buys nothing and counts toward nothing —
 * `fetchEventPlanKey` simply answers this for the sample id.
 */
export const SAMPLE_PLAN_KEY = 'guests_unlimited';

export interface SampleMedia {
  id: string;
  /** A bundled asset, resolved by `require`. Never a storage path. */
  source: number;
  /** Who the gallery credits. Guest names, because guests took these. */
  displayName: string;
  /**
   * Minutes past 15:00 on the day of the reception.
   *
   * Stored as an offset rather than a timestamp because the event date rolls
   * — see `sampleEventEndsAt`. A fixed `capturedAt` would have the gallery
   * claiming photos were taken months before the album says the wedding was.
   */
  minutesIntoDay: number;
  /** Set where a photo genuinely answers a challenge. */
  challengeId?: string;
}

export const SAMPLE_CHALLENGE_IDS = {
  danceFloor: 'sample-challenge-dance-floor',
  happyTears: 'sample-challenge-happy-tears',
  tinyGuest: 'sample-challenge-tiny-guest',
  bestDressed: 'sample-challenge-best-dressed',
  unexpectedStar: 'sample-challenge-unexpected-star',
} as const;

const ASSETS = {
  p01: require('../../../assets/sample-event/01.jpg'),
  p02: require('../../../assets/sample-event/02.jpg'),
  p03: require('../../../assets/sample-event/03.jpg'),
  p04: require('../../../assets/sample-event/04.jpg'),
  p05: require('../../../assets/sample-event/05.jpg'),
  p06: require('../../../assets/sample-event/06.jpg'),
  p07: require('../../../assets/sample-event/07.jpg'),
  p09: require('../../../assets/sample-event/09.jpg'),
  p10: require('../../../assets/sample-event/10.jpg'),
  p11: require('../../../assets/sample-event/11.jpg'),
  p12: require('../../../assets/sample-event/12.jpg'),
} as const;

type SampleRow = [id: string, source: number, displayName: string, challengeId?: string];

/** The reception's distinct pictures, before any repeats. */
const ORIGINALS: readonly SampleRow[] = [
  ['sample-photo-7', ASSETS.p07, 'Ellie', SAMPLE_CHALLENGE_IDS.bestDressed],
  ['sample-photo-5', ASSETS.p05, 'Priya', SAMPLE_CHALLENGE_IDS.happyTears],
  ['sample-photo-1', ASSETS.p01, 'Rosie', SAMPLE_CHALLENGE_IDS.unexpectedStar],
  ['sample-photo-2', ASSETS.p02, 'Tom', SAMPLE_CHALLENGE_IDS.tinyGuest],
  ['sample-photo-3', ASSETS.p03, 'Priya', SAMPLE_CHALLENGE_IDS.happyTears],
  ['sample-photo-6', ASSETS.p06, 'Marcus', SAMPLE_CHALLENGE_IDS.danceFloor],
  ['sample-photo-10', ASSETS.p10, 'Sophie'],
  ['sample-photo-11', ASSETS.p11, 'Oliver'],
  ['sample-photo-9', ASSETS.p09, 'Grace'],
  ['sample-photo-12', ASSETS.p12, 'Hannah'],
];

/**
 * Two orderings of all eleven pictures, alternated for the repeats so the
 * grid never settles into an obvious pattern and a picture never lands near
 * its last appearance.
 */
const REPEAT_ORDERS: readonly (readonly number[])[] = [
  [ASSETS.p01, ASSETS.p04, ASSETS.p10, ASSETS.p06, ASSETS.p02, ASSETS.p11, ASSETS.p07, ASSETS.p12, ASSETS.p05, ASSETS.p03, ASSETS.p09],
  [ASSETS.p06, ASSETS.p12, ASSETS.p01, ASSETS.p11, ASSETS.p04, ASSETS.p09, ASSETS.p02, ASSETS.p10, ASSETS.p07, ASSETS.p03, ASSETS.p05],
];

/** Who took the repeats. Fewer names than guests joined — not everyone shoots. */
const GUEST_NAMES = [
  'Leo', 'Nina', 'Jack', 'Chloe', 'Sam', 'Ellie', 'Ben', 'Dan', 'Rosie', 'Grace',
  'Marcus', 'Sophie', 'Tom', 'Hannah', 'Oliver', 'Priya', 'Isla', 'Noah', 'Freya', 'Harry',
  'Maya', 'Alfie', 'Zara', 'Ollie', 'Lucy', 'Theo', 'Amara', 'George', 'Evie', 'Arjun',
  'Poppy', 'Finn', 'Mia', 'Jacob', 'Lily', 'Ravi', 'Ava', 'Charlie', 'Ruby', 'Max',
] as const;

/**
 * Total photos in the album, Dan's lead photo included: the originals alone.
 * Raising it fills the album out with repeats of them under other guests'
 * names (124 was used for the marketing video); the app ships without.
 */
const SAMPLE_PHOTO_TOTAL = demo(DEMO.sample.photoTotal, 1 + ORIGINALS.length);

/**
 * The reception after Dan's lead photo, in the order it happened.
 *
 * There are only eleven distinct pictures, so after the originals the rows
 * repeat them under other guests' names to give the album the density of a
 * real reception. Only the originals answer challenges — a challenge story
 * showing the same photo twice would give the trick away.
 */
const RECEPTION: readonly SampleRow[] = [
  ...ORIGINALS,
  ...Array.from({ length: SAMPLE_PHOTO_TOTAL - 1 - ORIGINALS.length }, (_, index): SampleRow => {
    const order = REPEAT_ORDERS[Math.floor(index / 11) % REPEAT_ORDERS.length];
    return [`sample-photo-r${index + 1}`, order[index % 11], GUEST_NAMES[(index * 7) % GUEST_NAMES.length]];
  }),
];

/**
 * Dan's photo leads the gallery, followed by the rest of the reception in
 * the order it happened.
 *
 * The count here IS the count shown in the UI. Change `SAMPLE_PHOTO_TOTAL`
 * and nowhere else needs telling.
 */
export const SAMPLE_PHOTOS: readonly SampleMedia[] = [
  {
    id: 'sample-photo-4',
    source: ASSETS.p04,
    displayName: 'Dan',
    minutesIntoDay: 485,
    challengeId: SAMPLE_CHALLENGE_IDS.happyTears,
  },
  // Spread evenly from 15:20 to about 23:30.
  ...RECEPTION.map(([id, source, displayName, challengeId], index) => ({
    id,
    source,
    displayName,
    minutesIntoDay: 20 + index * 4,
    ...(challengeId ? { challengeId } : {}),
  })),
];

/**
 * The photo count the example album shows. Was set higher for the marketing
 * video; back to what the album can actually show now that has been shot.
 */
export const SAMPLE_DISPLAYED_PHOTO_COUNT = demo(DEMO.sample.displayedPhotoCount, SAMPLE_PHOTOS.length);


export const SAMPLE_COVER = require('../../../assets/sample-event/amelia-and-james-cover.jpg');

export interface SampleChallenge {
  id: string;
  label: string;
  instructions: string;
  /** Emoji, matching how challenges are stored everywhere else. */
  icon: string;
  isPinned: boolean;
}

/**
 * Five challenges, in the order a host would have written them.
 *
 * Two are pinned — the two most people would recognise from a wedding they
 * have actually been to.
 */
export const SAMPLE_CHALLENGES: readonly SampleChallenge[] = [
  {
    id: SAMPLE_CHALLENGE_IDS.danceFloor,
    label: 'Dance Floor Hero',
    instructions: 'Catch the guest absolutely owning the dance floor.',
    icon: '💃',
    isPinned: true,
  },
  {
    id: SAMPLE_CHALLENGE_IDS.happyTears,
    label: 'Happy Tears',
    instructions: 'Capture a moment that gets someone emotional.',
    icon: '🥹',
    isPinned: true,
  },
  {
    id: SAMPLE_CHALLENGE_IDS.tinyGuest,
    label: 'Tiny Guest, Big Energy',
    instructions: 'Catch the kids having more fun than the adults.',
    icon: '✨',
    isPinned: false,
  },
  {
    id: SAMPLE_CHALLENGE_IDS.bestDressed,
    label: 'Best Dressed',
    instructions: 'Spot a guest whose outfit deserves its own moment.',
    icon: '👗',
    isPinned: false,
  },
  {
    id: SAMPLE_CHALLENGE_IDS.unexpectedStar,
    label: 'Unexpected Star',
    instructions: 'Find the person — or pet — accidentally stealing the show.',
    icon: '🐾',
    isPinned: false,
  },
] as const;

export const SAMPLE_EVENT = {
  id: SAMPLE_CELEBRATION_ID,
  title: demo(DEMO.sample.title, 'Amelia and James Wedding Day'),
  celebrationType: 'wedding' as const,
  /** See `sampleEventEndsAt` — always last night. */
  get endsAt() {
    return sampleEventEndsAt();
  },
  /** See `sampleRevealAt` — always two and a half days away. */
  get revealAt() {
    return sampleRevealAt();
  },
  timezone: 'Europe/London',
  guestsJoined: SAMPLE_GUESTS_JOINED,
  photos: SAMPLE_PHOTOS,
  challenges: SAMPLE_CHALLENGES,
  cover: SAMPLE_COVER,
} as const;

/**
 * A bundled asset as a URI the gallery can treat like any other.
 *
 * The alternative — teaching `PhotoItem` to carry either a URL or a
 * `require()` handle — would have pushed a union into every component that
 * renders a photo. Resolving here keeps `uri: string` true everywhere, so the
 * grid, the viewer, the share sheet and the disposable treatment need to know
 * nothing about the example album.
 *
 * Works in both environments: Metro serves an http URL in development, and
 * the packaged app resolves to a local asset path.
 */
/** A photo's timestamp on the rolling event date. */
export function sampleCapturedAt(photo: SampleMedia, now: Date = new Date()): string {
  const day = new Date(sampleEventEndsAt(now));
  day.setHours(15, 0, 0, 0);
  return new Date(day.getTime() + photo.minutesIntoDay * 60_000).toISOString();
}

export function sampleAssetUri(source: number): string {
  // react-native-web has no `resolveAssetSource`; there a `require()`d image
  // is already a URL string, or an object carrying one.
  if (typeof Image.resolveAssetSource === 'function') return Image.resolveAssetSource(source).uri;
  const asset = source as unknown as string | { uri?: string; default?: string };
  if (typeof asset === 'string') return asset;
  return asset.uri ?? asset.default ?? '';
}
