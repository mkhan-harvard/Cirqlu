import { forwardRef, useState, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { useTheme } from '@/theme';

import { Text } from './text';

export type TextFieldProps = TextInputProps & {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
};

export const TextField = forwardRef<ComponentRef<typeof TextInput>, TextFieldProps>(
  function TextField({ label, error, hint, style, onFocus, onBlur, ...rest }, ref) {
    const { colors, radii, spacing, typography } = useTheme();
    const [focused, setFocused] = useState(false);
    const borderColor = error ? colors.danger : focused ? colors.primary : colors.border;

    return (
      <View style={{ gap: spacing.xs }}>
        <Text variant="caption" color="textSecondary">
          {label}
        </Text>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          placeholderTextColor={colors.textMuted}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[
            typography.body,
            styles.input,
            {
              color: colors.text,
              backgroundColor: colors.surface,
              borderColor,
              borderRadius: radii.md,
              paddingHorizontal: spacing.lg,
            },
            style,
          ]}
          {...rest}
        />
        {error ? (
          <Text variant="small" color="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : hint ? (
          <Text variant="small" color="textMuted">
            {hint}
          </Text>
        ) : null}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  input: { minHeight: 52, borderWidth: 1.5 },
});
