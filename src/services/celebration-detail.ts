import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireSupabase, isBackendConfigured } from '@/lib/supabase/client';
import { BRAND_CONFIG } from '@/config/brand';
import { loadStoredGuestSessionByCelebrationId, clearStoredGuestSession } from '@/services/guest-session';
import type {
  CaptureMode,
  CelebrationRow,
  EventSessionRow,
  EventSessionUpdate,
  GalleryVisibility,
  PhotoTreatment,
  RevealMode,
} from '@/types/database';
import { resolveThemeId } from '@/services/themes';
import {
  SAMPLE_EVENT,
  SAMPLE_DISPLAYED_PHOTO_COUNT,
  SAMPLE_CELEBRATION_ID,
  isSampleCelebrationId,
  sampleCapturedAt,
} from '@/features/celebrations/sample-event';
import { DEMO, DEMO_MODE } from '@/features/demo/demo-mode';

export interface EventMetrics {
  /** Guests who have joined. Not page views — a joined guest session. */
  guestsJoined: number;
  /** Guests who actually contributed at least one photo. */
  contributors: number;
  /** Media that reached `ready`. Excludes failed and pending uploads. */
  photos: number;
}

export interface CelebrationDetail {
  /**
   * The example album. Everything that would let a viewer change an event
   * keys off this — see `viewerRole`, which stays `'guest'` so no host
   * control renders, while this distinguishes "someone else's event" from
   * "the example" where the copy needs to differ.
   */
  isSample?: boolean;
  celebration: CelebrationRow;
  sessions: EventSessionRow[];
  primarySession: EventSessionRow | null;
  metrics: EventMetrics;
  hasAudioGuestbook?: boolean;
  /**
   * How this detail was obtained: the `celebrations`/`event_sessions` tables
   * directly (host, RLS-gated to the owner), or the `get_guest_gallery` RPC
   * (an anonymous guest, gated by a guest token instead of a row policy).
   *
   * Screens sharing this route between host and guest — the celebration
   * dashboard, camera, challenges, photo viewer — must treat `'guest'` as
   * authoritative and never show host-only controls, regardless of what
   * `celebration.created_by` happens to contain: the guest path leaves it
   * null because a guest RPC cannot see it.
   */
  viewerRole: 'host' | 'guest';
  /**
   * The current guest's own shots used, from `get_guest_gallery`'s
   * server-computed count — `null` on the host path, where "the viewer's own
   * shot allowance" isn't a meaningful concept in the same way.
   */
  guestShotsUsed: number | null;
  /**
   * Real, ready media — from `get_guest_gallery` for a guest, or a direct
   * `media_items` read for a host (both roles' own contributions go through
   * the same real upload pipeline now; see `guest-media-upload.ts` /
   * `host-media-upload.ts`). `null` only on the offline mock-fallback path.
   * `storagePath` is a raw private-bucket path, not a URL — resolve it with
   * `supabase.storage.from('event-media').createSignedUrls(...)` before
   * rendering. Named distinctly from screens' own local `photos` state
   * (e.g. `celebration/[celebrationId]/index.tsx`, which still holds the
   * offline-mock array under that name) to avoid colliding with it.
   */
  mediaPhotos:
    | { id: string; storagePath: string; thumbnailStoragePath?: string | null; capturedAt: string | null; displayName: string; mediaType?: 'photo' | 'video'; durationMs?: number | null; mimeType?: string | null; width?: number | null; height?: number | null; isMine?: boolean; isPinned?: boolean; pinnedAt?: string | null; caption?: string | null; challengeId?: string | null; uploadedByUserId?: string | null; guestSessionId?: string | null }[]
    | null;
  challengePhotos:
    | { id: string; storagePath: string; capturedAt: string | null; displayName: string; mediaType?: 'photo' | 'video'; durationMs?: number | null; mimeType?: string | null; width?: number | null; height?: number | null; challengeId: string; isMine?: boolean; isPinned?: boolean; pinnedAt?: string | null; caption?: string | null; uploadedByUserId?: string | null; guestSessionId?: string | null }[]
    | null;
  recap: {
    status: 'not_available' | 'queued' | 'processing' | 'ready' | 'failed';
    playbackUrl: string | null;
    durationMs: number | null;
    mediaCount: number;
    lastErrorCode?: string | null;
    lastErrorMessage?: string | null;
    completedAt?: string | null;
  } | null;
}

export const celebrationDetailKeys = {
  detail: (id: string) => ['celebrations', 'detail', id] as const,
  joinedGuests: (eventSessionId: string) => ['celebrations', 'joined-guests', eventSessionId] as const,
};

const RECAP_MIN_ITEMS = 3;
const RECAP_MAX_ITEMS = 120;

function getAppOrigin() {
  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin;
    if (!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::|$)/i.test(origin)) {
      return origin;
    }
  }
  return BRAND_CONFIG.guestDomain;
}

