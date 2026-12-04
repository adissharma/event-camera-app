import { useMemo } from 'react';
import { useRouter } from 'expo-router';

import { useEventCountdown } from '@/features/celebrations/event-countdown';
import { ScrapbookPage } from '@/features/celebrations/reveal/event-wrap-up';
import {
  SAMPLE_CELEBRATION_ID,
  SAMPLE_DISPLAYED_PHOTO_COUNT,
  SAMPLE_EVENT,
  SAMPLE_GUESTS_JOINED,
  SAMPLE_PHOTOS,
} from '@/features/celebrations/sample-event';

/**
 * The sample album's wrap-up: the scrapbook page a host sees when their own
 * event finishes, laid out with the example wedding, then into its album
 * (which for the example has no summary modal of its own).
 */
export default function SampleRevealScreen() {
  const router = useRouter();
  const countdown = useEventCountdown(SAMPLE_EVENT.endsAt);
  const thumbnails = useMemo(() => SAMPLE_PHOTOS.slice(0, 9).map((photo) => photo.source), []);
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/home'));

  return (
    <ScrapbookPage
      visible
      state="revealed"
      eventName={SAMPLE_EVENT.title}
      photoCount={SAMPLE_DISPLAYED_PHOTO_COUNT}
      joinedCount={SAMPLE_GUESTS_JOINED}
      countdown={countdown}
      countdownLabel=""
      thumbnails={thumbnails}
      onDismiss={leave}
      onViewPhotos={() => router.replace(`/celebration/${SAMPLE_CELEBRATION_ID}`)}
    />
  );
}
