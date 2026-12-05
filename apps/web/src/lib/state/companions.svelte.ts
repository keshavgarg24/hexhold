/** Which of the two companions is open: shared music, or Pip. */
export const companions = $state({
  open: null as 'music' | 'ask' | null,
  /** True while a player is running, so its button can show it. */
  playing: false,
});

export const toggle = (which: 'music' | 'ask') => {
  companions.open = companions.open === which ? null : which;
};
