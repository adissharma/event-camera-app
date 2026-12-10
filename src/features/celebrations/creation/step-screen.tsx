import { useEffect, useState, type ReactNode } from 'react';
import { View, Alert, Pressable, ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import { useNavigation, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';

import { Screen } from '@/components/layout/screen';
import { ProgressThread } from '@/components/feedback/progress-thread';
import { Reveal } from '@/components/feedback/reveal';
import { Button } from '@/components/ui/button';
import { AppText } from '@/components/ui/text';
import { colours, easing, fitDisplayFace, layout, spacing, typography } from '@/design';
import { copy } from '@/i18n';
import { CREATION_STEPS, type CreationStep } from '../draft/types';
import { useCreationDraft } from '../draft/store';
import { validateStep } from '../draft/validation';
import { buildEditPatch } from './edit-patch';
import { useCreationFlowHost, useShortStep } from './flow-host';
import { STEP_INFO } from './step-info';
import { StepInfoSheet } from './step-info-sheet';
import { InfoIcon } from '@/components/ui/icons';
import { updateEventSettings, celebrationDetailKeys } from '@/services/celebration-detail';
import { celebrationKeys } from '@/services/celebrations';
import Svg, { Path } from 'react-native-svg';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
export interface CreationStepScreenProps {
  step: CreationStep;
  heading: string;
  headingAlign?: 'left' | 'center';
  supporting?: string;
  children: ReactNode;
  /** Route to advance to. Defaults to the next step in order. */
  nextHref?: string;
  nextLabel?: string;
  /** Edit-only route to advance to before saving the final edit step. */
  editNextHref?: string;
  /** Edit-only destination after a successful save. */
  editDismissTo?: string;
  /** Replaces the default Next button entirely (used by review). */
  action?: ReactNode;
  /** Optional control shown immediately above the standard save/next action. */
  secondaryAction?: ReactNode;
  /**
   * Set false when the step contains its own scrolling list.
   */
  scrollable?: boolean;
  /**
   * For a step that is not `scrollable`: whether its body scrolls when it is
   * taller than the space it has. Off for steps built around their own
   * vertical list (the date and time wheels), which fit regardless and cannot
   * sit inside another vertical scroller.
   */
  scrollOnOverflow?: boolean;
  /**
   * Floor for the heading's height, in lines.
   *
   * Headings wrap to whatever they need, so a one-line title leaves a taller
   * content area starting higher up — and anything centred in it lands
   * somewhere different from the same element on the next step. Consecutive
   * steps that share a visual (the photo collage) set this to the longest of
   * their headings, so the shared thing holds its position as the host moves
   * between them.
   */
  headingMinLines?: number;
  /** Custom save operation for edit mode. */
  onSave?: () => Promise<void>;
}

/**
 * Shared chrome for every creation step.
 *
 * Enforces the rules from `docs/form-patterns.md` in one place so no individual
 * step can quietly break them:
 *
 * - one decision per screen, with the heading stating that decision;
 * - the progress thread, continuous across steps;
 * - a sticky action outside the scroll view, so it never scrolls away and never
 *   lands under the keyboard;
 * - when the action is unavailable, the reason is announced AND displayed — a
 *   disabled Next with no explanation is a dead end.
 */
function BackChevronIcon({ size = 18, color = '#A1A1AA' }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 18l-6-6 6-6"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CreationStepScreen({
  step,
  heading,
  headingAlign = 'left',
  supporting,
  children,
  nextHref,
  nextLabel,
  editNextHref,
  editDismissTo,
  action,
  secondaryAction,
  scrollable = true,
  scrollOnOverflow = true,
  headingMinLines,
  onSave,
}: CreationStepScreenProps) {
  const router = useRouter();
  const navigation = useNavigation();
  const host = useCreationFlowHost();
  const queryClient = useQueryClient();
  const { draft } = useCreationDraft();
  const { width } = useWindowDimensions();
  const short = useShortStep();
  const headingFace = fitDisplayFace({ ...typography.displayLarge, ...(short ? SHORT_HEADING : null) });
  // Whether the body is taller than the space it has. Only then does it
  // scroll, so a step that fits keeps its gestures to itself.
  const [viewportHeight, setViewportHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const overflows = viewportHeight > 0 && contentHeight > viewportHeight + 1;
  const bodyOffset = useSharedValue(Math.min(width * 0.2, 76));

  useEffect(() => {
    bodyOffset.value = withTiming(0, { duration: 320, easing: easing.enter });
  }, [bodyOffset]);

  const bodyStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: bodyOffset.value }],
  }));

  const [saving, setSaving] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const info = STEP_INFO[step];

  const index = CREATION_STEPS.indexOf(step);
  const total = CREATION_STEPS.length;
  const blockingError = validateStep(step, draft);

  const resolvedNext =
    nextHref ?? (index < total - 1 ? `/create/${CREATION_STEPS[index + 1]}` : undefined);

  const isEditing = Boolean(draft.editCelebrationId);

  async function defaultSave() {
    if (!draft.editCelebrationId || !draft.editSessionId) return;
    await updateEventSettings(
      draft.editCelebrationId,
      draft.editSessionId,
      buildEditPatch(step, draft),
    );
  }

  const handlePress = async () => {
    if (isEditing) {
      // Editing an event's end date is intentionally a two-step sequence:
      // retain the creation journey's date and time wheels, but postpone the
      // write until the host has confirmed both values.
      if (editNextHref) {
        router.push(editNextHref as never);
        return;
      }

      // Reveal editing is deliberately a two-part decision: choose the host's
      // reveal first, then decide when guests follow. Keep both answers in
      // the draft and persist once from the guest step, so backing out of the
      // second screen cannot leave a half-updated event behind.
      if (step === 'reveal') {
        router.replace('/create/guest-reveal');
        return;
      }

      setSaving(true);
      try {
        if (onSave) {
          await onSave();
        } else {
          await defaultSave();
        }
        await queryClient.invalidateQueries({
          queryKey: celebrationDetailKeys.detail(draft.editCelebrationId!),
        });
        await queryClient.invalidateQueries({ queryKey: celebrationKeys.all });
        if (editDismissTo) {
          router.dismissTo(editDismissTo as never);
        } else {
          navigation.goBack();
        }
      } catch (e: any) {
        Alert.alert('Error', e.message || 'Failed to save changes.');
      } finally {
        setSaving(false);
      }
    } else if (host) {
      host.goNext();
    } else {
      if (resolvedNext) router.push(resolvedNext as never);
    }
  };

  // Laid out as a page by the web host on a desktop: the question, the reason
  // for it, and the control. Progress, Back and Continue belong to the page.
  if (host?.chrome === 'page') {
    const line = supporting ?? host.supporting;
    return (
      <View style={styles.page}>
        <View style={styles.pageHeading}>
          <AppText variant="displayLarge" align="center" accessibilityRole="header" style={styles.pageTitle}>
            {heading}
          </AppText>
          {line ? (
            <AppText variant="bodyLarge" tone="secondary" align="center">
              {line}
            </AppText>
          ) : null}
        </View>
        <View style={styles.pageBody}>{children}</View>
      </View>
    );
  }

  // Inside the overflow scroller the body grows from its content rather than
  // being squeezed to the viewport: squeezed, a centred step spills over its
  // own heading instead of giving the scroller anything to scroll.
  const fill = scrollable ? null : scrollOnOverflow ? { flexGrow: 1 } : { flex: 1 };

  const body = (
    <Animated.View
      style={[{ gap: short ? spacing.md : spacing.xl }, fill, bodyStyle]}
    >
      <Reveal
        index={0}
        style={{
          gap: short ? spacing.sm : spacing.md,
          maxWidth: layout.maxReadableWidth,
          alignSelf: headingAlign === 'center' ? 'center' : undefined,
        }}
      >
        <AppText
          variant="displayLarge"
          align={headingAlign}
          style={[
            short ? SHORT_HEADING : null,
            headingMinLines
              ? { minHeight: (headingFace.lineHeight ?? 41) * headingMinLines }
              : null,
          ]}
        >
          {heading}
        </AppText>
        {supporting ? (
          <AppText variant="bodyLarge" tone="secondary" align={headingAlign}>
            {supporting}
          </AppText>
        ) : null}
      </Reveal>

      <Reveal index={1} style={fill ?? undefined}>
        {children}
      </Reveal>
    </Animated.View>
  );

  return (
    <Screen
      scrollable={scrollable}
      contentStyle={scrollable ? undefined : { flex: 1 }}
      stickyActionSeparator={false}
      backgroundColor={host?.backgroundColor}
      stickyActionBackgroundColor={host?.backgroundColor}
      fixedHeader={
        <View style={[styles.fixedHeader, short ? styles.fixedHeaderShort : null]}>
          <View style={styles.headerRow}>
            <View style={styles.headerSide}>
              <Pressable
                onPress={() => (host ? host.goBack() : navigation.goBack())}
                style={styles.backBtn}
                accessibilityRole="button"
                accessibilityLabel="Go back"
              >
                <BackChevronIcon color={colours.brandPrimary} />
              </Pressable>
            </View>
            <View style={styles.progressCenter}>
              {!isEditing && <ProgressThread current={index + 1} total={total} />}
            </View>
            <View style={styles.headerSide}>
              {info ? (
                <Pressable
                  onPress={() => setInfoOpen(true)}
                  style={styles.backBtn}
                  hitSlop={4}
                  accessibilityRole="button"
                  accessibilityLabel={`About this step: ${info.title}`}
                >
                  <InfoIcon color={colours.brandPrimary} />
                </Pressable>
              ) : null}
            </View>
          </View>
          {info ? (
            <StepInfoSheet
              info={info}
              visible={infoOpen}
              onClose={() => setInfoOpen(false)}
              showChangeLater={!isEditing}
            />
          ) : null}
        </View>
      }
      stickyAction={
        action ?? (
          <View style={{ gap: spacing.sm }}>
            {secondaryAction}
            {/*
              No visible warning. The dimmed Next is the message — a caption
              appearing under the host's thumb as they spin a wheel reads as
              an error they have made rather than a step they have not
              finished. `disabledReason` still carries it to screen readers,
              which have no equivalent of "the button looks unavailable".
            */}
            <Button
              label={isEditing && !editNextHref ? 'Save' : (nextLabel ?? copy.common.next)}
              disabled={blockingError !== null}
              disabledReason={blockingError ?? undefined}
              loading={saving}
              haptic
              onPress={handlePress}
            />
          </View>
        )
      }
    >
      {scrollable || !scrollOnOverflow ? (
        <View style={[styles.bodyViewport, scrollable ? null : { flex: 1 }]}>{body}</View>
      ) : (
        // A step that lays itself out in the space left over still has to
        // survive having less of it than it was designed for: a short phone,
        // or the keyboard. It is centred while it fits and scrolls once it
        // does not, rather than clipping its heading or its control.
        <ScrollView
          style={[styles.bodyViewport, { flex: 1 }]}
          contentContainerStyle={{ flexGrow: 1 }}
          scrollEnabled={overflows}
          bounces={false}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onLayout={(event) => setViewportHeight(Math.round(event.nativeEvent.layout.height))}
          onContentSizeChange={(_, height) => setContentHeight(Math.round(height))}
        >
          {body}
        </ScrollView>
      )}
    </Screen>
  );
}

/**
 * The step heading on a short phone. Two lines of the full size take a fifth
 * of an iPhone SE before anything the step is about.
 */
const SHORT_HEADING = { fontSize: 30, lineHeight: 34 };

const styles = StyleSheet.create({
  page: {
    flex: 1,
    gap: spacing.xxl,
  },
  pageHeading: {
    alignItems: 'center',
    gap: spacing.md,
  },
  pageTitle: {
    fontSize: 40,
    lineHeight: 46,
  },
  pageBody: {
    flex: 1,
  },
  fixedHeader: {
    gap: spacing.xl,
    paddingBottom: spacing.xl,
  },
  fixedHeaderShort: {
    gap: spacing.md,
    paddingBottom: spacing.md,
  },
  bodyViewport: {
    width: '100%',
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  headerSide: {
    width: 44,
  },
  progressCenter: {
    flex: 1,
  },
  backBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colours.surfaceRaised,
  },
});
