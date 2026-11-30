import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

import { AppText } from '@/components/ui/text';
import { colours, layout, radii, spacing, useMotion } from '@/design';

export type SeatView = 'seat' | 'plan';

const OPTIONS: { value: SeatView; label: string }[] = [
  { value: 'seat', label: 'Your seat' },
  { value: 'plan', label: 'Floor plan' },
];

const PAD = spacing.xxs + 1;

/** Switches a guest between their seat and the host's floor plan. */
export function SeatViewToggle({ value, onChange }: { value: SeatView; onChange: (next: SeatView) => void }) {
  const motion = useMotion();
  const [width, setWidth] = useState(0);
  const index = OPTIONS.findIndex((option) => option.value === value);
  const position = useSharedValue(index);

  useEffect(() => {
    position.value = withSpring(index, motion.spring('responsive'));
  }, [index, motion, position]);

  // The measured width includes the border; the thumb is placed inside it.
  const segment = width > 0 ? (width - PAD * 2 - layout.hairline * 2) / OPTIONS.length : 0;
  const thumbStyle = useAnimatedStyle(() => ({
    width: segment,
    transform: [{ translateX: position.value * segment }],
  }));

  function onLayout(event: LayoutChangeEvent) {
    const next = event.nativeEvent.layout.width;
    setWidth((current) => (current === next ? current : next));
  }

  return (
    <View style={styles.track} onLayout={onLayout} accessibilityRole="tablist">
      {segment > 0 ? <Animated.View style={[styles.thumb, thumbStyle]} /> : null}
      {OPTIONS.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => {
              if (selected) return;
              void Haptics.selectionAsync().catch(() => {});
              onChange(option.value);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            style={styles.option}
          >
            <AppText variant="label" style={selected ? styles.labelSelected : styles.label}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    padding: PAD,
    borderRadius: radii.pill,
    backgroundColor: colours.surfaceMuted,
    borderWidth: layout.hairline,
    borderColor: colours.borderSubtle,
  },
  thumb: {
    position: 'absolute',
    top: PAD,
    bottom: PAD,
    left: PAD,
    borderRadius: radii.pill,
    backgroundColor: colours.surfaceRaised,
    borderWidth: layout.hairline,
    borderColor: colours.borderSubtle,
  },
  option: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 38,
    borderRadius: radii.pill,
  },
  label: {
    color: colours.textSecondary,
  },
  labelSelected: {
    color: colours.textPrimary,
  },
});
