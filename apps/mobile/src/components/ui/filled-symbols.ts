import { MaterialSymbols_400Regular_Filled } from '@expo-google-fonts/material-symbols/400Regular_Filled';
import type { SymbolViewProps } from 'expo-symbols';

/** The font of a Material Symbols style, as SymbolView's `weight.android` takes it. */
type MaterialSymbolsFont = Extract<SymbolViewProps['weight'], object>['android'];

/**
 * Material Symbols drawn filled. expo-symbols ships only the outlined font, where a "filled"
 * name such as `star` or `favorite` still draws an outline.
 */
export const filledSymbols: MaterialSymbolsFont | null = {
  name: 'MaterialSymbols_400Regular_Filled',
  font: MaterialSymbols_400Regular_Filled,
};
