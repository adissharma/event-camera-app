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
 * The end of an event: the album, laid out like a scrapbook page under the
 * lights of a party winding down.
 *
 * It builds. The page starts dark, with only a string of little LED lights
 * glowing. The first print fades in where it lies, out of focus, and racks
 * slowly into focus, with a soft flash of light as it snaps sharp; the next
 * come a little quicker, then quicker again, and with each one the room
 * warms and the lights come up. After a beat the biggest lands
 * last, on top, into a warm glow. Then "That's a wrap!", the event's title
 * and its numbers, counting up. Once down, the prints drift a few pixels,
 * like paper in a breeze, and the lights go on glowing in and out.
 *
 * Before the reveal the prints land blurred, and the closing line says when
 * they will be ready. When the reveal lands while this is open, they sharpen
 * where they are.
 */

/** Laid out at 1080 wide and scaled to the screen. */
const BASE_W = 1080;
const MAX_PRINTS = 9;

/**
 * Where each print lies (share of the screen; width at 1080; degrees).
 */
const PAGE = [
  { x: 0.24, y: 0.15, w: 300, r: -8 },
  { x: 0.76, y: 0.13, w: 290, r: 7 },
  { x: 0.1, y: 0.33, w: 250, r: 5 },
  { x: 0.9, y: 0.32, w: 250, r: -6 },
  { x: 0.33, y: 0.36, w: 260, r: 4 },
  { x: 0.68, y: 0.37, w: 260, r: -4 },
  { x: 0.5, y: 0.235, w: 360, r: -2 },
  { x: 0.08, y: 0.12, w: 220, r: -12 },
  { x: 0.93, y: 0.16, w: 210, r: 11 },
] as const;
/** The order the prints land in, which is also back to front: the big one last, on top. */
const LAND_ORDER = [7, 8, 0, 1, 2, 3, 4, 5, 6];
/** The big centre print, which lands last into the glow. */
const HERO = 6;

/**
 * The build: the gap between one print snapping sharp and the next, long at
 * first and shorter each time, then a held beat before the last. Rolls
 * shorter than nine take the tail of it, so they still accelerate into the
 * finish.
 */
const GAPS_MS = [520, 400, 320, 260, 210, 180, 160, 140];
const HERO_BEAT_MS = 260;
const FIRST_MS = 900;
/** How long one print takes to come into focus: the early ones slower, the last slowest. */
const FOCUS_SLOW_MS = 1250;
const FOCUS_FAST_MS = 850;
const FOCUS_HERO_MS = 1400;
/** How far through its focus a print is when it snaps sharp. */
const SHARP_AT = 0.75;
const COUNT_MS = 1100;

/**
 * The party's lights: a few large, soft, out-of-focus glows, and a string of
 * little LED points, each glowing up and down on its own. Where (share of the screen),
 * how big (radius at 1080) and how bright.
 */
