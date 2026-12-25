import { Platform, type TextStyle } from 'react-native';

const palette = {
  white: '#FFFFFF',
  black: '#000000',
  violet50: '#F3F0FF',
  violet100: '#E6E0FF',
  violet300: '#AF99FF',
  violet400: '#8C6BFF',
  violet500: '#6E45FF',
  violet600: '#5B32F0',
  violet700: '#4A25CC',
  violet900: '#21114F',
  coral500: '#FF6B4A',
  coral600: '#E8552F',
  green500: '#12A150',
  green50: '#E7F7EE',
  green900: '#0B3D22',
  amber500: '#C27803',
  amber50: '#FEF5E6',
  amber900: '#4A3005',
  red500: '#E5484D',
  red50: '#FDECEC',
  red900: '#4D1517',
  gray0: '#FFFFFF',
  gray50: '#F7F7F8',
  gray100: '#EFEFF1',
  gray200: '#E2E2E6',
  gray300: '#C9C9D1',
  gray400: '#9B9BA8',
  gray500: '#6E6E7A',
  gray600: '#52525C',
  gray700: '#3A3A42',
  gray800: '#24242A',
  gray850: '#1C1C21',
  gray900: '#16161A',
  gray950: '#0C0C0F',
} as const;

export type ColorTokens = {
  background: string;
  surface: string;
  surfaceRaised: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  onPrimary: string;
  accent: string;
  onAccent: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  overlay: string;
};

export const lightColors: ColorTokens = {
  background: palette.gray0,
  surface: palette.gray50,
  surfaceRaised: palette.gray0,
  border: palette.gray200,
  borderStrong: palette.gray300,
  text: palette.gray900,
  textSecondary: palette.gray600,
  textMuted: palette.gray500,
  primary: palette.violet600,
  primaryPressed: palette.violet700,
  primarySoft: palette.violet50,
  onPrimary: palette.white,
  accent: palette.coral600,
  onAccent: palette.white,
  success: palette.green500,
  successSoft: palette.green50,
  warning: palette.amber500,
  warningSoft: palette.amber50,
  danger: palette.red500,
  dangerSoft: palette.red50,
  overlay: 'rgba(12, 12, 15, 0.5)',
};

export const darkColors: ColorTokens = {
  background: palette.gray950,
  surface: palette.gray900,
  surfaceRaised: palette.gray850,
  border: palette.gray800,
  borderStrong: palette.gray700,
  text: palette.gray50,
  textSecondary: palette.gray300,
  textMuted: palette.gray400,
  primary: palette.violet400,
  primaryPressed: palette.violet500,
  primarySoft: palette.violet900,
  onPrimary: palette.white,
  accent: palette.coral500,
  onAccent: palette.white,
  success: '#3DD68C',
  successSoft: palette.green900,
  warning: '#F5B544',
  warningSoft: palette.amber900,
  danger: '#FF6369',
  dangerSoft: palette.red900,
  overlay: 'rgba(0, 0, 0, 0.6)',
};

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 999,
} as const;

const fontFamily = Platform.select({ ios: 'System', android: 'sans-serif', default: undefined });

export const typography = {
  display: { fontFamily, fontSize: 32, lineHeight: 38, fontWeight: '800', letterSpacing: -0.5 },
  title: { fontFamily, fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: -0.3 },
  heading: { fontFamily, fontSize: 18, lineHeight: 24, fontWeight: '700' },
  body: { fontFamily, fontSize: 16, lineHeight: 22, fontWeight: '400' },
  bodyStrong: { fontFamily, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  caption: { fontFamily, fontSize: 14, lineHeight: 20, fontWeight: '500' },
  small: { fontFamily, fontSize: 12, lineHeight: 16, fontWeight: '500' },
} satisfies Record<string, TextStyle>;

export type TypographyVariant = keyof typeof typography;

/** Content never stretches wider than this on tablets and the web. */
export const maxContentWidth = 640;