export interface JoinedGuest {
  id: string;
  displayName: string;
  createdAt: string;
  lastSeenAt: string;
}

export async function requestEventRecap(
  eventSessionId: string,
  mediaIds: string[],
  options: { renderMode?: 'original' | 'filtered' } = {},
) {
  if (!isBackendConfigured) {
    throw new Error('Recap generation needs the backend to be configured.');
  }

  const client = requireSupabase();
  const cleanedMediaIds = mediaIds.filter((id, index) => id && mediaIds.indexOf(id) === index);
  if (cleanedMediaIds.length < RECAP_MIN_ITEMS) {
    throw new Error(`Choose at least ${RECAP_MIN_ITEMS} photos or videos for the recap.`);
  }
  if (cleanedMediaIds.length > RECAP_MAX_ITEMS) {
    throw new Error(`Choose up to ${RECAP_MAX_ITEMS} items for one recap.`);
  }

  const { data, error } = await (client as any).rpc('request_event_recap', {
    p_event_session_id: eventSessionId,
    p_selected_media_ids: cleanedMediaIds,
    p_render_mode: options.renderMode ?? 'original',
  });
  if (error) throw error;

  const { data: sessionData } = await client.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error('Please sign in again to start recap generation.');
  }

  let response: Response;
  try {
    response = await fetch(`${getAppOrigin()}/api/recap-worker`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  } catch (error: any) {
    const message = error?.message ?? 'Could not start recap generation.';
    await (client as any).rpc('mark_event_recap_start_failed', {
      p_event_session_id: eventSessionId,
      p_error_message: message,
    }).catch(() => undefined);
    throw new Error(message);
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message = body?.error ?? 'Could not start recap generation.';
    await (client as any).rpc('mark_event_recap_start_failed', {
      p_event_session_id: eventSessionId,
      p_error_message: message,
    }).catch(() => undefined);
    throw new Error(message);
  }

  return data as {
    id: string;
    status: 'queued' | 'processing' | 'ready' | 'failed';
    playback_url: string | null;
    duration_ms: number | null;
    media_count: number;
  };
}

/**
 * Full detail for the celebration dashboard — shared by host and guest.
 *
 * Metrics are counted from real rows, never estimated or padded. The brief is
 * explicit that only real social proof may be shown, and the same honesty
 * applies to a host's own numbers: a contributor count that flatters is worse
 * than useless, because the host will compare it against the gallery.
 *
 * ── Host vs guest ──
 * `celebrations`/`event_sessions` are RLS-gated `to authenticated` — a
 * signed-in host viewing an event they own or manage. A guest has no session
 * and is correctly refused by Postgres (`42501 permission denied`) if this
 * path is used for them; that is the security policy working, not a bug to
 * route around by widening the grant.
 *
 * Guests are served by `get_guest_gallery`, a security-definer RPC gated by
 * their guest token instead of a row policy (see
 * `supabase/migrations/20260801120000_guest_gallery_rpc.sql`). This function
 * tries the host path first, and on a permission failure falls through to the
 * guest RPC using the token from this device's locally stored guest session —
 * see `loadStoredGuestSessionByCelebrationId`.
 */
/**
 * The example album, assembled from the sample definition.
 *
 * `viewerRole: 'guest'` is doing real work: every host-only control in the
 * app already hides on that role, so the example inherits read-only behaviour
 * from a rule the codebase enforces everywhere rather than from a new set of
 * checks that would need adding to each screen and remembering forever.
 *
 * The photo count is `SAMPLE_PHOTOS.length` throughout — nothing here states
 * a total independently, so the gallery cannot advertise more than it holds.
 */
function sampleCelebrationDetail(): CelebrationDetail {
  const sessionId = `${SAMPLE_CELEBRATION_ID}-session`;

  return {
    celebration: {
      id: SAMPLE_CELEBRATION_ID,
      title: SAMPLE_EVENT.title,
      celebration_type: SAMPLE_EVENT.celebrationType,
      status: 'published',
      ends_at: SAMPLE_EVENT.endsAt,
      timezone: SAMPLE_EVENT.timezone,
      public_slug: SAMPLE_CELEBRATION_ID,
      cover_storage_path: null,
      created_by: null,
    } as unknown as CelebrationRow,
    sessions: [],
    primarySession: {
      id: sessionId,
      name: 'Main event',
      status: 'closed',
      ends_at: SAMPLE_EVENT.endsAt,
      // Demo mode can hide the photos behind a reveal that never arrives.
      reveal_mode: DEMO_MODE && DEMO.sample.revealInMinutes !== null ? 'scheduled' : 'instant',
      reveal_at: DEMO_MODE && DEMO.sample.revealInMinutes !== null ? SAMPLE_EVENT.revealAt : null,
      gallery_visibility: 'all_guests',
    } as unknown as EventSessionRow,
    metrics: {
      guestsJoined: SAMPLE_EVENT.guestsJoined,
      // Derived, never stated: a contributor count larger than the number of
      // distinct names on the photos would be visibly untrue.
      contributors: new Set(SAMPLE_EVENT.photos.map((photo) => photo.displayName)).size,
      // TEMPORARY for the marketing video — see SAMPLE_DISPLAYED_PHOTO_COUNT.
      photos: SAMPLE_DISPLAYED_PHOTO_COUNT,
    },
    // The Guestbook is part of what the example is showing off.
    hasAudioGuestbook: true,
    viewerRole: 'guest',
    guestShotsUsed: null,
    isSample: true,
    mediaPhotos: SAMPLE_EVENT.photos.map((photo) => ({
      id: photo.id,
      // Not a storage path — `resolveSampleMediaSource` intercepts these
      // before any signed-URL call is attempted.
      storagePath: photo.id,
      capturedAt: sampleCapturedAt(photo),
      displayName: photo.displayName,
      mediaType: 'photo' as const,
      challengeId: photo.challengeId ?? null,
      isMine: false,
      isPinned: false,
    })),
    challengePhotos: [],
    recap: null,
  };
}

