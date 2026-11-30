import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { Screen } from '@/components/layout/screen';
import { ChevronLeftIcon } from '@/components/ui/icons';
import { AppText } from '@/components/ui/text';
import { colours, layout, radii, spacing } from '@/design';
import { useFloorplanUrl } from '@/features/seating/floorplan-file';
import { FloorplanViewer } from '@/features/seating/floorplan-viewer';
import { SeatViewToggle, type SeatView } from '@/features/seating/seat-view-toggle';
import {
  BrowseGuestsLink,
  GuestDirectory,
  GuestMatchRow,
  PlaceCard,
  SeatChip,
  SeatSearchField,
  TableIllustration,
} from '@/features/seating/seating-ui';
import { loadStoredGuestSessionByCelebrationId } from '@/services/guest-session';
import { listGuestSeating, searchGuestSeating, seatingKeys, type SeatingGuest } from '@/services/seating';

const MIN_QUERY_LENGTH = 2;
const SEARCH_DEBOUNCE_MS = 250;

/** Waits for typing to pause so each keystroke is not its own request. */
function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/**
 * Where a guest looks up their seat.
 *
 * Opens already searching for the name the guest joined with, so in the
 * common case the answer is on screen before they touch anything. The field
 * stays editable because the name a guest typed at the door ("Sam") is often
 * not the name on the host's plan ("Samantha Lee").
 *
 * When the host has added a floor plan, the guest can switch between their
 * seat and the plan; with a plan but no guest list, the plan is the screen.
 */
