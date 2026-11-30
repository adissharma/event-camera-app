import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { CloseIcon } from '@/components/ui/icons';
import { SHIMMER_INK } from '@/components/ui/shimmer-button';
import { AppText } from '@/components/ui/text';
import {
  SIGNATURE_GRADIENT,
  SIGNATURE_TINT,
  colours,
  easing,
  fontFamilies,
  layout,
  radii,
  spacing,
  useMotion,
} from '@/design';
import type { SeatingGuest } from '@/services/seating';

/**
 * The pieces "Find your table" is drawn from, shared by the join screen's
 * sheet and the in-event seat lookup so a guest meets the same card twice.
 */

/** A token colour at the given opacity, for tints the palette has no name for. */
export function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return hex;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * The size the seat is set at. Hosts type whatever they like here ("4",
 * "Table 4", "Top table", "Garden Room, Table 12"), so the text is never
 * taken apart; it is set whole, as large as its length allows, and wraps
 * rather than shrinking to nothing.
 */
export function seatTypeSize(seat: string): { fontSize: number; lineHeight: number; lines: number } {
  const length = seat.trim().length;
  if (length <= 9) return { fontSize: 56, lineHeight: 62, lines: 1 };
  if (length <= 16) return { fontSize: 46, lineHeight: 52, lines: 2 };
  if (length <= 28) return { fontSize: 38, lineHeight: 44, lines: 2 };
  return { fontSize: 30, lineHeight: 36, lines: 3 };
}

export function initialsFor(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase() || '?';
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('');
}

// ── Search field ────────────────────────────────────────────────────────────

/**
 * The field's own border turns to the accent on focus; the browser's ring
 * inside it would draw a second, square one. React Native's types only allow
 * visible outline styles, hence the cast.
 */
const WEB_NO_OUTLINE = { outlineStyle: 'none' } as unknown as TextStyle;