const GLOWS = [
  { x: 0.14, y: 0.06, r: 80, a: 0.32 },
  { x: 0.92, y: 0.3, r: 70, a: 0.24 },
  { x: 0.06, y: 0.55, r: 76, a: 0.2 },
  { x: 0.86, y: 0.8, r: 90, a: 0.16 },
] as const;
const LEDS = (() => {
  // Two loose strings sagging across the page, and a few strays: seeded, so
  // every appearance hangs them the same.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const string = (y0: number, sag: number, n: number) =>
    Array.from({ length: n }, (_, i) => {
      const u = (i + 0.5) / n;
      return {
        x: u + (rand() - 0.5) * 0.02,
        y: y0 + sag * 4 * u * (1 - u) + (rand() - 0.5) * 0.008,
        r: 14 + rand() * 12,
        a: 0.55 + rand() * 0.4,
      };
    });
  return [
    ...string(0.46, 0.05, 7),
    ...Array.from({ length: 3 }, () => ({ x: rand(), y: 0.62 + rand() * 0.34, r: 12 + rand() * 10, a: 0.35 + rand() * 0.3 })),
  ];
})();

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
  // Drawn in the order they land, so each print lies on the last.
  const slots = useMemo(() => LAND_ORDER.slice(-prints.length), [prints.length]);

  // When each print snaps sharp: the gaps tighten as the roll goes, with a beat before the last.
  const landsAt = useMemo(() => {
    const gaps = GAPS_MS.slice(-(slots.length - 1));
    let at = FIRST_MS;
    return slots.map((slot, index) => {
      if (index > 0) at += gaps[index - 1] + (slot === HERO ? HERO_BEAT_MS : 0);
      return at;
    });
  }, [slots]);
  const lastLandsAt = landsAt[landsAt.length - 1] ?? FIRST_MS;

  const still = reduceMotion ? 1 : 0;
  /** How far the room has warmed: rises a step with every print. */
  const warm = useRef(new Animated.Value(still)).current;
  const landed = useRef(slots.map(() => new Animated.Value(still))).current;
  const bloom = useRef(new Animated.Value(still)).current;
  const text = useRef(new Animated.Value(still)).current;
  const breeze = useRef(new Animated.Value(0)).current;
  const sharp = useRef(new Animated.Value(revealed ? 1 : 0)).current;
  const [counted, setCounted] = useState(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const tap = (style: Haptics.ImpactFeedbackStyle, at: number) => {
      if (Platform.OS !== 'web') timers.push(setTimeout(() => void Haptics.impactAsync(style), at));
    };

    // The room starts barely lit and comes up a step as each print comes sharp.
    const room = Animated.sequence([
      Animated.timing(warm, { toValue: 0.25, duration: FIRST_MS, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ...landsAt.map((at, index) =>
        Animated.timing(warm, {
          toValue: 0.25 + 0.75 * ((index + 1) / landsAt.length),
          duration: Math.max(120, (landsAt[index + 1] ?? at + 600) - at),
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ),
    ]);

    // Each print fades in where it lies, out of focus, and racks into focus,
    // the early ones slowly, the later ones quicker, the last slowest of all.
    const glides = slots.map((slot, index) => {
      const share = slots.length > 1 ? index / (slots.length - 1) : 1;
      const duration =
        slot === HERO ? FOCUS_HERO_MS : FOCUS_SLOW_MS + (FOCUS_FAST_MS - FOCUS_SLOW_MS) * share;
      const start = Math.max(0, landsAt[index] - duration * SHARP_AT);
      tap(slot === HERO ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light, landsAt[index]);
      return Animated.sequence([
        Animated.delay(start),
        Animated.timing(landed[index], {
          toValue: 1,
          duration,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
      ]);
    });

    const glow = Animated.sequence([
      Animated.delay(lastLandsAt - 150),
      Animated.timing(bloom, { toValue: 1, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    const words = Animated.sequence([
      Animated.delay(lastLandsAt + 450),
      Animated.timing(text, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    const all = Animated.parallel([room, ...glides, glow, words]);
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

    // Then, for as long as it is open, the prints drift.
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
  // The lights are never fully dark: a party's lights are on before the photos are.
  const lightsUp = warm.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] });

  return (
    <View style={S.root}>
      {/* Dusk: plum into black, warmed by a low amber light as the page fills. */}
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

      {/* The party's lights: soft glows, and little LEDs glowing in and out. */}
      <Animated.View style={[S.fill, { opacity: lightsUp }]} pointerEvents="none">
        {GLOWS.map((light, index) => (
          <Light key={`g${index}`} light={light} W={W} H={H} k={k} soft animate={!reduceMotion} seed={index + 1} />
        ))}
        {LEDS.map((light, index) => (
          <Light key={`l${index}`} light={light} W={W} H={H} k={k} animate={!reduceMotion} seed={index + 11} />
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
              opacity: bloom.interpolate({
                inputRange: [0, 0.35, 1],
                outputRange: [0, revealed ? 1 : 0.5, revealed ? 0.7 : 0.35],
              }),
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
   One light: a soft glow, or a little LED with a halo, glowing in and out
   ──────────────────────────────────────────────────────────────── */

function Light({
  light,
  W,
  H,
  k,
  soft = false,
  animate,
  seed,
}: {
  light: { x: number; y: number; r: number; a: number };
  W: number;
  H: number;
  k: number;
  /** A large out-of-focus glow rather than a little LED. */
  soft?: boolean;
  animate: boolean;
  seed: number;
}) {
  const r = light.r * k;
  const level = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!animate) return;
    // Each glows down and up again on its own slow rhythm, never in step
    // with its neighbours: the LEDs breathe deeper, the big glows barely.
    let n = seed * 9301 + 49297;
    const rand = () => ((n = (n * 9301 + 49297) % 233280) / 233280);
    const steps: Animated.CompositeAnimation[] = [Animated.delay(rand() * 1500)];
    for (let i = 0; i < 4; i++) {
      const low = soft ? 0.6 + rand() * 0.25 : 0.2 + rand() * 0.3;
      const out = (soft ? 1800 : 1300) + rand() * 1400;
      const back = (soft ? 1800 : 1300) + rand() * 1400;
      steps.push(
        Animated.timing(level, { toValue: low, duration: out, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(level, { toValue: 1, duration: back, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.delay(200 + rand() * 900),
      );
    }
    const loop = Animated.loop(Animated.sequence(steps));
    loop.start();
    return () => loop.stop();
  }, [animate, level, seed, soft]);

  const glow = soft ? r : r * 2.4;
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: light.x * W - glow,
        top: light.y * H - glow,
        width: glow * 2,
        height: glow * 2,
        opacity: Animated.multiply(level, light.a),
      }}
    >
      <Svg width="100%" height="100%" viewBox="0 0 100 100">
        {/* Stops written out per kind: react-native-svg takes no Fragment inside a gradient. */}
        <Defs>
          {soft ? (
            <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#ffd9a8" stopOpacity="0.8" />
              <Stop offset="0.6" stopColor="#ffb27a" stopOpacity="0.3" />
              <Stop offset="1" stopColor="#ff9a7a" stopOpacity="0" />
            </RadialGradient>
          ) : (
            // A bright point with a warm halo around it.
            <RadialGradient id="led" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#fff6e2" stopOpacity="1" />
              <Stop offset="0.12" stopColor="#ffe0b0" stopOpacity="0.95" />
              <Stop offset="0.3" stopColor="#ffb878" stopOpacity="0.35" />
              <Stop offset="1" stopColor="#ff9a7a" stopOpacity="0" />
            </RadialGradient>
          )}
        </Defs>
        <Circle cx="50" cy="50" r="50" fill={soft ? 'url(#glow)' : 'url(#led)'} />
      </Svg>
    </Animated.View>
  );
}

/* ────────────────────────────────────────────────────────────────
   A print, coming into focus where it lies
   ──────────────────────────────────────────────────────────────── */

function Print({
  source,
  slot,
  landed,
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
  const picture = { left: pad, top: pad, width: w, height: h };

  const style = {
    // In quickly, still soft, so the eye is on the focus, not the arrival.
    opacity: landed.interpolate({ inputRange: [0, 0.22], outputRange: [0, 1], extrapolate: 'clamp' }),
    transform: [
      { translateX: breeze.interpolate({ inputRange: [0, 1], outputRange: [0, sway * 2] }) },
      {
        translateY: Animated.add(
          landed.interpolate({ inputRange: [0, 1], outputRange: [10 * k, 0] }),
          breeze.interpolate({ inputRange: [0, 1], outputRange: [0, (sway || 1) * -drift] }),
        ),
      },
      // A touch large while soft, settling to size as it sharpens.
      { scale: landed.interpolate({ inputRange: [0, 1], outputRange: [1.07, 1] }) },
      {
        rotate: breeze.interpolate({
          inputRange: [0, 1],
          outputRange: [`${slot.r}deg`, `${slot.r + sway * 0.6}deg`],
        }),
      },
    ],
  };

  return (
    <Animated.View
      style={[
        S.print,
        { left: cx - w / 2 - pad, top: cy - h / 2 - pad, width: w + pad * 2, height: h + pad * 2, padding: pad },
        style,
      ]}
    >
      <Image source={source} style={{ width: w, height: h }} resizeMode="cover" blurRadius={blurred ? 10 : 0} />
      {blurred ? (
        // Not out yet: it stays soft under a light wash, lifted when the photos are.
        <Animated.View style={[S.veil, picture, { opacity: Animated.subtract(1, sharp) }]} />
      ) : (
        <>
          {/* The rack focus: a light blur under a heavy one, each giving way in turn. */}
          <Animated.Image
            source={source}
            resizeMode="cover"
            blurRadius={3}
            style={[S.layer, picture, { opacity: landed.interpolate({ inputRange: [0, 0.55, SHARP_AT], outputRange: [1, 1, 0], extrapolate: 'clamp' }) }]}
          />
          <Animated.Image
            source={source}
            resizeMode="cover"
            blurRadius={10}
            style={[S.layer, picture, { opacity: landed.interpolate({ inputRange: [0, 0.3, 0.58], outputRange: [1, 1, 0], extrapolate: 'clamp' }) }]}
          />
          {/* Dim while out of focus, coming up to full as it sharpens... */}
          <Animated.View
            style={[S.dim, picture, { opacity: landed.interpolate({ inputRange: [0, SHARP_AT], outputRange: [0.45, 0], extrapolate: 'clamp' }) }]}
          />
          {/* ...with a soft flash of light the moment it snaps sharp. */}
          <Animated.View
            style={[
              S.flash,
              picture,
              {
                opacity: landed.interpolate({
                  inputRange: [SHARP_AT - 0.12, SHARP_AT, 1],
                  outputRange: [0, 0.32, 0],
                  extrapolate: 'clamp',
                }),
              },
            ]}
          />
        </>
      )}
    </Animated.View>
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
  layer: { position: 'absolute' },
  dim: { position: 'absolute', backgroundColor: '#000000' },
  flash: { position: 'absolute', backgroundColor: '#fff4e4' },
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
