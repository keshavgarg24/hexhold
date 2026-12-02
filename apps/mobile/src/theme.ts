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
} as const;

export const fonts = {
  body: 'Figtree_400Regular',
  semibold: 'Figtree_600SemiBold',
  bold: 'Figtree_700Bold',
  display: 'BricolageGrotesque_800ExtraBold',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 14, lg: 20, pill: 999 } as const;

/** The smallest comfortable touch target on both platforms. */
export const TOUCH = 48;
