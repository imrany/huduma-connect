export type UiThemeId = 'classic' | 'paper' | 'sage' | 'slate' | 'sand';

export interface UiThemeOption {
  id: UiThemeId;
  label: string;
  description: string;
  light: {
    canvas: string;
    surface: string;
    border: string;
    ink: string;
  };
  dark: {
    canvas: string;
    surface: string;
    border: string;
    ink: string;
  };
}

export const UI_THEMES: ReadonlyArray<UiThemeOption> = [
  {
    id: 'classic',
    label: 'Classic',
    description: 'Pure white in light mode, deep obsidian in dark mode.',
    light: {
      canvas: '#ffffff',
      surface: '#f5f5f5',
      border: '#e5e5e5',
      ink: '#0a0a0a',
    },
    dark: {
      canvas: '#0a0a0a',
      surface: '#171717',
      border: '#262626',
      ink: '#ffffff',
    },
  },
  {
    id: 'paper',
    label: 'Paper',
    description: 'Warm ivory parchment and sepia ink for comfortable reading.',
    light: {
      canvas: '#faf4e6',
      surface: '#f2ead6',
      border: '#ddd0b2',
      ink: '#1f1912',
    },
    dark: {
      canvas: '#16120d',
      surface: '#211b14',
      border: '#362d22',
      ink: '#faf4e6',
    },
  },
  {
    id: 'sage',
    label: 'Civic Sage',
    description: 'Soft botanical mist and deep highland pine tones.',
    light: {
      canvas: '#f2f7f3',
      surface: '#e5efe7',
      border: '#c8dccb',
      ink: '#102116',
    },
    dark: {
      canvas: '#0c1610',
      surface: '#142219',
      border: '#243a2b',
      ink: '#f2f7f3',
    },
  },
  {
    id: 'slate',
    label: 'Cool Slate',
    description: 'Crisp coastal ice and midnight navy surfaces.',
    light: {
      canvas: '#f2f6fb',
      surface: '#e6edf7',
      border: '#ccd8ea',
      ink: '#0f172a',
    },
    dark: {
      canvas: '#0b1220',
      surface: '#131d2e',
      border: '#23324b',
      ink: '#f2f6fb',
    },
  },
  {
    id: 'sand',
    label: 'Warm Sand',
    description: 'Soft sandstone clay with deep espresso contrast.',
    light: {
      canvas: '#fbf3ee',
      surface: '#f4e6de',
      border: '#e3cbc0',
      ink: '#241613',
    },
    dark: {
      canvas: '#1b100d',
      surface: '#261814',
      border: '#3e2923',
      ink: '#fbf3ee',
    },
  },
] as const;

export function isUiThemeId(value: string | null | undefined): value is UiThemeId {
  return UI_THEMES.some((theme) => theme.id === value);
}

export function getUiThemeMetaColor(themeId: UiThemeId, effectiveTheme: 'light' | 'dark'): string {
  const found = UI_THEMES.find((t) => t.id === themeId) ?? UI_THEMES[0];
  return effectiveTheme === 'dark' ? found.dark.canvas : found.light.canvas;
}
