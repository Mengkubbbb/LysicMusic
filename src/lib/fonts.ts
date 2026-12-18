import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/latin-800.css';
import '@fontsource/inter/latin-900.css';
import '@fontsource/poppins/latin-400.css';
import '@fontsource/poppins/latin-500.css';
import '@fontsource/poppins/latin-600.css';
import '@fontsource/poppins/latin-700.css';
import '@fontsource/poppins/latin-800.css';
import '@fontsource/poppins/latin-900.css';
import '@fontsource/oswald/latin-400.css';
import '@fontsource/oswald/latin-500.css';
import '@fontsource/oswald/latin-600.css';
import '@fontsource/oswald/latin-700.css';
import '@fontsource/playfair-display/latin-400.css';
import '@fontsource/playfair-display/latin-600.css';
import '@fontsource/playfair-display/latin-700.css';
import '@fontsource/playfair-display/latin-800.css';
import '@fontsource/playfair-display/latin-900.css';
import '@fontsource/bebas-neue/latin-400.css';
import '@fontsource/caveat/latin-400.css';
import '@fontsource/caveat/latin-600.css';
import '@fontsource/caveat/latin-700.css';

export interface FontOption {
  family: string;
  cssStack: string;
  weights: number[];
}

export const FONT_OPTIONS: FontOption[] = [
  { family: 'Poppins', cssStack: "'Poppins', system-ui, sans-serif", weights: [400, 500, 600, 700, 800, 900] },
  { family: 'Inter', cssStack: "'Inter', system-ui, sans-serif", weights: [400, 500, 600, 700, 800, 900] },
  { family: 'Bebas Neue', cssStack: "'Bebas Neue', Impact, sans-serif", weights: [400] },
  { family: 'Oswald', cssStack: "'Oswald', 'Arial Narrow', sans-serif", weights: [400, 500, 600, 700] },
  { family: 'Playfair Display', cssStack: "'Playfair Display', Georgia, serif", weights: [400, 600, 700, 800, 900] },
  { family: 'Caveat', cssStack: "'Caveat', 'Comic Sans MS', cursive", weights: [400, 600, 700] }
];

export function fontStack(family: string): string {
  return FONT_OPTIONS.find((f) => f.family === family)?.cssStack ?? `'${family}', sans-serif`;
}

export function supportedWeights(family: string): number[] {
  return FONT_OPTIONS.find((f) => f.family === family)?.weights ?? [400, 700];
}

export function nearestWeight(family: string, weight: number): number {
  const weights = supportedWeights(family);
  return weights.reduce((best, w) => (Math.abs(w - weight) < Math.abs(best - weight) ? w : best), weights[0]);
}

const loaded = new Set<string>();

/** Make sure the exact font face is ready before drawing to canvas. */
export async function ensureFont(family: string, weight: number): Promise<void> {
  const w = nearestWeight(family, weight);
  const key = `${family}:${w}`;
  if (loaded.has(key)) return;
  try {
    await document.fonts.load(`${w} 48px "${family}"`, 'LyricSync Aa');
    loaded.add(key);
  } catch {
    // Canvas will use the fallback stack if the font cannot be loaded.
  }
}

export async function preloadFonts(): Promise<void> {
  await Promise.all(FONT_OPTIONS.map((f) => ensureFont(f.family, f.weights[f.weights.length - 1])));
}
