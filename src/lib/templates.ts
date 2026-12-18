import type { StyleSettings } from '../types';

export interface StyleTemplate {
  id: string;
  name: string;
  description: string;
  swatch: [string, string, string];
  style: Partial<StyleSettings>;
}

export const DEFAULT_STYLE: StyleSettings = {
  templateId: 'neon',
  aspectRatio: '9:16',
  fontFamily: 'Poppins',
  fontSize: 72,
  fontWeight: 800,
  textColor: '#FFFFFF',
  highlightColor: '#22D3EE',
  posX: 50,
  posY: 72,
  align: 'center',
  backgroundType: 'solid',
  backgroundColor: '#0B1024',
  backgroundAccent: '#2A1260',
  backgroundBlur: 0,
  backgroundOpacity: 1,
  textAnimation: 'rise',
  lineTransition: 'fade',
  karaoke: true,
  fadeIn: 0.2,
  fadeOut: 0.2,
  showNextLine: true,
  uppercase: false,
  progressBar: false,
  textShadow: true
};

export const TEMPLATES: StyleTemplate[] = [
  {
    id: 'neon',
    name: 'Neon Nights',
    description: 'Glow, bold type, cyan karaoke',
    swatch: ['#0B1024', '#2A1260', '#22D3EE'],
    style: {
      fontFamily: 'Poppins', fontSize: 72, fontWeight: 800, textColor: '#FFFFFF', highlightColor: '#22D3EE',
      backgroundColor: '#0B1024', backgroundAccent: '#2A1260', textAnimation: 'rise', lineTransition: 'fade',
      karaoke: true, uppercase: false, textShadow: true, posY: 72, progressBar: false, fadeIn: 0.2, fadeOut: 0.2
    }
  },
  {
    id: 'pop',
    name: 'Bold Pop',
    description: 'Tall caps with a bright punch',
    swatch: ['#190B36', '#5B21B6', '#FFE14D'],
    style: {
      fontFamily: 'Bebas Neue', fontSize: 96, fontWeight: 400, textColor: '#FFFFFF', highlightColor: '#FFE14D',
      backgroundColor: '#190B36', backgroundAccent: '#5B21B6', textAnimation: 'pop', lineTransition: 'zoom',
      karaoke: true, uppercase: true, textShadow: true, posY: 70, progressBar: true, fadeIn: 0.1, fadeOut: 0.1
    }
  },
  {
    id: 'minimal',
    name: 'Minimal Mono',
    description: 'Clean, quiet, easy to read',
    swatch: ['#0A0A0A', '#1F1F1F', '#A3E635'],
    style: {
      fontFamily: 'Inter', fontSize: 60, fontWeight: 600, textColor: '#F5F5F5', highlightColor: '#A3E635',
      backgroundColor: '#0A0A0A', backgroundAccent: '#1F1F1F', textAnimation: 'fade', lineTransition: 'fade',
      karaoke: true, uppercase: false, textShadow: false, posY: 76, progressBar: false, fadeIn: 0.25, fadeOut: 0.25
    }
  },
  {
    id: 'golden',
    name: 'Golden Hour',
    description: 'Warm serif, slow fade',
    swatch: ['#2A1608', '#7C2D12', '#FFB347'],
    style: {
      fontFamily: 'Playfair Display', fontSize: 70, fontWeight: 800, textColor: '#FFF7E6', highlightColor: '#FFB347',
      backgroundColor: '#2A1608', backgroundAccent: '#7C2D12', textAnimation: 'rise', lineTransition: 'fade',
      karaoke: true, uppercase: false, textShadow: true, posY: 70, progressBar: false, fadeIn: 0.35, fadeOut: 0.35
    }
  },
  {
    id: 'sunset',
    name: 'Sunset Drive',
    description: 'Condensed caps, slide motion',
    swatch: ['#1A0B1E', '#831843', '#FF5D8F'],
    style: {
      fontFamily: 'Oswald', fontSize: 78, fontWeight: 700, textColor: '#FFFFFF', highlightColor: '#FF5D8F',
      backgroundColor: '#1A0B1E', backgroundAccent: '#831843', textAnimation: 'slide', lineTransition: 'slide',
      karaoke: true, uppercase: true, textShadow: true, posY: 74, progressBar: true, fadeIn: 0.15, fadeOut: 0.15
    }
  },
  {
    id: 'handwritten',
    name: 'Handwritten',
    description: 'Soft script for ballads',
    swatch: ['#0F1C2E', '#1E3A5F', '#7DD3FC'],
    style: {
      fontFamily: 'Caveat', fontSize: 100, fontWeight: 700, textColor: '#FFFDF7', highlightColor: '#7DD3FC',
      backgroundColor: '#0F1C2E', backgroundAccent: '#1E3A5F', textAnimation: 'pop', lineTransition: 'fade',
      karaoke: true, uppercase: false, textShadow: true, posY: 68, progressBar: false, fadeIn: 0.2, fadeOut: 0.2
    }
  },
  {
    id: 'cinematic',
    name: 'Cinematic',
    description: 'Letterbox calm with gold accent',
    swatch: ['#050505', '#1C1917', '#D4AF37'],
    style: {
      fontFamily: 'Playfair Display', fontSize: 58, fontWeight: 600, textColor: '#F4F1EA', highlightColor: '#D4AF37',
      backgroundColor: '#050505', backgroundAccent: '#1C1917', textAnimation: 'fade', lineTransition: 'fade',
      karaoke: false, uppercase: false, textShadow: false, posY: 80, progressBar: false, fadeIn: 0.5, fadeOut: 0.5
    }
  }
];

export function getTemplate(id: string): StyleTemplate | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

/** Applies a template's visual values but keeps the user's aspect ratio and background media. */
export function applyTemplate(current: StyleSettings, templateId: string): StyleSettings {
  const template = getTemplate(templateId);
  if (!template) return current;
  return {
    ...current,
    ...template.style,
    templateId,
    aspectRatio: current.aspectRatio,
    backgroundType: current.backgroundType,
    backgroundBlur: current.backgroundBlur,
    backgroundOpacity: current.backgroundOpacity
  };
}

export const DEFAULT_PROJECT_NAME = 'Untitled Lyric Video';