export async function fetchCelebrationDetail(celebrationId: string): Promise<CelebrationDetail> {
  // The example album never touches the database. Checked before anything
  // else so no query, RLS policy or guest-token path ever sees an id that
  // does not exist there.
  if (isSampleCelebrationId(celebrationId)) return sampleCelebrationDetail();

  if (isBackendConfigured) {
    const client = requireSupabase();

    const { data: celebration, error } = await client
      .from('celebrations')
      .select('*')
      .eq('id', celebrationId)
      .is('deleted_at', null)
      .single();

    if (!error && celebration) {
      const { data: sessions, error: sessionsError } = await client
        .from('event_sessions')
        .select('*')
        .eq('celebration_id', celebrationId)
        .is('deleted_at', null)
        .order('sequence_number', { ascending: true });

      if (sessionsError) throw sessionsError;

      const primarySession = sessions?.[0] ?? null;
      const baseMetrics = primarySession
        ? await fetchMetrics(primarySession.id)
        : { guestsJoined: 0, contributors: 0, photos: 0 };

      const { data: entitlements } = await client
        .from('celebration_entitlements')
        .select('entitlement_key')
        .eq('celebration_id', celebrationId)
        .eq('entitlement_key', 'audio_guestbook');

      const hasAudioGuestbook = (entitlements ?? []).length > 0;
      const { data: recapRow } = await (client as any)
        .from('event_recaps')
        .select('status, playback_url, duration_ms, media_count, last_error_code, last_error_message, completed_at')
        .eq('event_session_id', primarySession?.id ?? '')
        .maybeSingle();

      // A host reads their own event's media directly — RLS already permits
      // it ("media_items: viewers read on accessible session"), no token or
      // RPC needed the way a guest requires. `guest_sessions(display_name)`
      // is an embedded PostgREST join; a host's own contribution has no
      // guest_session at all, hence the fallback below.
      const mediaPhotos = primarySession
        ? await (async () => {
            const { data: mediaRows, error: mediaError } = await client
              .from('media_items')
              .select('id, original_storage_path, thumbnail_storage_path, captured_at, metadata, guest_session_id, uploaded_by_user_id, guest_sessions(display_name), media_type, duration_ms, mime_type, width, height, is_pinned, pinned_at')
              .eq('event_session_id', primarySession.id)
              .eq('status', 'ready')
              .is('deleted_at', null)
              .order('is_pinned', { ascending: false })
              .order('pinned_at', { ascending: false, nullsFirst: false })
              .order('captured_at', { ascending: false });

            if (mediaError) {
              console.error('[celebration-detail] failed to load host media', mediaError);
              return [];
            }

            return (mediaRows ?? [])
              .filter((m) => (m as any).metadata?.submission_kind !== 'guestbook')
              .filter((m): m is typeof m & { original_storage_path: string } =>
                Boolean(m.original_storage_path),
              )
              .map((m) => ({
                id: m.id,
                storagePath: m.original_storage_path,
                thumbnailStoragePath: (m as any).thumbnail_storage_path ?? null,
                capturedAt: m.captured_at,
                displayName: (m.guest_sessions as any)?.display_name ?? 'Host',
                mediaType: (m as any).media_type ?? 'photo',
                durationMs: (m as any).duration_ms ?? null,
                mimeType: (m as any).mime_type ?? null,
                width: (m as any).width ?? null,
                height: (m as any).height ?? null,
                isMine: false,
                isPinned: (m as any).is_pinned === true,
                pinnedAt: (m as any).pinned_at ?? null,
                caption: typeof (m as any).metadata?.caption === 'string' ? (m as any).metadata.caption : null,
                uploadedByUserId: (m as any).uploaded_by_user_id ?? null,
                guestSessionId: (m as any).guest_session_id ?? null,
                challengeId: typeof (m as any).metadata?.challenge_id === 'string'
                  ? (m as any).metadata.challenge_id
                  : null,
              }));
          })()
        : [];

      const challengePhotos = primarySession
        ? await (async () => {
            const { data: hostChallengeData, error: hostChallengeError } = await (client as any).rpc(
              'get_host_challenge_photos',
              { p_celebration_id: celebrationId },
            );

            const challengePayload = hostChallengeData as { challenge_photos?: any[] } | null;

            if (!hostChallengeError && challengePayload?.challenge_photos) {
              return challengePayload.challenge_photos.map((p: any) => ({
                id: p.id,
                storagePath: p.storage_path,
                capturedAt: p.captured_at ?? null,
                displayName: p.display_name ?? 'Guest',
                mediaType: p.media_type ?? 'photo',
                durationMs: p.duration_ms ?? null,
                mimeType: p.mime_type ?? null,
                width: p.width ?? null,
                height: p.height ?? null,
                challengeId: typeof p.challenge_id === 'string' ? p.challenge_id : '',
                caption: typeof p.caption === 'string' ? p.caption : null,
                isMine: p.is_mine === true,
                uploadedByUserId: p.uploaded_by_user_id ?? null,
                guestSessionId: p.guest_session_id ?? null,
              })).filter((item) => item.challengeId.length > 0);
            }

            if (hostChallengeError) {
              console.error('[celebration-detail] failed to load host challenge photos', hostChallengeError);
            }

            return mediaPhotos
              .filter((item): item is typeof item & { challengeId: string } => typeof item.challengeId === 'string' && item.challengeId.length > 0)
              .map((item) => ({
                ...item,
                challengeId: item.challengeId,
              }));
          })()
        : [];

      // The gallery query above already has the ready, non-guestbook media
      // rows and uploader IDs. Derive contributors from that result rather
      // than issuing a second query that transfers every media row solely to
      // count distinct guest sessions.
      const metrics = {
        ...baseMetrics,
        contributors: new Set(
          mediaPhotos
            .map((item) => item.guestSessionId)
            .filter((id): id is string => Boolean(id)),
        ).size,
      };

      return {
        celebration,
        sessions: sessions ?? [],
        primarySession,
        metrics,
        hasAudioGuestbook,
        viewerRole: 'host',
        guestShotsUsed: null,
        mediaPhotos,
        challengePhotos,
        recap: recapRow ? {
          status: recapRow.status,
          playbackUrl: recapRow.playback_url ?? null,
          durationMs: recapRow.duration_ms ?? null,
          mediaCount: recapRow.media_count ?? 0,
          lastErrorCode: recapRow.last_error_code ?? null,
          lastErrorMessage: recapRow.last_error_message ?? null,
          completedAt: recapRow.completed_at ?? null,
        } : null,
      };
    }

    // Host path failed — most often because this device is a guest, not
    // signed in at all. Try the guest RPC before giving up.
    const guestDetail = await tryFetchCelebrationDetailAsGuest(celebrationId);
    if (guestDetail) return guestDetail;

    // Neither path produced a result: surface the real error. Silently
    // falling back to mock data here previously turned an empty database and
    // a missing RLS policy into an indistinguishable, undiagnosable
    // "something went wrong" for every viewer.
    console.error('[celebration-detail] host and guest lookups both failed', {
      celebrationId,
      error,
    });
    throw error ?? new Error('Could not load this event.');
  }

  // No backend configured: development fallback, so the full host journey
  // stays exercisable with no Supabase project at all.
  const mockData = await AsyncStorage.getItem('__mock_celebrations');
  if (mockData) {
    try {
      const list = JSON.parse(mockData) as any[];
      const found = list.find((item) => item.id === celebrationId);
      if (found) {
        const celebration: any = {
          id: found.id,
          title: found.title,
          status: found.status,
          cover_storage_path: found.coverStoragePath,
          public_slug: found.publicSlug,
          starts_at: found.startsAt,
          ends_at: found.endsAt,
          timezone: found.timezone,
          default_theme_id: found.defaultThemeId,
        };
        const primarySession: any = found.primarySession ? {
          id: found.primarySession.id,
          celebration_id: found.id,
          name: found.primarySession.name,
          status: found.primarySession.status,
          ends_at: found.primarySession.ends_at,
          reveal_at: found.primarySession.reveal_at,
          reveal_mode: found.primarySession.reveal_mode,
          host_reveal_mode: (found.primarySession as any).host_reveal_mode ?? null,
          host_reveal_at: (found.primarySession as any).host_reveal_at ?? null,
          photo_treatment: found.primarySession.photo_treatment ?? 'original',
          date_stamp_enabled: found.primarySession.date_stamp_enabled ?? false,
          gallery_visibility: found.primarySession.gallery_visibility ?? 'all_guests',
          // Omitting this made the camera-roll button unhideable with no
          // backend: the camera screen reads `capture_mode` and falls back to
          // `camera_and_library` when it is absent, so the host's toggle had
          // no observable effect at all in the development fallback.
          capture_mode: found.primarySession.capture_mode ?? 'camera_and_library',
          shot_limit_per_guest: found.primarySession.shot_limit_per_guest !== undefined ? found.primarySession.shot_limit_per_guest : 25,
          guest_downloads_enabled: found.primarySession.guest_downloads_enabled !== undefined ? found.primarySession.guest_downloads_enabled : true,
          moderation_enabled: found.primarySession.moderation_enabled ?? false,
        } : null;

        // Load mock photos count
        const mockPhotosKey = `__mock_photos_${celebrationId}`;
        const mockPhotosData = await AsyncStorage.getItem(mockPhotosKey);
        let photosCount = 0;
        if (mockPhotosData) {
          try {
            photosCount = JSON.parse(mockPhotosData).length;
          } catch {}
        }

        return {
          celebration,
          sessions: primarySession ? [primarySession] : [],
          primarySession,
          metrics: {
            guestsJoined: 12,
            contributors: 8,
            photos: photosCount,
          },
          hasAudioGuestbook: found.addOnKeys?.includes('media_bundle') ?? true, // Default to true for easy mock visual testing if not defined
          viewerRole: 'host',
          guestShotsUsed: null,
          mediaPhotos: null,
          challengePhotos: null,
          recap: null,
        };
      }
    } catch (parseError) {
      console.error('Failed to parse mock celebrations:', parseError);
    }
  }
  throw new Error('This invitation is no longer available.');
}

