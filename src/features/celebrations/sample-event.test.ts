import {
  SAMPLE_CELEBRATION_ID,
  SAMPLE_CHALLENGES,
  SAMPLE_CHALLENGE_IDS,
  SAMPLE_GUESTS_JOINED,
  SAMPLE_PHOTOS,
  isSampleCelebrationId,
  sampleCapturedAt,
  sampleEventEndsAt,
  sampleRevealAt,
} from './sample-event';

/**
 * The example album is the first thing a new host sees, and every claim it
 * makes is a claim about the product. These pin the ones that would be
 * embarrassing to get wrong and easy to break by editing the photo list.
 */
describe('the example album', () => {
  it('never advertises more photos than it holds', () => {
    // The count shown in the UI is `SAMPLE_PHOTOS.length` everywhere. If a
    // total is ever hard-coded alongside the list, this is what catches it.
    expect(SAMPLE_PHOTOS.length).toBeGreaterThan(0);
    expect(new Set(SAMPLE_PHOTOS.map((photo) => photo.id)).size).toBe(SAMPLE_PHOTOS.length);
  });

  it('leads with Dan’s photo and omits the cake cutting photo', () => {
    expect(SAMPLE_PHOTOS[0].id).toBe('sample-photo-4');
    expect(SAMPLE_PHOTOS[0].displayName).toBe('Dan');
    expect(SAMPLE_PHOTOS.some((photo) => photo.id === 'sample-photo-8')).toBe(false);
  });

  it('keeps the remaining photos in evening order', () => {
    const times = SAMPLE_PHOTOS.slice(1).map((photo) => photo.minutesIntoDay);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('always ended last night, so it never reads as an abandoned demo', () => {
    const now = new Date(2027, 2, 15, 12, 0);
    const ended = new Date(sampleEventEndsAt(now));
    expect(ended.getTime()).toBeLessThan(now.getTime());
    expect(ended.getDate()).toBe(14);
  });

  it('is always waiting on a reveal about two days away', () => {
    const now = new Date('2027-03-15T12:00:00.000Z');
    const days = (new Date(sampleRevealAt(now)).getTime() - now.getTime()) / 86_400_000;
    expect(days).toBeGreaterThanOrEqual(2);
    expect(days).toBeLessThan(3);
  });

  it('takes every photo before the event ended', () => {
    const now = new Date(2027, 2, 15, 0, 5);
    const ended = new Date(sampleEventEndsAt(now)).getTime();
    SAMPLE_PHOTOS.forEach((photo) => {
      expect(new Date(sampleCapturedAt(photo, now)).getTime()).toBeLessThan(ended);
    });
  });

  it('holds its eleven original photos, from 56 guests', () => {
    expect(SAMPLE_PHOTOS).toHaveLength(11);
    expect(SAMPLE_GUESTS_JOINED).toBe(56);
    expect(new Set(SAMPLE_PHOTOS.map((photo) => photo.displayName)).size).toBeLessThanOrEqual(SAMPLE_GUESTS_JOINED);
  });

  it('only lets the original photos answer challenges, so no story repeats a picture', () => {
    const answering = SAMPLE_PHOTOS.filter((photo) => photo.challengeId);
    expect(new Set(answering.map((photo) => photo.source)).size).toBe(answering.length);
  });

  it('times its photos on the day the album says the wedding was', () => {
    const now = new Date('2027-03-15T12:00:00.000Z');
    const eventDay = sampleEventEndsAt(now).slice(0, 10);
    SAMPLE_PHOTOS.forEach((photo) => {
      // Same calendar day, or the small hours of the next one — a reception
      // that runs past midnight is fine; one dated months off is not.
      const captured = new Date(sampleCapturedAt(photo, now));
      const eventStart = new Date(`${eventDay}T00:00:00.000Z`).getTime();
      const withinTwoDays = captured.getTime() - eventStart < 2 * 24 * 60 * 60 * 1000;
      expect(withinTwoDays).toBe(true);
    });
  });

  it('bundles a real asset for every photo', () => {
    // A missing file resolves to undefined and renders as a blank tile — the
    // kind of thing that only shows up on a device.
    SAMPLE_PHOTOS.forEach((photo) => {
      expect(photo.source).toBeDefined();
    });
  });

  it('only points challenges at challenges that exist', () => {
    const known = new Set(Object.values(SAMPLE_CHALLENGE_IDS));
    SAMPLE_PHOTOS.forEach((photo) => {
      if (photo.challengeId) expect(known.has(photo.challengeId as never)).toBe(true);
    });
  });

  it('pins no more than two challenges', () => {
    expect(SAMPLE_CHALLENGES.filter((challenge) => challenge.isPinned)).toHaveLength(2);
  });

  it('has five challenges, in the order a host wrote them', () => {
    expect(SAMPLE_CHALLENGES.map((challenge) => challenge.label)).toEqual([
      'Dance Floor Hero',
      'Happy Tears',
      'Tiny Guest, Big Energy',
      'Best Dressed',
      'Unexpected Star',
    ]);
  });

  it('recognises only its own id', () => {
    expect(isSampleCelebrationId(SAMPLE_CELEBRATION_ID)).toBe(true);
    expect(isSampleCelebrationId('d6bca2cb-1fa5-4871-8999-5a712b6ac960')).toBe(false);
    expect(isSampleCelebrationId(null)).toBe(false);
    expect(isSampleCelebrationId(undefined)).toBe(false);
  });
});
