/** The same colours and type as the website, so the two feel like one product. */
export const colors = {
  deep: '#10283b',
  panel: '#143249',
  raised: '#1b405b',
  field: '#0a1f30',
  rim: '#35607a',
  bone: '#f8f1dc',
  mist: '#b4cdd6',
  gold: '#f5b841',
  goldDeep: '#a8741c',
  danger: '#ff6b57',
  good: '#7ce38b',
  sea: '#1d6280',
  scrim: 'rgba(5, 14, 22, 0.62)',
} as const;

export const fonts = {
  body: 'Figtree_400Regular',
  semibold: 'Figtree_600SemiBold',
  bold: 'Figtree_700Bold',
  display: 'BricolageGrotesque_800ExtraBold',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;

/** The smallest comfortable touch target on both platforms. */
export const TOUCH = 48;

/** How long things move. Short, so the app never feels like it is waiting on an animation. */
export const motion = { quick: 140, base: 220, slow: 360 } as const;

/** The floating tab bar: its height and how far it hovers above the bottom edge. */
export const TABBAR = { height: 68, gap: 12, side: 16 } as const;

/** Widest a column of content gets, so phones fill the screen and tablets do not stretch lines. */
export const CONTENT_WIDTH = 720;
/** Widest the two-column tablet layout gets, and the side rail that replaces the bottom bar there. */
export const WIDE_WIDTH = 1080;
export const RAIL = { width: 84, gap: 16 } as const;

/** Soft lift for things that float above the page. A dark theme needs a strong, low shadow to show. */
export const lift = {
  shadowColor: '#000',
  shadowOpacity: 0.35,
  shadowRadius: 18,
  shadowOffset: { width: 0, height: 8 },
  elevation: 12,
} as const;