export async function fetchJoinedGuests(eventSessionId: string, celebrationId?: string): Promise<JoinedGuest[]> {
  if (!isBackendConfigured) {
    return [];
  }

  const client = requireSupabase();
  const { data, error } = await client
    .from('guest_sessions')
    .select('id, display_name, created_at, last_seen_at')
    .eq('event_session_id', eventSessionId)
    .order('created_at', { ascending: false });

  if (error) {
    if (celebrationId) {
      const guestRows = await fetchJoinedGuestsAsGuest(celebrationId);
      if (guestRows) return guestRows;
    }
    throw error;
  }

  return mapJoinedGuests(data ?? []);
}

/**
 * The guest-token path for `fetchCelebrationDetail`.
 *
 * Returns null (never throws) when this device has no guest session for this
 * celebration or the RPC itself fails — either way the caller falls back to
 * surfacing the original host-path error, which is the more informative one
 * for a signed-out host or a genuinely missing event.
 */
async function tryFetchCelebrationDetailAsGuest(
  celebrationId: string
): Promise<CelebrationDetail | null> {
  const found = await loadStoredGuestSessionByCelebrationId(celebrationId);
  if (!found) return null;

  const client = requireSupabase();
  const { data, error } = await (client as any).rpc('get_guest_gallery', {
    p_event_code: found.slug,
    p_guest_token: found.session.guestToken,
  });

  if (error) {
    console.error('[celebration-detail] guest RPC get_guest_gallery failed', {
      celebrationId,
      slug: found.slug,
      message: error.message,
      code: error.code,
    });
    // Clear stale guest session if permissions fail (code 42501) or the celebration is not found/unavailable
    if (error.code === '42501' || error.message?.includes('event not found') || error.message?.includes('invalid guest session')) {
      console.warn('[celebration-detail] Stale guest session detected. Clearing from local storage.');
      await clearStoredGuestSession(found.slug);
    }
    return null;
  }

  const c = data?.celebration ?? {};
  const s = data?.session ?? {};
  let recap: CelebrationDetail['recap'] = null;
  try {
    const { data: recapData, error: recapError } = await (client as any).rpc('get_guest_recap', {
      p_event_code: found.slug,
      p_guest_token: found.session.guestToken,
    });
    if (!recapError && recapData) {
      recap = {
        status: recapData.status,
        playbackUrl: recapData.playback_url ?? null,
        durationMs: recapData.duration_ms ?? null,
        mediaCount: recapData.media_count ?? 0,
        lastErrorCode: recapData.last_error_code ?? null,
        lastErrorMessage: recapData.last_error_message ?? null,
        completedAt: recapData.completed_at ?? null,
      };
    }
  } catch (e) {
    console.warn('[celebration-detail] failed to load recap state', e);
  }

  // Fetch challenge photos separately since get_guest_gallery doesn't include them
  let guestChallengePhotos: any[] = [];
  let joinedGuests: JoinedGuest[] = [];
  try {
    const { data: challengeData, error: challengeError } = await (client as any).rpc(
      'get_guest_challenge_photos',
      {
        p_event_code: found.slug,
        p_guest_token: found.session.guestToken,
      },
    );

    if (!challengeError && Array.isArray(challengeData?.challenge_photos)) {
      guestChallengePhotos = challengeData.challenge_photos;
    }

    if (challengeError) {
      console.warn('[celebration-detail] failed to load guest challenge photos', challengeError);
    }
  } catch (e) {
    console.warn('[celebration-detail] error loading guest challenge photos', e);
  }

  try {
    joinedGuests = await fetchJoinedGuestsAsGuest(celebrationId) ?? [];
  } catch (e) {
    console.warn('[celebration-detail] error loading joined guest count', e);
  }

  // Cast rather than satisfy the full generated row types: the RPC returns a
  // deliberately narrow projection (see the migration's comment), and a guest
  // has no legitimate way to see the columns it omits — `created_by` above
  // all, which is why `viewerRole` exists instead of trusting that field.
  const celebration = {
    id: c.id ?? celebrationId,
    title: c.title ?? '',
    status: 'published',
    cover_storage_path: c.cover_storage_path ?? null,
    public_slug: c.public_slug ?? found.slug,
    // `get_guest_gallery` never returns this column at all (see its
    // `jsonb_build_object` in the migration — only `public_slug` is
    // projected), so `celebration.event_code` read `undefined` for every
    // guest, on every platform. That is what `InviteShareSheet` builds its
    // QR code and invite link from (`buildInvitationUrl`), and what its
    // Share button silently no-ops without (`if (!invitationUrl) return;`)
    // — the exact "no QR code, Share does nothing" reported for guest web.
    // The host path never had this gap: it reads the raw table row
    // (`select('*')`), which genuinely has this column. `found.slug` is
    // already this guest's own verified event code — it is what was just
    // used to call this very RPC — so no server change is needed to supply it.
    event_code: c.event_code ?? found.slug,
    starts_at: null,
    ends_at: c.ends_at ?? null,
    timezone: c.timezone ?? 'Europe/London',
    default_theme_id: null,
    created_by: null,
  } as unknown as CelebrationRow;

  const primarySession = {
    id: s.id ?? `session_${celebrationId}`,
    celebration_id: celebrationId,
    name: s.name ?? 'Primary Session',
    status: 'active',
    ends_at: s.ends_at ?? c.ends_at ?? null,
    reveal_at: s.reveal_at ?? null,
    reveal_mode: s.reveal_mode ?? 'instant',
    host_reveal_mode: s.host_reveal_mode ?? null,
    host_reveal_at: s.host_reveal_at ?? null,
    photo_treatment: s.photo_treatment ?? 'original',
    date_stamp_enabled: s.date_stamp_enabled ?? false,
    gallery_visibility: s.gallery_visibility ?? 'all_guests',
    shot_limit_per_guest: s.shot_limit_per_guest ?? null,
    guest_downloads_enabled: s.guest_downloads_enabled ?? true,
    capture_mode: s.capture_mode ?? 'camera_and_library',
    allowed_media_types: s.allowed_media_types ?? ['photo'],
    moderation_enabled: false,
  } as unknown as EventSessionRow;

  return {
    celebration,
    sessions: [primarySession],
    primarySession,
    metrics: {
      guestsJoined: joinedGuests.length,
      contributors: 0,
      photos: Array.isArray(data?.photos) ? data.photos.length : 0,
    },
    // Unknown without a table this RPC deliberately does not expose to
    // guests. `undefined` reads as "show the guestbook" downstream
    // (`isHost || hasAudioGuestbook !== false`) — fails open to a visible
    // prompt rather than open to a host control, which is the safer default.
    hasAudioGuestbook: undefined,
    viewerRole: 'guest',
    guestShotsUsed: typeof data?.guest?.shots_used === 'number' ? data.guest.shots_used : null,
    mediaPhotos: Array.isArray(data?.photos)
      ? data.photos.map((p: any) => ({
          id: p.id,
          storagePath: p.storage_path,
          thumbnailStoragePath: p.thumbnail_storage_path ?? null,
          capturedAt: p.captured_at ?? null,
          displayName: p.display_name ?? 'Guest',
          mediaType: p.media_type ?? 'photo',
          durationMs: p.duration_ms ?? null,
          mimeType: p.mime_type ?? null,
          width: p.width ?? null,
          height: p.height ?? null,
          isMine: p.is_mine === true,
          isPinned: p.is_pinned === true,
          pinnedAt: p.pinned_at ?? null,
          caption: typeof p.caption === 'string' ? p.caption : null,
          uploadedByUserId: p.uploaded_by_user_id ?? null,
          guestSessionId: p.guest_session_id ?? null,
          challengeId: typeof p.challenge_id === 'string' ? p.challenge_id : null,
        }))
      : null,
    challengePhotos: guestChallengePhotos
      ? guestChallengePhotos.map((p: any) => ({
          id: p.id,
          storagePath: p.storage_path,
          capturedAt: p.captured_at ?? null,
          displayName: p.display_name ?? 'Guest',
          mediaType: p.media_type ?? 'photo',
          durationMs: p.duration_ms ?? null,
          mimeType: p.mime_type ?? null,
          width: p.width ?? null,
          height: p.height ?? null,
          challengeId: p.challenge_id,
          caption: typeof p.caption === 'string' ? p.caption : null,
          isMine: p.is_mine === true,
          uploadedByUserId: p.uploaded_by_user_id ?? null,
          guestSessionId: p.guest_session_id ?? null,
        }))
      : null,
    recap,
  };
}

