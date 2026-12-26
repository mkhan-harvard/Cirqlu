import type { SymbolViewProps } from 'expo-symbols';

/** The font of a Material Symbols style, as SymbolView's `weight.android` takes it. */
type MaterialSymbolsFont = Extract<SymbolViewProps['weight'], object>['android'];

/** iOS draws filled icons with SF Symbols' own `.fill` names, so it needs no extra font. */
export const filledSymbols: MaterialSymbolsFont | null = null;
