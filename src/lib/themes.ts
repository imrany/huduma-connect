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
    description: 'Subtle warm ivory tint with soft sepia contrast.',
    light: {
      canvas: '#fdfcf8',
      surface: '#f3efe6',
      border: '#e7e2d6',
      ink: '#171511',
    },
    dark: {
      canvas: '#11100d',
      surface: '#1a1814',
      border: '#2c2923',
      ink: '#faf8f3',
    },
  },
  {
    id: 'sage',
    label: 'Civic Sage',
    description: 'Gentle botanical mist and muted pine charcoal.',
    light: {
      canvas: '#fafcfa',
      surface: '#ecf2ed',
      border: '#dde6df',
      ink: '#111a14',
    },
    dark: {
      canvas: '#0c110d',
      surface: '#151c17',
      border: '#242d26',
      ink: '#f5f9f6',
    },
  },
  {
    id: 'slate',
    label: 'Cool Slate',
    description: 'Crisp cool off-white and deep slate charcoal.',
    light: {
      canvas: '#fafbfd',
      surface: '#ecf0f6',
      border: '#dfe5ee',
      ink: '#0f141c',
    },
    dark: {
      canvas: '#0b0e14',
      surface: '#141922',
      border: '#232a36',
      ink: '#f5f8fc',
    },
  },
  {
    id: 'sand',
    label: 'Warm Sand',
    description: 'Whisper of warm stone and soft espresso ink.',
    light: {
      canvas: '#fdfbfa',
      surface: '#f3ede9',
      border: '#e8dfda',
      ink: '#1a1412',
    },
    dark: {
      canvas: '#110d0c',
      surface: '#1c1614',
      border: '#2e2623',
      ink: '#fbf8f6',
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
