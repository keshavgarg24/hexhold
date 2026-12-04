/** A room link opened before the player had signed in, followed once they have. */
let pending: string | null = null;

export const keepLink = (path: string) => {
  pending = path;
};

export const takePendingLink = () => {
  const path = pending;
  pending = null;
  return path;
};