export default function FindSeatScreen() {
  const { celebrationId } = useLocalSearchParams<{ celebrationId: string }>();
  const router = useRouter();
  const id = String(celebrationId);

  const [query, setQuery] = useState('');
  const [prefilled, setPrefilled] = useState(false);
  const [view, setView] = useState<SeatView>('seat');
  const [browsing, setBrowsing] = useState(false);

  // The same empty search the event page made to show this screen's tile,
  // so it is usually already cached: whether there is a list and a plan.
  const { data: overview } = useQuery({
    queryKey: seatingKeys.guestSearch(id, ''),
    queryFn: () => searchGuestSeating(id, ''),
    staleTime: 60_000,
  });
  const floorplanPath = overview?.floorplanPath ?? null;
  const hasGuestList = overview?.hasPlan ?? true;
  const floorplanUrl = useFloorplanUrl(floorplanPath);
  const showingPlan = Boolean(floorplanPath) && (view === 'plan' || !hasGuestList);

  useEffect(() => {
    let active = true;
    void loadStoredGuestSessionByCelebrationId(id).then((found) => {
      if (!active) return;
      if (found?.session.displayName) setQuery(found.session.displayName);
      setPrefilled(true);
    });
    return () => {
      active = false;
    };
  }, [id]);

  const trimmed = useDebounced(query.trim(), SEARCH_DEBOUNCE_MS);
  const canSearch = trimmed.length >= MIN_QUERY_LENGTH;

  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: seatingKeys.guestSearch(id, trimmed.toLocaleLowerCase()),
    queryFn: () => searchGuestSeating(id, trimmed),
    enabled: prefilled && canSearch,
    placeholderData: keepPreviousData,
  });

  const list = useQuery({
    queryKey: seatingKeys.guestList(id),
    queryFn: () => listGuestSeating(id),
    enabled: browsing,
    staleTime: 60_000,
    retry: 1,
  });

  function openList() {
    setQuery('');
    setBrowsing(true);
  }

  function pick(guest: SeatingGuest) {
    setQuery(guest.name);
    setBrowsing(false);
  }

  function onChangeQuery(next: string) {
    setQuery(next);
    if (browsing) setBrowsing(false);
  }

  const matches = canSearch ? data?.matches ?? [] : [];
  const exact = matches.find(
    (guest) => guest.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase(),
  );
  const others = exact ? matches.filter((guest) => guest !== exact) : matches;

  const backButton = (
    <View style={styles.header}>
      <Pressable
        onPress={() => router.back()}
        style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel="Go back"
      >
        <ChevronLeftIcon size={20} color={colours.textPrimary} />
      </Pressable>
    </View>
  );

  const title = (
    <View style={styles.hero}>
      <AppText variant="eyebrow" style={styles.eyebrow}>Seating plan</AppText>
      <AppText variant="displayLarge">
        {hasGuestList ? (exact ? 'There you are' : 'Find your seat') : 'Floor plan'}
      </AppText>
    </View>
  );

  const toggle = floorplanPath && hasGuestList ? (
    <View style={styles.toggle}>
      <SeatViewToggle value={view} onChange={setView} />
    </View>
  ) : null;

  if (showingPlan) {
    return (
      <Screen scrollable={false}>
        {backButton}
        {title}
        {toggle}
        <FloorplanViewer uri={floorplanUrl} style={styles.plan} hint="Double-tap or pinch to zoom">
          {exact?.seat ? <SeatChip seat={exact.seat} /> : null}
        </FloorplanViewer>
      </Screen>
    );
  }

  return (
    <Screen>
      {backButton}
      {title}
      {toggle}

      <SeatSearchField
        value={query}
        onChangeText={onChangeQuery}
        placeholder="Start typing your name"
        accessibilityLabel="Your name"
        autoCapitalize="words"
        autoCorrect={false}
        returnKeyType="search"
        style={styles.field}
      />

      {browsing ? (
        list.data ? (
          <>
            <View style={styles.sectionHeader}>
              <AppText variant="bodySmall" tone="secondary">Tap your name to see your seat.</AppText>
              <Pressable onPress={() => setBrowsing(false)} hitSlop={8} accessibilityRole="button">
                <AppText variant="bodySmall" style={styles.retry}>Back to search</AppText>
              </Pressable>
            </View>
            <GuestDirectory guests={list.data.guests} onPress={pick} />
          </>
        ) : list.isError ? (
          <View style={styles.messageRow}>
            <AppText variant="bodySmall" tone="secondary">We couldn&apos;t load the guest list.</AppText>
            <Pressable onPress={() => void list.refetch()} hitSlop={8}>
              <AppText variant="bodySmall" style={styles.retry}>Try again</AppText>
            </Pressable>
          </View>
        ) : (
          <ActivityIndicator color={colours.textSecondary} />
        )
      ) : (
        <>
          {exact ? <PlaceCard key={exact.name} guest={exact} style={styles.placeCard} /> : null}

          {!canSearch ? (
            <View style={styles.empty}>
              <TableIllustration />
              <AppText variant="body" tone="secondary" align="center" style={styles.emptyText}>
                Type at least two letters of your name.
              </AppText>
            </View>
          ) : isError ? (
            <View style={styles.messageRow}>
              <AppText variant="bodySmall" tone="secondary">
                We couldn&apos;t search the seating plan.
              </AppText>
              <Pressable onPress={() => void refetch()} hitSlop={8}>
                <AppText variant="bodySmall" style={styles.retry}>Try again</AppText>
              </Pressable>
            </View>
          ) : data && matches.length === 0 && !isFetching ? (
            <View style={styles.noMatch}>
              <AppText variant="bodySmall" tone="secondary" align="center" style={styles.message}>
                No one by that name on the seating plan. Check the spelling, or ask your host.
              </AppText>
              <BrowseGuestsLink onPress={openList} />
            </View>
          ) : null}

          {others.length > 0 ? (
            <>
              <View style={styles.sectionHeader}>
                <AppText variant="eyebrow" tone="secondary">
                  {exact ? 'Other matches' : 'Matches'}
                </AppText>
                {isFetching ? <ActivityIndicator size="small" color={colours.textSecondary} /> : null}
              </View>
              <View style={styles.card}>
                {others.map((guest, position) => (
                  <GuestMatchRow
                    key={`${guest.name}-${guest.seat}`}
                    guest={guest}
                    query={trimmed}
                    index={position}
                    onPress={() => pick(guest)}
                  />
                ))}
              </View>
              {!exact ? <BrowseGuestsLink onPress={openList} /> : null}
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    marginBottom: spacing.lg,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colours.surface,
    borderWidth: layout.hairline,
    borderColor: colours.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.85,
  },
  hero: {
    gap: spacing.xs,
    marginBottom: spacing.xl,
  },
  eyebrow: {
    color: colours.accentWarm,
  },
  toggle: {
    marginBottom: spacing.lg,
  },
  plan: {
    flex: 1,
    borderWidth: layout.hairline,
    borderColor: colours.borderSubtle,
  },
  field: {
    marginBottom: spacing.xl,
  },
  placeCard: {
    marginBottom: spacing.xxl,
  },
  empty: {
    alignItems: 'center',
    gap: spacing.lg,
    paddingTop: spacing.lg,
  },
  emptyText: {
    maxWidth: 260,
  },
  message: {
    paddingHorizontal: spacing.xs,
  },
  noMatch: {
    gap: spacing.xs,
  },
  messageRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  retry: {
    color: colours.textPrimary,
    textDecorationLine: 'underline',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  card: {
    backgroundColor: colours.surface,
    borderRadius: radii.xl,
    overflow: 'hidden',
  },
});
