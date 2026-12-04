import { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type ImageSourcePropType,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Svg, { Path } from 'react-native-svg';

import { AppText } from '@/components/ui/text';
import { ChevronLeftIcon, ImageIcon } from '@/components/ui/icons';
import { SHIMMER_INK, ShimmerButton } from '@/components/ui/shimmer-button';
import { colours, fontFamilies, layout, spacing, useMotion } from '@/design';
import { copy } from '@/i18n';
import { EventStatStrip } from '@/features/celebrations/event-stat-strip';
import type { EventCountdown } from '@/features/celebrations/event-countdown';

/**
 * The end of an event: the album, laid out like a scrapbook page.
 *
 * The event's photographs drop onto the page one after another as prints,
 * each at its own slight angle, and strips of washi tape are drawn across a
 * few of them to hold them down. Then "That's a wrap!", the event's title and
 * the stat strip the event page carries, and the way into the album. Once
 * down, the prints drift a few pixels, out of step, like paper in a breeze.
 * The same scrapbook as dearengaged.com, kept quiet on purpose.
 *
 * Before the reveal the prints land blurred, and the closing line says when
 * they will be ready. When the reveal lands while this is open, they sharpen
 * where they are.
 */

const TAPES = {
  pink: require('../../../../assets/images/scrapbook/tape-pink.webp'),
  cream: require('../../../../assets/images/scrapbook/tape-cream.webp'),
  sage: require('../../../../assets/images/scrapbook/tape-sage.webp'),
};
/** The tape images' own shape. */
const TAPE_RATIO = 96 / 360;

/** Laid out at 1080 wide and scaled to the screen. */
const BASE_W = 1080;
const MAX_PRINTS = 9;

/**
 * Where each print lands (share of the screen; width at 1080; degrees), back
 * to front, and the tape that holds it, if any: where along its top edge
 * (share of the print's width), how wide (share of the print's width) and at
 * what angle.
 */
const PAGE = [
  { x: 0.24, y: 0.15, w: 300, r: -8, tape: { kind: 'sage', at: 0.5, w: 0.5, r: -6 } },
  { x: 0.76, y: 0.13, w: 290, r: 7, tape: { kind: 'pink', at: 0.55, w: 0.48, r: 5 } },
  { x: 0.1, y: 0.33, w: 250, r: 5 },
  { x: 0.9, y: 0.32, w: 250, r: -6 },
  { x: 0.33, y: 0.36, w: 260, r: 4, tape: { kind: 'cream', at: 0.3, w: 0.5, r: -12 } },
  { x: 0.68, y: 0.37, w: 260, r: -4 },
  { x: 0.5, y: 0.235, w: 360, r: -2, tape: { kind: 'pink', at: 0.5, w: 0.42, r: -3 } },
  { x: 0.08, y: 0.12, w: 220, r: -12 },
  { x: 0.93, y: 0.16, w: 210, r: 11 },
] as const;
/** The order the prints land in: the big one last, on top. */
const LAND_ORDER = [7, 8, 0, 1, 2, 3, 4, 5, 6];

/** How long a print takes to settle, and the gap between one and the next. */
const DROP_MS = 650;
const STAGGER_MS = 110;
const TAPE_MS = 380;

export interface EventWrapUpProps {
  visible: boolean;
  /** Before the photos are out, or after. */
  state: 'awaiting_reveal' | 'revealed';
  eventName: string;
  photoCount: number;
  joinedCount: number;
  countdown: EventCountdown;
  /** Countdown copy for the awaiting state, e.g. "2h 14m". */
  countdownLabel: string;
  /** The host is keeping the photos private, so there is no reveal to wait for. */
  guestsNeverSeePhotos?: boolean;
  /** The event's first photographs. Up to nine are used. */
  thumbnails: ImageSourcePropType[];
  /** True while the post-countdown server confirmation is in flight. */
  confirming?: boolean;
  onDismiss: () => void;
  /** Revealed state only: close and open the album. */
  onViewPhotos: () => void;
}

export function EventWrapUp(props: EventWrapUpProps) {
  // Mounted only while showing, so every appearance lays the page out afresh.
  return (
    <Modal
      visible={props.visible}
      animationType="fade"
      transparent={false}
      statusBarTranslucent
      onRequestClose={props.onDismiss}
      presentationStyle="fullScreen"
    >
      {props.visible ? <ScrapbookPage {...props} /> : null}
    </Modal>
  );
}

/** The page on its own, for a screen that is already full-screen (the sample album's). */
export function ScrapbookPage({
  state,
  eventName,
  photoCount,
  joinedCount,
  countdown,
  countdownLabel,
  guestsNeverSeePhotos = false,
  thumbnails,
  confirming = false,
  onDismiss,
  onViewPhotos,
}: EventWrapUpProps) {
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { reduceMotion } = useMotion();
  const k = W / BASE_W;
  const revealed = state === 'revealed' && !guestsNeverSeePhotos;
  const prints = useMemo(() => thumbnails.slice(0, MAX_PRINTS), [thumbnails]);
  // A short roll fills the page from the front: the big centre print first.
  // Drawn in the order they land, so each print, and its tape, lies on the last.
  const slots = useMemo(() => LAND_ORDER.slice(-prints.length), [prints.length]);

  const landed = useRef(slots.map(() => new Animated.Value(reduceMotion ? 1 : 0))).current;
  const taped = useRef(slots.map(() => new Animated.Value(reduceMotion ? 1 : 0))).current;
  const text = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const breeze = useRef(new Animated.Value(0)).current;
  const sharp = useRef(new Animated.Value(revealed ? 1 : 0)).current;

  useEffect(() => {
    if (reduceMotion) return;
    const order = slots.map((_, index) => index);
    const drops = Animated.stagger(
      STAGGER_MS,
      order.map((index) =>
        Animated.sequence([
          Animated.timing(landed[index], {
            toValue: 1,
            duration: DROP_MS,
            easing: Easing.bezier(0.2, 0.8, 0.2, 1),
            useNativeDriver: true,
          }),
          Animated.timing(taped[index], {
            toValue: 1,
            duration: TAPE_MS,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
        ]),
      ),
    );
    const words = Animated.timing(text, {
      toValue: 1,
      duration: 600,
      delay: 150 + order.length * STAGGER_MS + DROP_MS * 0.6,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    const all = Animated.parallel([drops, words]);
    all.start();
    const settled =
      revealed && Platform.OS !== 'web'
        ? setTimeout(
            () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
            order.length * STAGGER_MS + DROP_MS,
          )
        : undefined;
    // Then the slow breeze: a few pixels, back and forth, for as long as it is open.
    const drift = Animated.loop(
      Animated.sequence([
        Animated.timing(breeze, { toValue: 1, duration: 5500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breeze, { toValue: 0, duration: 5500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    drift.start();
    return () => {
      all.stop();
      drift.stop();
      clearTimeout(settled);
    };
    // Laid out once per appearance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The reveal landing while this is open sharpens the prints in place.
  useEffect(() => {
    Animated.timing(sharp, { toValue: revealed ? 1 : 0, duration: 900, useNativeDriver: true }).start();
  }, [revealed, sharp]);

  const message = guestsNeverSeePhotos
    ? copy.create.guestsNeverSeeBody
    : revealed
      ? null
      : confirming
        ? 'Unlocking your photos…'
        : countdownLabel
          ? `Your photos are on their way. Ready in ${countdownLabel}.`
          : 'Your host will share the photos soon.';

  const textStyle = {
    opacity: text,
    transform: [{ translateY: text.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
  };

  return (
    <View style={S.root}>
      <LinearGradient colors={['#1d0d40', '#0f0722', '#07030f']} locations={[0, 0.5, 1]} style={S.fill} />

      <View style={S.fill} pointerEvents="none">
        {slots.map((slot, index) => (
          <Print
            key={slot}
            source={prints[index]}
            slot={PAGE[slot]}
            landed={landed[index]}
            taped={taped[index]}
            breeze={breeze}
            sharp={sharp}
            blurred={!revealed}
            sway={(slot % 3) - 1}
            W={W}
            H={H}
            k={k}
          />
        ))}
      </View>

      {/* That's a wrap, the event, and its numbers, as the event page sets them. */}
      <Animated.View
        style={[S.summary, { top: H * 0.52 }, textStyle]}
        pointerEvents="none"
        accessibilityLiveRegion="polite"
      >
        <AppText variant="eyebrow" tone="secondary" align="center">
          That’s a wrap!
        </AppText>
        <AppText style={S.title} align="center" numberOfLines={3}>
          {eventName}
        </AppText>
        {guestsNeverSeePhotos ? (
          <AppText variant="titleMedium" align="center" style={S.thanks}>
            {copy.create.guestsNeverSeeTitle}
          </AppText>
        ) : (
          <EventStatStrip photoCount={photoCount} joinedCount={joinedCount} countdown={countdown} />
        )}
        {message ? (
          <AppText variant="body" tone="secondary" align="center" style={S.message}>
            {message}
          </AppText>
        ) : null}
      </Animated.View>

      <Animated.View style={[S.actions, { top: H * 0.835 - 40 }, textStyle]} pointerEvents="box-none">
        <ShimmerButton
          label={revealed ? 'Open the album' : 'Back to event'}
          // Not the button's default plus, which is for creating an event.
          icon={
            revealed ? (
              <ImageIcon size={20} color={SHIMMER_INK} />
            ) : (
              <ChevronLeftIcon size={20} color={SHIMMER_INK} />
            )
          }
          onPress={revealed ? onViewPhotos : onDismiss}
        />
      </Animated.View>

      <Pressable
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel="Close"
        hitSlop={12}
        style={({ pressed }) => [S.close, { top: insets.top + spacing.sm }, pressed && S.pressed]}
      >
        <Svg width={18} height={18} viewBox="0 0 24 24">
          <Path d="M6 6l12 12M18 6L6 18" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" />
        </Svg>
      </Pressable>
    </View>
  );
}

/* ────────────────────────────────────────────────────────────────
   A print, dropping onto the page and taped down
   ──────────────────────────────────────────────────────────────── */

function Print({
  source,
  slot,
  landed,
  taped,
  breeze,
  sharp,
  blurred,
  sway,
  W,
  H,
  k,
}: {
  source: ImageSourcePropType;
  slot: (typeof PAGE)[number];
  landed: Animated.Value;
  taped: Animated.Value;
  breeze: Animated.Value;
  sharp: Animated.Value;
  blurred: boolean;
  /** -1, 0 or 1: which way this one drifts, so neighbours never move together. */
  sway: number;
  W: number;
  H: number;
  k: number;
}) {
  const w = slot.w * k;
  const h = (w * 4) / 3;
  const pad = w * 0.05;
  const left = slot.x * W - w / 2 - pad;
  const top = slot.y * H - h / 2 - pad;
  const drift = 3 + Math.abs(sway) * 2;

  const style = {
    opacity: landed.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 1, 1] }),
    transform: [
      // Settling from a touch above and a touch larger, as on dearengaged.com.
      {
        translateY: Animated.add(
          landed.interpolate({ inputRange: [0, 1], outputRange: [-28 * k, 0] }),
          breeze.interpolate({ inputRange: [0, 1], outputRange: [0, (sway || 1) * -drift] }),
        ),
      },
      { translateX: breeze.interpolate({ inputRange: [0, 1], outputRange: [0, sway * 2] }) },
      { scale: landed.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1] }) },
      {
        rotate: breeze.interpolate({
          inputRange: [0, 1],
          outputRange: [`${slot.r}deg`, `${slot.r + sway * 0.6}deg`],
        }),
      },
    ],
  };

  return (
    <Animated.View style={[S.print, { left, top, width: w + pad * 2, height: h + pad * 2, padding: pad }, style]}>
      <Image source={source} style={{ width: w, height: h }} resizeMode="cover" blurRadius={blurred ? 16 : 0} />
      {/* Not out yet: a soft wash over the blur, lifted when the photos are. */}
      <Animated.View
        style={[S.veil, { left: pad, top: pad, width: w, height: h, opacity: Animated.subtract(1, sharp) }]}
      />
      {'tape' in slot && slot.tape ? <Tape tape={slot.tape} printW={w + pad * 2} taped={taped} /> : null}
    </Animated.View>
  );
}

/** A strip of washi tape across the print's top edge, drawn on left to right. */
function Tape({
  tape,
  printW,
  taped,
}: {
  tape: { kind: keyof typeof TAPES; at: number; w: number; r: number };
  printW: number;
  taped: Animated.Value;
}) {
  const w = printW * tape.w;
  const h = w * TAPE_RATIO;
  // A mask that slides open over a strip that stays put: the tape is laid,
  // not slid in.
  const mask = taped.interpolate({ inputRange: [0, 1], outputRange: [-w, 0] });
  const strip = taped.interpolate({ inputRange: [0, 1], outputRange: [w, 0] });
  return (
    <View
      style={[
        S.tape,
        { left: printW * tape.at - w / 2, top: -h * 0.45, width: w, height: h, transform: [{ rotate: `${tape.r}deg` }] },
      ]}
    >
      <Animated.View style={[S.tapeMask, { transform: [{ translateX: mask }] }]}>
        <Animated.Image
          source={TAPES[tape.kind]}
          style={{ width: w, height: h, opacity: 0.92, transform: [{ translateX: strip }] }}
          resizeMode="stretch"
        />
      </Animated.View>
    </View>
  );
}

const S = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#07030f' },
  fill: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  print: {
    position: 'absolute',
    backgroundColor: '#f6f1e7',
    shadowColor: '#000000',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  veil: { position: 'absolute', backgroundColor: 'rgba(246,241,231,0.35)' },
  tape: { position: 'absolute', overflow: 'hidden' },
  tapeMask: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  summary: {
    position: 'absolute',
    left: 0,
    right: 0,
    paddingHorizontal: layout.gutter + spacing.xs,
    alignItems: 'center',
    gap: spacing.sm,
  },
  title: {
    color: colours.textPrimary,
    fontFamily: fontFamilies.display,
    fontSize: 38,
    lineHeight: 44,
  },
  thanks: { color: colours.textPrimary, marginTop: spacing.xs },
  message: { marginTop: spacing.sm, maxWidth: 320 },
  actions: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  close: {
    position: 'absolute',
    right: spacing.base,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  pressed: { opacity: 0.6 },
});
