import { type Avatar as AvatarData, type Emote, avatarSvg } from '@hexhold/shared';
import { memo, useMemo } from 'react';
import { SvgXml } from 'react-native-svg';

/**
 * A player's figure, drawn from the same shapes as the website, so a fox with a scarf looks the
 * same on every device. Falls back to nothing if the figure data is missing.
 */
export const Avatar = memo(function Avatar({
  avatar,
  size = 48,
  emote = null,
}: { avatar: AvatarData | null | undefined; size?: number; emote?: Emote | null }) {
  const xml = useMemo(() => (avatar ? avatarSvg(avatar, { emote, size }) : null), [avatar, emote, size]);
  if (!xml) return null;
  return (
    <SvgXml xml={xml} width={size} height={size} accessibilityElementsHidden importantForAccessibility="no" />
  );
});
