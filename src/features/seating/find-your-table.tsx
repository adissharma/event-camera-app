import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';

import { CameraSparkleIcon } from '@/components/ui/icons';
import { SHIMMER_INK, ShimmerButton } from '@/components/ui/shimmer-button';
import { AppText } from '@/components/ui/text';
import { SIGNATURE_TINT, colours, layout, radii, spacing } from '@/design';
import { useFloorplanUrl } from '@/features/seating/floorplan-file';
import { FloorplanViewer } from '@/features/seating/floorplan-viewer';
import { SeatViewToggle, type SeatView } from '@/features/seating/seat-view-toggle';
import {
  GuestDirectory,
  GuestMatchRow,
  JoinPill,
  PlaceCard,
  SeatChip,
  SeatSearchField,
  TableIllustration,
} from '@/features/seating/seating-ui';
import {
  listSeatingByCode,
  searchSeatingByCode,
  seatingKeys,
  type SeatingGuest,
} from '@/services/seating';

const MIN_QUERY_LENGTH = 2;
const SEARCH_DEBOUNCE_MS = 200;
const NAME_MAX_LENGTH = 50;

function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export interface FindYourTableProps {
  visible: boolean;
  eventCode: string;
  /** The event's name, set above the title so the sheet belongs to this event. */
  eventTitle?: string | null;
  /** Small accents: the highlighted letters, the initials. The app's orchid by default. */
  accent?: string | null;
  /** The host's floor plan, which a guest can switch to once they find themselves. */
  floorplanPath?: string | null;
  /** Whatever the guest had already typed, so opening the sheet loses nothing. */
  initialQuery?: string;
  isJoining?: boolean;
  error?: string | null;
  onClose: () => void;
  /** Joins under this name — the plan's spelling when they picked themselves. */
  onJoin: (name: string) => void;
}

/**
 * The join screen's name field, when the host has a seating plan.
 *
 * The results show names only, each with a "Join": the seat is kept for the
 * card that follows, which carries the button that actually joins. Not being
 * on the plan is never a dead end; the guest joins under the name they typed.
 */
