import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';

import { AppText } from '@/components/ui/text';
import { colours, fontFamilies, layout, radii, spacing } from '@/design';
import { leaveEvent, loadStoredGuestSessionByCelebrationId } from '@/services/guest-session';
import { searchGuestSeating, seatingKeys } from '@/services/seating';

export interface EventInfoSheetProps {
  visible: boolean;
  celebrationId: string;
  onClose: () => void;
  /** Called once the event is forgotten on this device, with its event code. */
  onLeft: (eventCode: string | null) => void;
}

/**
 * A guest's own corner of the event: where they are sitting, and the way out.
 *
 * Leaving only forgets the event on this device. The guest's photos, and the
 * host's count of everyone who joined, are untouched; joining again from the
 * same device picks up the same guest rather than adding one.
 */
export function EventInfoSheet({
  visible,
  celebrationId,
  onClose,
  onLeft,
}: EventInfoSheetProps) {
  const insets = useSafeAreaInsets();
  const [name, setName] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setConfirming(false);
    let active = true;
    void loadStoredGuestSessionByCelebrationId(celebrationId).then((found) => {
      if (active) setName(found?.session.displayName?.trim() || null);
    });
    return () => {
      active = false;
    };
  }, [visible, celebrationId]);

  // The same empty search the event page makes for its seat tile: whether
  // there is a plan at all.
  const overview = useQuery({
    queryKey: seatingKeys.guestSearch(celebrationId, ''),
    queryFn: () => searchGuestSeating(celebrationId, ''),
    enabled: visible,
    staleTime: 60_000,
  });
  const hasSeating = Boolean(overview.data?.hasPlan || overview.data?.floorplanPath);

  const lookupName = name ?? '';
  const seatQuery = useQuery({
    queryKey: seatingKeys.guestSearch(celebrationId, lookupName.toLocaleLowerCase()),
    queryFn: () => searchGuestSeating(celebrationId, lookupName),
    enabled: visible && hasSeating && lookupName.length >= 2,
    staleTime: 60_000,
  });
  const seat = seatQuery.data?.matches.find(
    (guest) => guest.name.toLocaleLowerCase() === lookupName.toLocaleLowerCase(),
  )?.seat;

  // Asked inside the sheet rather than in a system alert, which iOS can fail
  // to show over a sheet that is already presented.
  function askToLeave() {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setConfirming(true);
  }

  async function leave() {
    if (leaving) return;
    setLeaving(true);
    try {
      const eventCode = await leaveEvent(celebrationId);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onLeft(eventCode);
    } finally {
      setLeaving(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={S.backdrop}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close"
      />
      <View style={[S.sheet, { paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.sm }]}>
        <View style={S.handle} />

        {seat ? (
          <View style={S.seatRow} accessible accessibilityLabel={`Seated at ${seat}`}>
            <AppText variant="eyebrow" style={S.seatLabel}>Seated at</AppText>
            <AppText numberOfLines={2} style={S.seat}>{seat}</AppText>
          </View>
        ) : null}

        {confirming ? (
          <Animated.View entering={FadeIn.duration(180)} style={S.confirm}>
            <View style={S.confirmText}>
              <AppText variant="labelLarge">Leave this event?</AppText>
              <AppText variant="caption" tone="secondary">
                Your photos stay in the album. To come back, join again from the invite link.
              </AppText>
            </View>
            <View style={S.confirmActions}>
              <Pressable
                onPress={() => setConfirming(false)}
                disabled={leaving}
                accessibilityRole="button"
                style={({ pressed }) => [S.choice, S.cancel, pressed && S.choicePressed]}
              >
                <AppText variant="label" style={S.cancelText}>Stay</AppText>
              </Pressable>
              <Pressable
                onPress={() => void leave()}
                disabled={leaving}
                accessibilityRole="button"
                accessibilityLabel="Leave event"
                style={({ pressed }) => [S.choice, S.leaveButton, pressed && S.choicePressed]}
              >
                {leaving ? (
                  <ActivityIndicator size="small" color={colours.background} />
                ) : (
                  <AppText variant="label" style={S.leaveButtonText}>Leave</AppText>
                )}
              </Pressable>
            </View>
          </Animated.View>
        ) : (
          <Pressable
            onPress={askToLeave}
            accessibilityRole="button"
            accessibilityLabel="Leave event"
            style={({ pressed }) => [S.leaveRow, pressed && S.rowPressed]}
          >
            <AppText variant="labelLarge" style={S.leave}>Leave event</AppText>
            <AppText variant="caption" tone="secondary">
              Your photos stay in the album.
            </AppText>
          </Pressable>
        )}
      </View>
    </Modal>
  );
}

const S = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    backgroundColor: colours.background,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingHorizontal: layout.gutter,
    paddingTop: spacing.sm,
    gap: spacing.base,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colours.borderStrong,
    marginBottom: spacing.sm,
  },
  seatRow: {
    gap: spacing.xs,
    padding: spacing.base,
    borderRadius: radii.xl,
    backgroundColor: colours.surface,
  },
  rowPressed: { backgroundColor: colours.surfaceRaised },
  seatLabel: { color: colours.textSecondary, letterSpacing: 2.4 },
  seat: {
    fontFamily: fontFamilies.display,
    fontSize: 26,
    lineHeight: 32,
    color: colours.textPrimary,
  },
  leaveRow: {
    gap: 2,
    padding: spacing.base,
    borderRadius: radii.xl,
    backgroundColor: colours.surface,
  },
  leave: { color: colours.error },
  confirm: {
    gap: spacing.base,
    padding: spacing.base,
    borderRadius: radii.xl,
    backgroundColor: colours.surface,
  },
  confirmText: { gap: 2 },
  confirmActions: { flexDirection: 'row', gap: spacing.sm },
  choice: {
    flex: 1,
    height: 44,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choicePressed: { opacity: 0.8 },
  cancel: { backgroundColor: colours.surfaceRaised },
  cancelText: { color: colours.textPrimary },
  leaveButton: { backgroundColor: colours.error },
  leaveButtonText: { color: colours.background, fontFamily: fontFamilies.textSemiBold },
});