export function SeatSearchField({
  value,
  onChangeText,
  accent = SIGNATURE_TINT,
  inputRef,
  style,
  ...rest
}: Omit<TextInputProps, 'style'> & {
  value: string;
  onChangeText: (next: string) => void;
  accent?: string;
  inputRef?: RefObject<TextInput | null>;
  style?: StyleProp<ViewStyle>;
}) {
  const [focused, setFocused] = useState(false);
  const localRef = useRef<TextInput>(null);
  const ref = inputRef ?? localRef;

  return (
    <View style={[S.field, focused && { borderColor: withAlpha(accent, 0.7) }, style]}>
      <SearchGlyph color={focused ? accent : colours.textSecondary} />
      <TextInput
        {...rest}
        ref={ref}
        value={value}
        onChangeText={onChangeText}
        placeholderTextColor={colours.textSecondary}
        selectionColor={accent}
        style={[S.fieldInput, Platform.OS === 'web' && WEB_NO_OUTLINE]}
        onFocus={(event) => {
          setFocused(true);
          rest.onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          rest.onBlur?.(event);
        }}
      />
      {value.length > 0 ? (
        <Pressable
          onPress={() => {
            onChangeText('');
            ref.current?.focus();
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Clear"
          style={({ pressed }) => [S.clear, pressed && S.pressed]}
        >
          <Svg width={10} height={10} viewBox="0 0 10 10">
            <Path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke={colours.background} strokeWidth={1.6} strokeLinecap="round" />
          </Svg>
        </Pressable>
      ) : null}
    </View>
  );
}

function SearchGlyph({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Circle cx={11} cy={11} r={6.5} stroke={color} strokeWidth={1.8} />
      <Path d="M16 16l4 4" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

// ── Result row ──────────────────────────────────────────────────────────────

/** The guest's name with the part they typed picked out. */
function HighlightedName({ name, query, accent }: { name: string; query: string; accent: string }) {
  const needle = query.trim().toLocaleLowerCase();
  const at = needle ? name.toLocaleLowerCase().indexOf(needle) : -1;
  if (at < 0) {
    return <AppText variant="labelLarge" numberOfLines={1}>{name}</AppText>;
  }
  return (
    <AppText variant="labelLarge" numberOfLines={1}>
      {name.slice(0, at)}
      <AppText variant="labelLarge" style={{ color: accent }}>{name.slice(at, at + needle.length)}</AppText>
      {name.slice(at + needle.length)}
    </AppText>
  );
}

export function SeatPill({ seat, accent = SIGNATURE_TINT }: { seat: string; accent?: string }) {
  return (
    <View style={[S.pill, { borderColor: withAlpha(accent, 0.4), backgroundColor: withAlpha(accent, 0.08) }]}>
      <AppText variant="label" numberOfLines={1} style={{ color: accent }}>{seat}</AppText>
    </View>
  );
}

export function GuestMatchRow({
  guest,
  query = '',
  index = 0,
  accent = SIGNATURE_TINT,
  onPress,
  trailing,
  accessibilityLabel,
  disabled = false,
}: {
  guest: SeatingGuest;
  query?: string;
  index?: number;
  accent?: string;
  onPress?: () => void;
  /** Drawn in place of the seat, which then stays hidden. */
  trailing?: ReactNode;
  accessibilityLabel?: string;
  disabled?: boolean;
}) {
  const content = (
    <>
      <View style={[S.initials, { borderColor: withAlpha(accent, 0.35) }]}>
        <AppText style={[S.initialsText, { color: accent }]}>{initialsFor(guest.name)}</AppText>
      </View>
      <View style={S.rowName}>
        <HighlightedName name={guest.name} query={query} accent={accent} />
      </View>
      {trailing !== undefined ? trailing : guest.seat ? <SeatPill seat={guest.seat} accent={accent} /> : null}
    </>
  );
  const label = accessibilityLabel ?? (guest.seat ? `${guest.name}, ${guest.seat}` : guest.name);

  return (
    <Animated.View entering={FadeInDown.duration(220).delay(Math.min(index, 6) * 35)}>
      {index > 0 ? <View style={S.separator} /> : null}
      {onPress ? (
        <Pressable
          onPress={onPress}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ disabled }}
          style={({ pressed }) => [S.row, pressed && S.rowPressed]}
        >
          {content}
        </Pressable>
      ) : (
        <View style={S.row} accessible accessibilityLabel={label}>
          {content}
        </View>
      )}
    </Animated.View>
  );
}

/**
 * A small "Join" on a result row. The seat stays hidden until the guest is
 * in, so finding their name leads into the event rather than out of the app.
 */
export function JoinPill({ loading = false }: { loading?: boolean }) {
  return (
    <View style={S.joinPill}>
      {loading ? (
        <ActivityIndicator size="small" color={SHIMMER_INK} />
      ) : (
        <AppText variant="label" style={S.joinPillText}>Join</AppText>
      )}
    </View>
  );
}

/** "Not sure of the spelling?", for when the host typed a name differently. */
export function BrowseGuestsLink({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Browse the guest list"
      style={({ pressed }) => [S.browseLink, pressed && { opacity: 0.7 }]}
    >
      <AppText variant="bodySmall" tone="secondary" align="center">
        Not sure of the spelling?{' '}
        <AppText variant="bodySmall" style={S.browseLinkText}>Browse the guest list</AppText>
      </AppText>
    </Pressable>
  );
}

function initialOf(name: string): string {
  const first = name.trim().charAt(0).toLocaleUpperCase();
  // A letter is anything with a case; digits and symbols have none.
  return first && first !== first.toLocaleLowerCase() ? first : '#';
}

/** Everyone on the plan, A to Z, under a letter for each group. */
export function GuestDirectory({
  guests,
  accent = SIGNATURE_TINT,
  onPress,
  trailing,
  rowLabel,
  disabled = false,
}: {
  guests: SeatingGuest[];
  accent?: string;
  onPress: (guest: SeatingGuest) => void;
  /** Replaces the seat on every row, as with `GuestMatchRow`. */
  trailing?: (guest: SeatingGuest) => ReactNode;
  rowLabel?: (guest: SeatingGuest) => string;
  disabled?: boolean;
}) {
  const sections = useMemo(() => {
    const sorted = [...guests].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
    );
    const grouped: { letter: string; guests: SeatingGuest[] }[] = [];
    for (const guest of sorted) {
      const letter = initialOf(guest.name);
      const last = grouped[grouped.length - 1];
      if (last?.letter === letter) last.guests.push(guest);
      else grouped.push({ letter, guests: [guest] });
    }
    // Names that start with a digit or symbol go last, as in a contacts list.
    return [...grouped.filter((g) => g.letter !== '#'), ...grouped.filter((g) => g.letter === '#')];
  }, [guests]);

  return (
    <View style={S.directory}>
      {sections.map((section) => (
        <View key={section.letter} style={S.directorySection}>
          <AppText variant="eyebrow" style={[S.directoryLetter, { color: accent }]}>
            {section.letter}
          </AppText>
          <View style={S.directoryCard}>
            {section.guests.map((guest, position) => (
              <GuestMatchRow
                key={`${guest.name}-${guest.seat}-${position}`}
                guest={guest}
                index={position}
                accent={accent}
                onPress={() => onPress(guest)}
                trailing={trailing?.(guest)}
                accessibilityLabel={rowLabel?.(guest)}
                disabled={disabled}
              />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

// ── Empty state ─────────────────────────────────────────────────────────────

/** A round table from above, one chair picked out: the seat being looked for. */
export function TableIllustration({ accent = SIGNATURE_TINT, size = 104 }: { accent?: string; size?: number }) {
  const chairs = Array.from({ length: 8 }, (_, i) => {
    const angle = (i / 8) * Math.PI * 2 - Math.PI / 2;
    return { cx: 52 + Math.cos(angle) * 38, cy: 52 + Math.sin(angle) * 38, mine: i === 3 };
  });
  return (
    <Animated.View entering={FadeIn.duration(320)}>
      <Svg width={size} height={size} viewBox="0 0 104 104" fill="none">
        <Circle cx={52} cy={52} r={22} stroke={withAlpha(accent, 0.55)} strokeWidth={1.4} />
        <Circle cx={52} cy={52} r={17} stroke={withAlpha(accent, 0.22)} strokeWidth={1} />
        {chairs.map((chair, i) => (
          <Circle
            key={i}
            cx={chair.cx}
            cy={chair.cy}
            r={6}
            stroke={chair.mine ? accent : colours.borderStrong}
            strokeWidth={1.4}
            fill={chair.mine ? accent : 'none'}
          />
        ))}
      </Svg>
    </Animated.View>
  );
}

// ── Seat card ───────────────────────────────────────────────────────────────

const [VIOLET, , ORCHID] = SIGNATURE_GRADIENT;
const CARD_RADIUS = 28;
/** How far the light behind the card reaches past its edge. */
const HALO = 44;

/**
 * The answer, drawn from the event page's own materials: a dark glass card
 * with a neutral specular rim, lit violet and pink from behind rather than
 * painted. On it, only where the guest sits and their name.
 *
 * Arrives with a short rise and a single faint sheen. Under reduce motion it
 * simply fades in.
 */
export function PlaceCard({
  guest,
  style,
  onDismiss,
}: {
  guest: SeatingGuest;
  style?: StyleProp<ViewStyle>;
  /** Shows a small close in the corner, for a guest who tapped the wrong name. */
  onDismiss?: () => void;
}) {
  const motion = useMotion();
  const id = useId().replace(/:/g, '');
  const seat = guest.seat?.trim() ?? '';
  const hasSeat = seat.length > 0;
  const headline = hasSeat ? seat : 'You’re on the list';
  const type = seatTypeSize(headline);

  const enter = useSharedValue(0);
  const detail = useSharedValue(0);
  const sheen = useSharedValue(0);
  const width = useSharedValue(0);

  useEffect(() => {
    if (motion.reduceMotion) {
      enter.value = withTiming(1, { duration: motion.duration('standard') });
      detail.value = withTiming(1, { duration: motion.duration('standard') });
      return;
    }
    enter.value = withSpring(1, motion.spring('gentle'));
    detail.value = withDelay(160, withTiming(1, { duration: 480, easing: easing.standard }));
    sheen.value = withDelay(520, withTiming(1, { duration: 1400, easing: easing.inOut }));
    // Plays once per guest; the shared values are stable for the component's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guest.name, guest.seat, motion.reduceMotion]);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, enter.value * 1.4),
    transform: [
      { translateY: (1 - enter.value) * 24 },
      { scale: 0.95 + enter.value * 0.05 },
    ],
  }));
  const haloStyle = useAnimatedStyle(() => ({ opacity: detail.value }));
  const detailStyle = useAnimatedStyle(() => ({
    opacity: detail.value,
    transform: [{ translateY: (1 - detail.value) * 8 }],
  }));
  const sheenStyle = useAnimatedStyle(() => ({
    opacity: sheen.value > 0 && sheen.value < 1 ? 1 : 0,
    transform: [
      { translateX: -width.value * 0.6 + sheen.value * width.value * 1.9 },
      { rotate: '20deg' },
    ],
  }));

  // The glow is sized in points so each light can be made to fade out fully
  // before the edge of its canvas; a box-relative radius runs past it and is
  // cut off square.
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  function onLayout(event: LayoutChangeEvent) {
    const { width: w, height: h } = event.nativeEvent.layout;
    width.value = w;
    setSize((current) => (current?.width === w && current?.height === h ? current : { width: w, height: h }));
  }
  const haloWidth = (size?.width ?? 0) + HALO * 2;
  const haloHeight = (size?.height ?? 0) + HALO * 2;
  // Violet a little left of centre and low, pink a little right and high, each
  // reaching exactly to the canvas edges nearest it.
  const violet = { cx: haloWidth * 0.42, cy: haloHeight * 0.6 };
  const pink = { cx: haloWidth * 0.6, cy: haloHeight * 0.4 };

  return (
    <Animated.View
      style={[S.cardShell, cardStyle, style]}
      onLayout={onLayout}
    >
      {/* The light behind the glass: violet low on the left, pink high on the right. */}
      {size ? (
        <Animated.View style={[S.halo, haloStyle]} pointerEvents="none">
          <Svg width={haloWidth} height={haloHeight}>
            <Defs>
              {/* r + a transform rather than rx/ry, which the web ignores. */}
              <RadialGradient
                id={`${id}-violet`}
                gradientUnits="userSpaceOnUse"
                cx={0}
                cy={0}
                r={1}
                gradientTransform={`translate(${violet.cx} ${violet.cy}) scale(${violet.cx} ${haloHeight - violet.cy})`}
              >
                <Stop offset="0.5" stopColor={VIOLET} stopOpacity={0.6} />
                <Stop offset="0.78" stopColor={VIOLET} stopOpacity={0.22} />
                <Stop offset="1" stopColor={VIOLET} stopOpacity={0} />
              </RadialGradient>
              <RadialGradient
                id={`${id}-pink`}
                gradientUnits="userSpaceOnUse"
                cx={0}
                cy={0}
                r={1}
                gradientTransform={`translate(${pink.cx} ${pink.cy}) scale(${haloWidth - pink.cx} ${pink.cy})`}
              >
                <Stop offset="0.5" stopColor={ORCHID} stopOpacity={0.46} />
                <Stop offset="0.78" stopColor={ORCHID} stopOpacity={0.16} />
                <Stop offset="1" stopColor={ORCHID} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect width={haloWidth} height={haloHeight} fill={`url(#${id}-violet)`} />
            <Rect width={haloWidth} height={haloHeight} fill={`url(#${id}-pink)`} />
          </Svg>
        </Animated.View>
      ) : null}

      {/* A neutral specular rim, brightest at the top shoulder, as on the event card. */}
      <LinearGradient
        colors={['rgba(255,255,255,0.34)', 'rgba(255,255,255,0.08)', 'rgba(255,255,255,0.04)', 'rgba(255,255,255,0.14)']}
        locations={[0, 0.35, 0.7, 1]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={S.cardRim}
        accessible
        accessibilityLabel={hasSeat ? `You're seated at ${guest.seat}. ${guest.name}` : `${guest.name}, you're on the list`}
      >
        <View style={S.card}>
          <LinearGradient
            colors={['rgba(30, 28, 36, 0.94)', 'rgba(16, 15, 20, 0.97)']}
            style={StyleSheet.absoluteFill}
          />
          {/* The violet showing through at the foot, as it does on the event card. */}
          <LinearGradient
            colors={[withAlpha(VIOLET, 0), withAlpha(VIOLET, 0.16)]}
            locations={[0.45, 1]}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={['rgba(255,255,255,0.07)', 'rgba(255,255,255,0)']}
            locations={[0, 0.4]}
            style={StyleSheet.absoluteFill}
          />

          {/* One family throughout: the seat large in Isolde, the guest's name
              small in its italic, and between them only a wide-tracked label
              and a hairline. */}
          <Animated.View style={[S.cardSeat, detailStyle]}>
            <AppText variant="eyebrow" align="center" style={S.cardLabel}>
              {hasSeat ? 'Seated at' : 'Welcome'}
            </AppText>
            <AppText
              variant="displayHero"
              align="center"
              numberOfLines={type.lines}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              style={[S.cardSeatText, { fontSize: type.fontSize, lineHeight: type.lineHeight }]}
            >
              {headline}
            </AppText>
          </Animated.View>

          <Animated.View style={[S.cardFoot, detailStyle]}>
            <View style={S.cardRule} />
            <AppText align="center" numberOfLines={2} style={S.cardName}>
              {guest.name}
            </AppText>
          </Animated.View>

          <Animated.View style={[S.sheen, sheenStyle]} pointerEvents="none">
            <LinearGradient
              colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.09)', 'rgba(255,255,255,0)']}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </View>
      </LinearGradient>

      {onDismiss ? (
        <Animated.View style={[S.cardClose, detailStyle]}>
          <Pressable
            onPress={onDismiss}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Not you? Search again"
            style={({ pressed }) => [S.cardCloseButton, pressed && { opacity: 0.6 }]}
          >
            <CloseIcon size={12} color={colours.textSecondary} />
          </Pressable>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

// ── Floor plan chip ─────────────────────────────────────────────────────────

/** Floats over the floor plan so the guest knows which table to look for. */
export function SeatChip({ seat, accent = SIGNATURE_TINT }: { seat: string; accent?: string }) {
  return (
    <Animated.View entering={FadeInDown.duration(260).delay(120)} style={S.chip}>
      <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
        <Path
          d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"
          fill={accent}
        />
        <Circle cx={12} cy={10} r={2.4} fill={colours.background} />
      </Svg>
      <AppText variant="label" style={S.chipText}>
        You’re at <AppText variant="label" style={[S.chipSeat, { color: accent }]}>{seat}</AppText>
      </AppText>
    </Animated.View>
  );
}

const S = StyleSheet.create({
  pressed: { opacity: 0.8 },

  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingHorizontal: spacing.base,
    borderRadius: radii.xl,
    backgroundColor: colours.surface,
    borderWidth: layout.hairline,
    borderColor: colours.borderSubtle,
  },
  fieldInput: {
    flex: 1,
    height: 56,
    color: colours.textPrimary,
    fontFamily: fontFamilies.textRegular,
    fontSize: 17,
  },
  clear: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colours.textSecondary,
  },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.base,
    minHeight: 64,
  },
  rowPressed: { backgroundColor: colours.surfaceRaised },
  rowName: { flex: 1, minWidth: 0 },
  separator: {
    height: layout.hairline,
    backgroundColor: colours.borderSubtle,
    marginLeft: spacing.base + 36 + spacing.md,
  },
  initials: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: layout.hairline,
    backgroundColor: colours.surfaceRaised,
  },
  initialsText: {
    fontFamily: fontFamilies.textSemiBold,
    fontSize: 12,
    letterSpacing: 0.6,
  },
  joinPill: {
    minWidth: 64,
    height: 32,
    paddingHorizontal: spacing.base,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colours.textPrimary,
  },
  joinPillText: { color: SHIMMER_INK, fontFamily: fontFamilies.textSemiBold },
  browseLink: { paddingVertical: spacing.sm },
  browseLinkText: { color: colours.textPrimary, textDecorationLine: 'underline' },
  directory: { gap: spacing.lg },
  directorySection: { gap: spacing.sm },
  directoryLetter: { paddingHorizontal: spacing.xs },
  directoryCard: {
    backgroundColor: colours.surface,
    borderRadius: radii.xl,
    overflow: 'hidden',
  },
  pill: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 1,
    borderRadius: radii.pill,
    borderWidth: layout.hairline,
    maxWidth: 140,
  },

  cardClose: { position: 'absolute', top: spacing.md, right: spacing.md },
  cardCloseButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  cardShell: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 330,
  },
  halo: {
    position: 'absolute',
    top: -HALO,
    right: -HALO,
    bottom: -HALO,
    left: -HALO,
  },
  cardRim: {
    padding: layout.hairline,
    borderRadius: CARD_RADIUS + layout.hairline,
  },
  card: {
    overflow: 'hidden',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xxl + spacing.xs,
    paddingBottom: spacing.xxl + spacing.xs,
    borderRadius: CARD_RADIUS,
    backgroundColor: colours.background,
  },
  cardSeat: { alignItems: 'center', alignSelf: 'stretch', gap: spacing.md },
  cardLabel: { color: colours.textSecondary, letterSpacing: 2.8 },
  cardSeatText: { color: colours.textPrimary, letterSpacing: -0.4 },
  cardFoot: { alignItems: 'center', alignSelf: 'stretch', gap: spacing.base, marginTop: spacing.xl },
  cardRule: { width: 28, height: layout.hairline, backgroundColor: withAlpha(colours.textPrimary, 0.2) },
  // Side padding: an italic's last letter leans past its advance and is cut off without it.
  cardName: {
    color: withAlpha(colours.textPrimary, 0.78),
    fontFamily: fontFamilies.displayItalic,
    fontSize: 21,
    lineHeight: 27,
    paddingHorizontal: spacing.sm,
  },
  sheen: {
    position: 'absolute',
    top: -120,
    bottom: -120,
    left: 0,
    width: 120,
  },

  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    alignSelf: 'center',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.pill,
    backgroundColor: withAlpha(colours.background, 0.88),
    borderWidth: layout.hairline,
    borderColor: withAlpha(colours.textPrimary, 0.12),
  },
  chipText: { color: colours.textPrimary },
  chipSeat: { fontFamily: fontFamilies.textSemiBold },
});
