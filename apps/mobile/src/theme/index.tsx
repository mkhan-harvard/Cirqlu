import { useColorScheme } from 'react-native';

import { darkColors, lightColors, radii, spacing, typography, type ColorTokens } from './tokens';

export * from './layout';
export * from './tokens';

export type Theme = {
  scheme: 'light' | 'dark';
  colors: ColorTokens;
  spacing: typeof spacing;
  radii: typeof radii;
  typography: typeof typography;
};

const light: Theme = { scheme: 'light', colors: lightColors, spacing, radii, typography };
const dark: Theme = { scheme: 'dark', colors: darkColors, spacing, radii, typography };

/** The current theme, following the device's light/dark setting. */
export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}
