/** Phones, big phones and foldables, then tablets. Decided by width, not by the device's name. */
export type SizeClass = 'compact' | 'medium' | 'expanded';

export const sizeClassOf = (width: number): SizeClass =>
  width >= 900 ? 'expanded' : width >= 600 ? 'medium' : 'compact';
