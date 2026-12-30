// Fonts of the cards, cut down to Latin and Cyrillic and built into the code: a page may forbid loading anything.
// All of them are under the SIL Open Font License 1.1. Inter Tight (weight 800): The Inter Project Authors.
// Caveat: The Caveat Project Authors. JetBrains Mono: The JetBrains Mono Project Authors. Jost: The Jost Project Authors.
// Rubik: The Rubik Project Authors. Yeseva One and Russo One: Jovanny Lemonad.
import caveatCyrillic from './caveat-cyrillic.woff?outline';
import caveatLatin from './caveat-latin.woff?outline';
import interTightCyrillic from './inter-tight-cyrillic.woff?outline';
import interTightLatin from './inter-tight-latin.woff?outline';
import jetbrainsMonoCyrillic from './jetbrains-mono-cyrillic.woff?outline';
import jetbrainsMonoLatin from './jetbrains-mono-latin.woff?outline';
import jostCyrillic from './jost-cyrillic.woff?outline';
import jostLatin from './jost-latin.woff?outline';
import rubikCyrillic from './rubik-cyrillic.woff?outline';
import rubikLatin from './rubik-latin.woff?outline';
import russoCyrillic from './russo-cyrillic.woff?outline';
import russoLatin from './russo-latin.woff?outline';
import yesevaCyrillic from './yeseva-cyrillic.woff?outline';
import yesevaLatin from './yeseva-latin.woff?outline';

// Latin first, then Cyrillic.
export const FILES = {
  'inter-tight': [interTightLatin, interTightCyrillic],
  caveat: [caveatLatin, caveatCyrillic],
  'jetbrains-mono': [jetbrainsMonoLatin, jetbrainsMonoCyrillic],
  yeseva: [yesevaLatin, yesevaCyrillic],
  jost: [jostLatin, jostCyrillic],
  russo: [russoLatin, russoCyrillic],
  rubik: [rubikLatin, rubikCyrillic],
} as const;
