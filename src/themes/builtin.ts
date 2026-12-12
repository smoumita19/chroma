import type { Theme } from '../types/theme';

/** Choosing this id means "leave the website alone". */
export const ORIGINAL_THEME_ID = 'original';

export const BUILTIN_THEMES: readonly Theme[] = [
  {
    id: 'lavender',
    name: 'Lavender',
    palette: {
      background: '#f4f1fb',
      surface: '#eae4f7',
      sidebar: '#e4ddf4',
      card: '#fcfbff',
      text: '#2a2340',
      textMuted: '#5f5580',
      button: '#6b4fbb',
      link: '#5b3fb0',
      border: '#d3c9ea',
      accent: '#8a63d2',
    },
  },
  {
    id: 'midnight',
    name: 'Midnight',
    palette: {
      background: '#0f1424',
      surface: '#171e33',
      sidebar: '#12182b',
      card: '#1a2239',
      text: '#e4e9f7',
      textMuted: '#9ba7c7',
      button: '#3d5ee6',
      link: '#8fb0ff',
      border: '#2a3555',
      accent: '#6d8bff',
    },
  },
  {
    id: 'sage',
    name: 'Sage Green',
    palette: {
      background: '#eff4ec',
      surface: '#e2eadc',
      sidebar: '#dae5d3',
      card: '#fafcf8',
      text: '#22301f',
      textMuted: '#506349',
      button: '#4a7043',
      link: '#36662e',
      border: '#c6d5be',
      accent: '#6b9561',
    },
  },
  {
    id: 'rose',
    name: 'Rose Pink',
    palette: {
      background: '#fdf1f4',
      surface: '#f9e3e9',
      sidebar: '#f6dbe3',
      card: '#fffafb',
      text: '#3d1e29',
      textMuted: '#7e4f60',
      button: '#b83a64',
      link: '#a52b55',
      border: '#efc7d3',
      accent: '#d9638a',
    },
  },
  {
    id: 'coffee',
    name: 'Coffee',
    palette: {
      background: '#231a15',
      surface: '#2e231c',
      sidebar: '#291f19',
      card: '#352921',
      text: '#f0e4d7',
      textMuted: '#bda692',
      button: '#c08552',
      link: '#e3ab78',
      border: '#4b3a2f',
      accent: '#d39a66',
    },
  },
  {
    id: 'ocean',
    name: 'Ocean Blue',
    palette: {
      background: '#0b2230',
      surface: '#11303f',
      sidebar: '#0e2937',
      card: '#153747',
      text: '#e0f1f7',
      textMuted: '#94b8c7',
      button: '#14789b',
      link: '#6fd0ee',
      border: '#235064',
      accent: '#3fb4d6',
    },
  },
  {
    id: 'nordic',
    name: 'Nordic',
    palette: {
      background: '#2e3440',
      surface: '#363d4b',
      sidebar: '#323946',
      card: '#3b4252',
      text: '#eceff4',
      textMuted: '#b9c2d2',
      button: '#88c0d0',
      link: '#9fd3e2',
      border: '#4c566a',
      accent: '#81a1c1',
    },
  },
  {
    id: 'peach',
    name: 'Peach',
    palette: {
      background: '#fff4ec',
      surface: '#ffe7d8',
      sidebar: '#fde0ce',
      card: '#fffcfa',
      text: '#40261a',
      textMuted: '#805640',
      button: '#bf4f26',
      link: '#a8431d',
      border: '#f4cdb6',
      accent: '#ee8459',
    },
  },
  {
    id: 'amoled',
    name: 'AMOLED Black',
    palette: {
      background: '#000000',
      surface: '#0d0d0f',
      sidebar: '#070708',
      card: '#131316',
      text: '#ededf0',
      textMuted: '#9d9da6',
      button: '#e4e4e9',
      link: '#8ab4ff',
      border: '#27272c',
      accent: '#a9a9b8',
    },
  },
];

const byId = new Map(BUILTIN_THEMES.map((t) => [t.id, t]));

export const isBuiltIn = (id: string): boolean => byId.has(id);

/** Returns null for "original" and for ids that no longer exist. */
export const findTheme = (id: string, custom: readonly Theme[] = []): Theme | null =>
  byId.get(id) ?? custom.find((t) => t.id === id) ?? null;

export const themeName = (id: string, custom: readonly Theme[] = []): string => findTheme(id, custom)?.name ?? 'Original';