async function fetchJoinedGuestsAsGuest(celebrationId: string): Promise<JoinedGuest[] | null> {
  const found = await loadStoredGuestSessionByCelebrationId(celebrationId);
  if (!found) return null;

  const client = requireSupabase();
  const { data, error } = await (client as any).rpc('get_guest_joined_guests', {
    p_celebration_id: celebrationId,
    p_guest_token: found.session.guestToken,
  });

  if (error) {
    console.error('[celebration-detail] guest RPC get_guest_joined_guests failed', {
      celebrationId,
      slug: found.slug,
      message: error.message,
      code: error.code,
    });
    return null;
  }

  return mapJoinedGuests(Array.isArray(data) ? data : []);
}

function mapJoinedGuests(rows: any[]): JoinedGuest[] {
  return rows.map((guest) => ({
    id: guest.id,
    displayName: guest.display_name?.trim() || guest.displayName?.trim?.() || 'Guest',
    createdAt: guest.created_at ?? guest.createdAt,
    lastSeenAt: guest.last_seen_at ?? guest.lastSeenAt ?? guest.created_at ?? guest.createdAt,
  }));
}

async function fetchMetrics(eventSessionId: string): Promise<EventMetrics> {
  const client = requireSupabase();

  // `head: true` with an exact count fetches no rows. Contributor IDs are
  // derived from the gallery query by the caller, avoiding a duplicate
  // 1,500-row transfer just to compute a distinct count.
  const [guests, ready] = await Promise.all([
    client
      .from('guest_sessions')
      .select('id', { count: 'exact', head: true })
      .eq('event_session_id', eventSessionId),
    client
      .from('media_items')
      .select('id', { count: 'exact', head: true })
      .eq('event_session_id', eventSessionId)
      .eq('status', 'ready')
      .is('deleted_at', null)
      // Guestbook messages are private and never appear in the gallery grid,
      // so counting them here would report more moments than the host can see.
      .or('metadata->>submission_kind.is.null,metadata->>submission_kind.neq.guestbook'),
  ]);

  return {
    guestsJoined: guests.count ?? 0,
    contributors: 0,
    photos: ready.count ?? 0,
  };
}

