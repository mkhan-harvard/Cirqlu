import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { buildTimeSlots, formatMeetupTime, MAX_PROPOSED_TIMES } from '@cirqlu/shared';

import { Chip, IconButton, Text } from '@/components/ui';
import { useTheme } from '@/theme';

/** Pick up to three start times: a day, then a time on that day. */
export function TimeSlotPicker({
  value,
  onChange,
  error,
}: {
  value: readonly string[];
  onChange: (times: string[]) => void;
  error?: string | undefined;
}) {
  const { spacing } = useTheme();
  const [days] = useState(() => buildTimeSlots(new Date()));
  const [dayKey, setDayKey] = useState(days[0]?.key);
  const day = days.find((d) => d.key === dayKey) ?? days[0];
  const full = value.length >= MAX_PROPOSED_TIMES;

  const toggle = (iso: string) => {
    if (value.includes(iso)) onChange(value.filter((time) => time !== iso));
    else if (!full) onChange([...value, iso].sort());
  };

  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ gap: spacing.xxs }}>
        <Text variant="bodyStrong">When works for you?</Text>
        <Text variant="small" color="textSecondary">
          Suggest up to {MAX_PROPOSED_TIMES} times. They pick one.
        </Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.sm }}
      >
        {days.map((d, index) => (
          <Chip
            key={d.key}
            label={d.label}
            selected={d.key === day?.key}
            onPress={() => setDayKey(d.key)}
            testID={`slot-day-${index}`}
          />
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {day?.slots.map((slot) => (
          <Chip
            key={slot.iso}
            label={slot.label}
            selected={value.includes(slot.iso)}
            onPress={() => toggle(slot.iso)}
            testID={`slot-${slot.label.replace(/[^0-9APM]/g, '')}`}
          />
        ))}
      </View>
      {full ? (
        <Text variant="small" color="textSecondary">
          Remove a time to pick a different one.
        </Text>
      ) : null}
      {value.length > 0 ? (
        <View style={{ gap: spacing.xs }} testID="picked-times">
          {value.map((time) => (
            <View
              key={time}
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}
            >
              <Text style={{ flex: 1 }}>{formatMeetupTime(time)}</Text>
              <IconButton
                icon="close"
                label={`Remove ${formatMeetupTime(time)}`}
                size={32}
                onPress={() => toggle(time)}
              />
            </View>
          ))}
        </View>
      ) : null}
      {error ? (
        <Text variant="small" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