export function FindYourTable({
  visible,
  eventCode,
  eventTitle,
  accent: providedAccent,
  floorplanPath = null,
  initialQuery = '',
  isJoining = false,
  error,
  onClose,
  onJoin,
}: FindYourTableProps) {
  const insets = useSafeAreaInsets();
  const accent = providedAccent ?? SIGNATURE_TINT;
  const [query, setQuery] = useState(initialQuery);
  const [browsing, setBrowsing] = useState(false);
  const [selected, setSelected] = useState<SeatingGuest | null>(null);
  const [view, setView] = useState<SeatView>('seat');
  const floorplanUrl = useFloorplanUrl(floorplanPath);

  useEffect(() => {
    if (!visible) return;
    setQuery(initialQuery);
    setBrowsing(false);
    setSelected(null);
    setView('seat');
  }, [visible, initialQuery]);

  const trimmed = query.trim();
  const debounced = useDebounced(trimmed, SEARCH_DEBOUNCE_MS);
  const canSearch = debounced.length >= MIN_QUERY_LENGTH;

  const { data, isFetching } = useQuery({
    queryKey: seatingKeys.codeSearch(eventCode, debounced.toLocaleLowerCase()),
    queryFn: () => searchSeatingByCode(eventCode, debounced),
    enabled: visible && canSearch && !browsing,
    placeholderData: keepPreviousData,
  });

  const list = useQuery({
    queryKey: seatingKeys.codeList(eventCode),
    queryFn: () => listSeatingByCode(eventCode),
    enabled: visible && browsing,
    staleTime: 60_000,
    retry: 1,
  });

  const matches = canSearch && trimmed.length >= MIN_QUERY_LENGTH ? data?.matches ?? [] : [];
  const settled = canSearch && !isFetching && debounced === trimmed;
  const nobodyFound = settled && matches.length === 0;

  function choose(guest: SeatingGuest) {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    Keyboard.dismiss();
    setView('seat');
    setSelected(guest);
  }

  function onChangeQuery(next: string) {
    setQuery(next);
    if (browsing) setBrowsing(false);
  }

  function openList() {
    Keyboard.dismiss();
    void Haptics.selectionAsync().catch(() => {});
    // The field would otherwise read as a filter on the list.
    setQuery('');
    setBrowsing(true);
  }

  const joinPill = () => <JoinPill />;
  const joinLabel = (guest: SeatingGuest) => `${guest.name}, join`;
  const bottomPadding = Math.max(insets.bottom, spacing.lg);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      // Full screen with no close: the guest's name is what gets them in, so
      // the sheet stays until they give it. Android's back button still works.
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={S.root}>
      <KeyboardAvoidingView style={S.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ height: insets.top + spacing.base }} />

        {selected ? (
          <View style={[S.body, { paddingBottom: bottomPadding }]}>
            {floorplanPath ? <SeatViewToggle value={view} onChange={setView} /> : null}

            {floorplanPath && view === 'plan' ? (
              <Animated.View entering={FadeIn.duration(200)} style={S.flex}>
                <FloorplanViewer uri={floorplanUrl} style={S.flex} hint="Double-tap or pinch to zoom">
                  {selected.seat ? <SeatChip seat={selected.seat} accent={accent} /> : null}
                </FloorplanViewer>
              </Animated.View>
            ) : (
              <View style={S.cardStage}>
                <PlaceCard key={selected.name} guest={selected} onDismiss={() => setSelected(null)} />
              </View>
            )}

            <View style={S.bodyActions}>
              {error ? (
                <AppText variant="caption" tone="error" align="center" accessibilityLiveRegion="polite">
                  {error}
                </AppText>
              ) : null}
              <JoinButton
                label="Join the event"
                loading={isJoining}
                onPress={() => onJoin(selected.name)}
              />
            </View>
          </View>
        ) : (
        <>
        <View style={S.searchWrap}>
          <SeatSearchField
            value={query}
            onChangeText={onChangeQuery}
            accent={accent}
            placeholder="Start typing your name"
            accessibilityLabel="Your name"
            autoFocus
            autoCapitalize="words"
            autoCorrect={false}
            autoComplete="name"
            textContentType="name"
            returnKeyType="search"
            maxLength={NAME_MAX_LENGTH}
          />
        </View>

        <ScrollView
          style={S.flex}
          contentContainerStyle={[S.results, { paddingBottom: bottomPadding }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {error ? (
            <AppText variant="caption" tone="error" align="center" accessibilityLiveRegion="polite">
              {error}
            </AppText>
          ) : null}

          {browsing ? (
            list.data ? (
              <Animated.View entering={FadeIn.duration(200)} style={S.listWrap}>
                <View style={S.listHead}>
                  <AppText variant="bodySmall" tone="secondary">
                    Tap your name to join.
                  </AppText>
                  <Pressable onPress={() => setBrowsing(false)} hitSlop={8} accessibilityRole="button">
                    <AppText variant="bodySmall" style={S.link}>Back to search</AppText>
                  </Pressable>
                </View>
                <GuestDirectory
                  guests={list.data.guests}
                  accent={accent}
                  onPress={choose}
                  trailing={joinPill}
                  rowLabel={joinLabel}
                />
              </Animated.View>
            ) : list.isError ? (
              <View style={S.welcome}>
                <AppText variant="bodySmall" tone="secondary" align="center">
                  We couldn’t load the guest list.
                </AppText>
                <Pressable onPress={() => void list.refetch()} hitSlop={8} accessibilityRole="button">
                  <AppText variant="bodySmall" style={S.link}>Try again</AppText>
                </Pressable>
              </View>
            ) : (
              <ActivityIndicator color={colours.textSecondary} style={S.spinner} />
            )
          ) : (
            <>
              {trimmed.length < MIN_QUERY_LENGTH ? (
                <View style={S.empty}>
                  <TableIllustration accent={accent} />
                  <AppText variant="body" tone="secondary" align="center" style={S.emptyText}>
                    Type your name to find your place, then join to see where you’re sitting.
                  </AppText>
                </View>
              ) : null}

              {matches.length > 0 ? (
                <View style={S.card}>
                  {matches.map((guest, position) => (
                    <GuestMatchRow
                      key={`${guest.name}-${guest.seat}`}
                      guest={guest}
                      query={trimmed}
                      index={position}
                      accent={accent}
                      onPress={() => choose(guest)}
                      trailing={joinPill()}
                      accessibilityLabel={joinLabel(guest)}
                    />
                  ))}
                </View>
              ) : null}

              {isFetching && matches.length === 0 && trimmed.length >= MIN_QUERY_LENGTH ? (
                <ActivityIndicator color={colours.textSecondary} style={S.spinner} />
              ) : null}

              {nobodyFound ? (
                <Animated.View entering={FadeInDown.duration(240)} style={S.welcome}>
                  <AppText variant="titleLarge" align="center">No worries, come on in.</AppText>
                  <AppText variant="bodySmall" tone="secondary" align="center">
                    We couldn’t find “{trimmed}” on the seating plan. Your host can point you to your table.
                  </AppText>
                </Animated.View>
              ) : null}

              {trimmed.length > 0 && (nobodyFound || matches.length > 0) ? (
                <View style={S.actions}>
                  {nobodyFound ? (
                    <>
                      <JoinButton
                        label={`Join as ${trimmed}`}
                        loading={isJoining}
                        onPress={() => onJoin(trimmed)}
                      />
                      <Pressable
                        onPress={openList}
                        accessibilityRole="button"
                        hitSlop={8}
                        style={({ pressed }) => [S.notListed, pressed && S.pressed]}
                      >
                        <AppText variant="bodySmall" tone="secondary" align="center">
                          Or <AppText variant="bodySmall" style={S.link}>browse the guest list</AppText>
                        </AppText>
                      </Pressable>
                    </>
                  ) : (
                    <View style={S.notListedBlock}>
                      <AppText variant="bodySmall" tone="secondary" align="center">
                        Not on the list?
                      </AppText>
                      <View style={S.choices}>
                        <Pressable
                          onPress={() => onJoin(trimmed)}
                          disabled={isJoining}
                          accessibilityRole="button"
                          accessibilityLabel={`Join as ${trimmed}`}
                          style={({ pressed }) => [S.choice, pressed && S.choicePressed]}
                        >
                          <AppText variant="label" numberOfLines={1} style={S.choiceText}>
                            Join as {trimmed}
                          </AppText>
                        </Pressable>
                        <Pressable
                          onPress={openList}
                          accessibilityRole="button"
                          style={({ pressed }) => [S.choice, pressed && S.choicePressed]}
                        >
                          <AppText variant="label" numberOfLines={1} style={S.choiceText}>
                            Browse the guest list
                          </AppText>
                        </Pressable>
                      </View>
                    </View>
                  )}
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
        </>
        )}
      </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** The app's white button with the turning violet-to-pink rim. */
function JoinButton({
  label,
  loading,
  onPress,
}: {
  label: string;
  loading: boolean;
  onPress: () => void;
}) {
  return (
    <ShimmerButton
      label={label}
      fullWidth
      loading={loading}
      icon={<CameraSparkleIcon size={22} color={SHIMMER_INK} />}
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress();
      }}
    />
  );
}

const S = StyleSheet.create({
  root: { flex: 1, backgroundColor: colours.background },
  flex: { flex: 1 },
  pressed: { opacity: 0.8 },
  searchWrap: { paddingHorizontal: layout.gutter, paddingBottom: spacing.base },
  results: { paddingHorizontal: layout.gutter, gap: spacing.base },
  empty: { alignItems: 'center', gap: spacing.lg, paddingTop: spacing.xxl, paddingHorizontal: spacing.xl },
  emptyText: { maxWidth: 280 },
  spinner: { marginTop: spacing.lg },
  card: {
    backgroundColor: colours.surface,
    borderRadius: radii.xl,
    overflow: 'hidden',
  },
  welcome: { gap: spacing.sm, alignItems: 'center', paddingHorizontal: spacing.base, paddingTop: spacing.xl },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
  notListed: { paddingVertical: spacing.sm },
  notListedBlock: { gap: spacing.md, alignItems: 'center', paddingTop: spacing.sm },
  choices: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm },
  choice: {
    maxWidth: '100%',
    paddingHorizontal: spacing.base,
    height: 40,
    justifyContent: 'center',
    borderRadius: radii.pill,
    borderWidth: layout.hairline,
    borderColor: colours.borderStrong,
    backgroundColor: colours.surface,
  },
  choicePressed: { backgroundColor: colours.surfaceRaised },
  choiceText: { color: colours.textPrimary },
  link: { color: colours.textPrimary, textDecorationLine: 'underline' },
  listWrap: { gap: spacing.base },
  body: { flex: 1, paddingHorizontal: layout.gutter, gap: spacing.lg },
  cardStage: { flex: 1, justifyContent: 'center', paddingBottom: spacing.xl },
  bodyActions: { gap: spacing.sm },
  listHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.xs,
  },
});
