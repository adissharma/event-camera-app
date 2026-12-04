import { useEffect, useMemo, useRef, useState } from 'react';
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
import Svg, { Circle, Defs, Ellipse, Path, RadialGradient, Stop } from 'react-native-svg';

import { AppText } from '@/components/ui/text';
import { ChevronLeftIcon, ImageIcon } from '@/components/ui/icons';
import { SHIMMER_INK, ShimmerButton } from '@/components/ui/shimmer-button';
import { colours, fontFamilies, layout, spacing, useMotion } from '@/design';
import { copy } from '@/i18n';
import { EventStatStrip } from '@/features/celebrations/event-stat-strip';
import type { EventCountdown } from '@/features/celebrations/event-countdown';

/**
 * The end of an event: the album, laid out like a scrapbook page under
 * candlelight.
 *
 * The page warms up first, a low amber glow and the soft out-of-focus lights
 * of a party winding down. Then the event's photographs are tossed onto it
 * as prints, one after another, each landing with a little bounce at its own
 * angle, and strips of washi tape are laid across a few. The biggest lands
 * last, with a warm glow behind it. "That's a wrap!", the event's title and
 * its numbers, counting up, follow, and the prints drift a few pixels like
 * paper in a breeze. The scrapbook is dearengaged.com's.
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
 * Where each print lands (share of the screen; width at 1080; degrees), and
 * the tape that holds it, if any: where along its top edge (share of the
 * print's width), how wide (share of the print's width) and at what angle.
 * `toss` is the extra turn it lands out of.
 */
const PAGE = [
  { x: 0.24, y: 0.15, w: 300, r: -8, toss: -22, tape: { kind: 'sage', at: 0.5, w: 0.5, r: -6 } },
  { x: 0.76, y: 0.13, w: 290, r: 7, toss: 20, tape: { kind: 'pink', at: 0.55, w: 0.48, r: 5 } },
  { x: 0.1, y: 0.33, w: 250, r: 5, toss: -16 },
  { x: 0.9, y: 0.32, w: 250, r: -6, toss: 18 },
  { x: 0.33, y: 0.36, w: 260, r: 4, toss: -12, tape: { kind: 'cream', at: 0.3, w: 0.5, r: -12 } },
  { x: 0.68, y: 0.37, w: 260, r: -4, toss: 14 },
  { x: 0.5, y: 0.235, w: 360, r: -2, toss: 10, tape: { kind: 'pink', at: 0.5, w: 0.42, r: -3 } },
  { x: 0.08, y: 0.12, w: 220, r: -12, toss: -24 },
  { x: 0.93, y: 0.16, w: 210, r: 11, toss: 24 },
] as const;
/** The order the prints land in, which is also back to front: the big one last, on top. */
const LAND_ORDER = [7, 8, 0, 1, 2, 3, 4, 5, 6];
/** The big centre print, which gets the glow. */
const HERO = 6;

/** The gap between one print and the next, and when the page has warmed enough to start. */
const STAGGER_MS = 140;
const FIRST_MS = 350;
const TAPE_DELAY_MS = 420;
const TAPE_MS = 320;
const COUNT_MS = 1100;