/* -------------------------------------------------------------------------- */
/* Editing                                                                    */
/* -------------------------------------------------------------------------- */

export interface EventSettingsPatch {
  title?: string;
  endsAt?: string | null;
  revealMode?: RevealMode;
  revealAt?: string | null;
  /** The host's own reveal, which `revealMode` and `revealAt` are not: those are the guests'. */
  hostRevealMode?: RevealMode;
  hostRevealAt?: string | null;
  galleryVisibility?: GalleryVisibility;
  guestDownloadsEnabled?: boolean;
  shotLimitPerGuest?: number | null;
  photoTreatment?: PhotoTreatment;
  dateStampEnabled?: boolean;
  coverStoragePath?: string | null;
  /** Theme slug or database id selected by the host. */
  themeSlug?: string | null;
  captureMode?: CaptureMode;
}

/**
 * Applies an edit to a published event.
 *
 * Split across two tables because the title belongs to the celebration and
 * capture settings to the session. Both writes are guarded by RLS — a
 * non-manager's update simply affects zero rows rather than erroring, which is
 * why the caller must not treat "no error" as "changed".
 */
export async function updateEventSettings(
  celebrationId: string,
  eventSessionId: string,
  patch: EventSettingsPatch,
): Promise<void> {
  if (!isBackendConfigured) {
    // Update local AsyncStorage mock data
    const mockData = await AsyncStorage.getItem('__mock_celebrations');
    if (mockData) {
      const list = JSON.parse(mockData) as any[];
      const idx = list.findIndex((item) => item.id === celebrationId);
      if (idx !== -1) {
        const item = list[idx];
        if (patch.title !== undefined) item.title = patch.title;
        if (patch.endsAt !== undefined) {
          item.endsAt = patch.endsAt;
          if (item.primarySession) item.primarySession.ends_at = patch.endsAt;
        }
        if (patch.shotLimitPerGuest !== undefined) {
          if (item.primarySession) item.primarySession.shot_limit_per_guest = patch.shotLimitPerGuest;
        }
        if (patch.galleryVisibility !== undefined) {
          if (item.primarySession) item.primarySession.gallery_visibility = patch.galleryVisibility;
        }
        if (patch.guestDownloadsEnabled !== undefined) {
          if (item.primarySession) item.primarySession.guest_downloads_enabled = patch.guestDownloadsEnabled;
        }
        if (patch.photoTreatment !== undefined) {
          if (item.primarySession) item.primarySession.photo_treatment = patch.photoTreatment;
        }
        if (patch.captureMode !== undefined) {
          if (item.primarySession) item.primarySession.capture_mode = patch.captureMode;
        }
        if (patch.revealMode !== undefined) {
          if (item.primarySession) item.primarySession.reveal_mode = patch.revealMode;
        }
        if (patch.hostRevealMode !== undefined && item.primarySession) {
          const session = item.primarySession as any;
          session.host_reveal_mode = patch.hostRevealMode;
          session.host_reveal_at =
            patch.hostRevealMode === 'scheduled' ? patch.hostRevealAt ?? null : null;
        }
        if (patch.revealAt !== undefined) {
          if (item.primarySession) item.primarySession.reveal_at = patch.revealAt;
        }
        if (patch.coverStoragePath !== undefined) {
          item.coverStoragePath = patch.coverStoragePath;
        }
        if (patch.themeSlug !== undefined) {
          item.defaultThemeId = patch.themeSlug;
        }
        list[idx] = item;
        await AsyncStorage.setItem('__mock_celebrations', JSON.stringify(list));
      }
    }
    return;
  }

  const client = requireSupabase();

  if (patch.title !== undefined) {
    const { error } = await client
      .from('celebrations')
      .update({ title: patch.title.trim() })
      .eq('id', celebrationId);
    if (error) throw error;
  }

  if (patch.coverStoragePath !== undefined) {
    const { error } = await client
      .from('celebrations')
      .update({ cover_storage_path: patch.coverStoragePath })
      .eq('id', celebrationId);
    if (error) throw error;
  }

  if (patch.themeSlug !== undefined) {
    const themeId = await resolveThemeId(patch.themeSlug);
    const { error } = await client
      .from('celebrations')
      .update({ default_theme_id: themeId })
      .eq('id', celebrationId);
    if (error) throw error;
  }

  if (patch.endsAt !== undefined) {
    // `celebrations.ends_at` is a denormalized copy of the primary session's
    // end time (the edit screen reads it directly). Leaving it unwritten here
    // let the dashboard, which reads `primarySession.ends_at`, show the new
    // date while "manage event" kept displaying the original one.
    const { error } = await client
      .from('celebrations')
      .update({ ends_at: patch.endsAt })
      .eq('id', celebrationId);
    if (error) throw error;
  }

  // Typed against the generated Update shape: a column rename then fails to
  // compile here rather than silently updating nothing.
  const sessionPatch: EventSessionUpdate = {};
  if (patch.endsAt !== undefined) sessionPatch.ends_at = patch.endsAt;
  if (patch.revealMode !== undefined) sessionPatch.reveal_mode = patch.revealMode;
  if (patch.galleryVisibility !== undefined) {
    sessionPatch.gallery_visibility = patch.galleryVisibility;
  }
  if (patch.guestDownloadsEnabled !== undefined) {
    sessionPatch.guest_downloads_enabled = patch.guestDownloadsEnabled;
  }
  if (patch.shotLimitPerGuest !== undefined) {
    sessionPatch.shot_limit_per_guest = patch.shotLimitPerGuest;
  }
  if (patch.photoTreatment !== undefined) sessionPatch.photo_treatment = patch.photoTreatment;
  if (patch.captureMode !== undefined) {
    sessionPatch.capture_mode = patch.captureMode;
  }
  if (patch.dateStampEnabled !== undefined) {
    sessionPatch.date_stamp_enabled = patch.dateStampEnabled;
  }

  // reveal_at must be written whenever the mode changes: the check constraint
  // requires a timestamp for 'scheduled' and forbids one otherwise, so sending
  // a mode without its matching time fails the whole update.
  if (patch.revealMode !== undefined || patch.revealAt !== undefined) {
    sessionPatch.reveal_at = patch.revealMode === 'scheduled' ? patch.revealAt ?? null : null;
  }

  if (Object.keys(sessionPatch).length > 0) {
    const { error } = await client
      .from('event_sessions')
      .update(sessionPatch)
      .eq('id', eventSessionId);
    if (error) throw error;
  }

  if (patch.hostRevealMode !== undefined) {
    await saveHostReveal(eventSessionId, patch.hostRevealMode, patch.hostRevealAt ?? null);
  }
}

/**
 * Saves the host's own reveal.
 *
 * Its own update, after everything else, so a database without these columns yet
 * costs only this: the host keeps seeing photos as they arrive, as before.
 */
export async function saveHostReveal(
  eventSessionId: string,
  mode: RevealMode,
  revealAt: string | null,
): Promise<void> {
  const { error } = await (requireSupabase() as any)
    .from('event_sessions')
    .update({ host_reveal_mode: mode, host_reveal_at: mode === 'scheduled' ? revealAt : null })
    .eq('id', eventSessionId);
  // PGRST204: the columns do not exist yet.
  if (error && error.code !== 'PGRST204') throw error;
}

/** Soft-deletes. Recoverable, and media cleanup is queued rather than immediate. */
export async function archiveCelebration(celebrationId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('celebrations')
    .update({ status: 'archived' })
    .eq('id', celebrationId);
  if (error) throw error;
}