/** The party's lights, out of focus: where (share of the screen), how big (at 1080) and how bright. */
const BOKEH = [
  { x: 0.12, y: 0.05, r: 70, a: 0.5 },
  { x: 0.34, y: 0.02, r: 46, a: 0.4 },
  { x: 0.58, y: 0.06, r: 90, a: 0.35 },
  { x: 0.86, y: 0.04, r: 54, a: 0.5 },
  { x: 0.95, y: 0.24, r: 40, a: 0.35 },
  { x: 0.04, y: 0.24, r: 58, a: 0.4 },
  { x: 0.22, y: 0.47, r: 36, a: 0.3 },
  { x: 0.8, y: 0.47, r: 48, a: 0.3 },
  { x: 0.1, y: 0.62, r: 64, a: 0.22 },
  { x: 0.9, y: 0.66, r: 72, a: 0.22 },
  { x: 0.5, y: 0.71, r: 40, a: 0.16 },
  { x: 0.3, y: 0.9, r: 80, a: 0.18 },
  { x: 0.72, y: 0.93, r: 60, a: 0.18 },
] as const;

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

  const still = reduceMotion ? 1 : 0;
  const warm = useRef(new Animated.Value(still)).current;
  const landed = useRef(slots.map(() => new Animated.Value(still))).current;
  const taped = useRef(slots.map(() => new Animated.Value(still))).current;
  const bloom = useRef(new Animated.Value(still)).current;
  const text = useRef(new Animated.Value(still)).current;
  const breeze = useRef(new Animated.Value(0)).current;
  const twinkleA = useRef(new Animated.Value(0)).current;
  const twinkleB = useRef(new Animated.Value(0)).current;
  const sharp = useRef(new Animated.Value(revealed ? 1 : 0)).current;
  const [counted, setCounted] = useState(reduceMotion ? 1 : 0);

  const lastLandsAt = FIRST_MS + (slots.length - 1) * STAGGER_MS;

  useEffect(() => {
    if (reduceMotion) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const tick = (style: Haptics.ImpactFeedbackStyle, at: number) => {
      if (Platform.OS !== 'web') timers.push(setTimeout(() => void Haptics.impactAsync(style), at));
    };

    const warmUp = Animated.timing(warm, {
      toValue: 1,
      duration: 1400,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });
    // Tossed on, one after another: a spring that overshoots a little, so each lands with a bounce.
    const tosses = slots.map((slot, index) => {
      const at = FIRST_MS + index * STAGGER_MS;
      tick(slot === HERO ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light, at + 260);
      return Animated.parallel([
        Animated.sequence([
          Animated.delay(at),
          Animated.spring(landed[index], {
            toValue: 1,
            friction: 6.5,
            tension: 55,
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.delay(at + TAPE_DELAY_MS),
          Animated.timing(taped[index], {
            toValue: 1,
            duration: TAPE_MS,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
        ]),
      ]);
    });
    // The last, biggest print lands into a warm glow.
    const glow = Animated.sequence([
      Animated.delay(lastLandsAt + 180),
      Animated.timing(bloom, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    const words = Animated.sequence([
      Animated.delay(lastLandsAt + 450),
      Animated.timing(text, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    const all = Animated.parallel([warmUp, ...tosses, glow, words]);
    all.start();

    // The numbers count up as they arrive.
    let frame = 0;
    const countFrom = Date.now() + lastLandsAt + 550;
    const step = () => {
      const u = Math.min(1, Math.max(0, (Date.now() - countFrom) / COUNT_MS));
      setCounted(1 - (1 - u) ** 3);
      if (u < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);

    // Then, for as long as it is open: the prints drift, the lights twinkle out of step.
    const loop = (value: Animated.Value, ms: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(value, { toValue: 1, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(value, { toValue: 0, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      );
    const loops = [loop(breeze, 5500), loop(twinkleA, 2600), loop(twinkleB, 3700)];
    loops.forEach((l) => l.start());

    return () => {
      all.stop();
      loops.forEach((l) => l.stop());
      timers.forEach(clearTimeout);
      cancelAnimationFrame(frame);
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
    transform: [{ translateY: text.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }],
  };
  const hero = PAGE[HERO];
  const heroShown = slots.includes(HERO);

  return (
    <View style={S.root}>
      {/* Dusk: plum into black, warmed by a low amber light as the page opens. */}
      <LinearGradient colors={['#2a0f2c', '#14081a', '#08040a']} locations={[0, 0.55, 1]} style={S.fill} />
      <Animated.View style={[S.fill, { opacity: warm }]} pointerEvents="none">
        <Svg width={W} height={H}>
          <Defs>
            <RadialGradient id="dusk" cx="50%" cy="26%" rx="75%" ry="40%">
              <Stop offset="0" stopColor="#ff9a5a" stopOpacity="0.32" />
              <Stop offset="0.55" stopColor="#c2456e" stopOpacity="0.12" />
              <Stop offset="1" stopColor="#c2456e" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Ellipse cx={W / 2} cy={H * 0.26} rx={W * 0.75} ry={H * 0.4} fill="url(#dusk)" />
        </Svg>
      </Animated.View>

      {/* The party's lights, out of focus. */}
      <Animated.View style={[S.fill, { opacity: warm }]} pointerEvents="none">
        {BOKEH.map((light, index) => (
          <Light
            key={index}
            light={light}
            twinkle={index % 2 ? twinkleA : twinkleB}
            breeze={breeze}
            W={W}
            H={H}
            k={k}
          />
        ))}
      </Animated.View>

      {/* The warm glow the last print lands into. */}
      {heroShown ? (
        <Animated.View
          pointerEvents="none"
          style={[
            S.bloom,
            {
              left: hero.x * W - hero.w * k * 1.3,
              top: hero.y * H - hero.w * k * 1.3,
              width: hero.w * k * 2.6,
              height: hero.w * k * 2.6,
              opacity: bloom.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, revealed ? 1 : 0.5, revealed ? 0.7 : 0.35] }),
              transform: [{ scale: bloom.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }],
            },
          ]}
        >
          <Svg width="100%" height="100%" viewBox="0 0 100 100">
            <Defs>
              <RadialGradient id="bloom" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor="#ffc38a" stopOpacity="0.55" />
                <Stop offset="0.5" stopColor="#ff8a7a" stopOpacity="0.18" />
                <Stop offset="1" stopColor="#ff8a7a" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Circle cx="50" cy="50" r="50" fill="url(#bloom)" />
          </Svg>
        </Animated.View>
      ) : null}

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
        <AppText variant="eyebrow" align="center" style={S.eyebrow}>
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
          <EventStatStrip
            photoCount={Math.round(photoCount * counted)}
            joinedCount={Math.round(joinedCount * counted)}
            countdown={countdown}
          />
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
   One out-of-focus light
   ──────────────────────────────────────────────────────────────── */

function Light({
  light,
  twinkle,
  breeze,
  W,
  H,
  k,
}: {
  light: (typeof BOKEH)[number];
  twinkle: Animated.Value;
  breeze: Animated.Value;
  W: number;
  H: number;
  k: number;
}) {
  const r = light.r * k;
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: light.x * W - r,
        top: light.y * H - r,
        width: r * 2,
        height: r * 2,
        opacity: twinkle.interpolate({ inputRange: [0, 1], outputRange: [light.a, light.a * 0.45] }),
        transform: [{ translateY: breeze.interpolate({ inputRange: [0, 1], outputRange: [0, -6] }) }],
      }}
    >
      <Svg width="100%" height="100%" viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id="light" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#ffd9a8" stopOpacity="0.9" />
            <Stop offset="0.6" stopColor="#ffb27a" stopOpacity="0.35" />
            <Stop offset="1" stopColor="#ff9a7a" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx="50" cy="50" r="50" fill="url(#light)" />
      </Svg>
    </Animated.View>
  );
}

/* ────────────────────────────────────────────────────────────────
   A print, tossed onto the page and taped down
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
  const cx = slot.x * W;
  const cy = slot.y * H;
  const drift = 3 + Math.abs(sway) * 2;
  // Tossed up from below the page, from a little nearer the middle than it lands.
  const fromX = (W / 2 - cx) * 0.35;
  const fromY = H - cy + h * 0.2;

  const style = {
    opacity: landed.interpolate({ inputRange: [0, 0.12], outputRange: [0, 1], extrapolate: 'clamp' }),
    transform: [
      {
        translateX: Animated.add(
          landed.interpolate({ inputRange: [0, 1], outputRange: [fromX, 0] }),
          breeze.interpolate({ inputRange: [0, 1], outputRange: [0, sway * 2] }),
        ),
      },
      {
        translateY: Animated.add(
          landed.interpolate({ inputRange: [0, 1], outputRange: [fromY, 0] }),
          breeze.interpolate({ inputRange: [0, 1], outputRange: [0, (sway || 1) * -drift] }),
        ),
      },
      { scale: landed.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) },
      {
        rotate: Animated.add(
          landed.interpolate({ inputRange: [0, 1], outputRange: [slot.toss, 0] }),
          breeze.interpolate({ inputRange: [0, 1], outputRange: [slot.r, slot.r + sway * 0.6] }),
        ).interpolate({ inputRange: [-360, 360], outputRange: ['-360deg', '360deg'] }),
      },
    ],
  };

  return (
    <Animated.View
      style={[S.print, { left: cx - w / 2 - pad, top: cy - h / 2 - pad, width: w + pad * 2, height: h + pad * 2, padding: pad }, style]}
    >
      <Image source={source} style={{ width: w, height: h }} resizeMode="cover" blurRadius={blurred ? 16 : 0} />
      {/* Not out yet: a soft wash over the blur, lifted when the photos are. */}
      <Animated.View
        style={[S.veil, { left: pad, top: pad, width: w, height: h, opacity: Animated.subtract(1, sharp) }]}
      />
      {'tape' in slot && slot.tape ? <Tape tape={slot.tape} printW={w + pad * 2} taped={taped} /> : null}
    </Animated.View>
  );
}

/** A strip of washi tape across the print's top edge, laid left to right. */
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
  root: { flex: 1, backgroundColor: '#08040a' },
  fill: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  bloom: { position: 'absolute' },
  print: {
    position: 'absolute',
    backgroundColor: '#f7f0e4',
    shadowColor: '#000000',
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  veil: { position: 'absolute', backgroundColor: 'rgba(247,240,228,0.35)' },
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
  // The eyebrow takes the candlelight; the rest stays the event page's own.
  eyebrow: { color: '#f3c9a4' },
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
