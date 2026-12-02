import type { Avatar as AvatarData } from '@hexhold/shared';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { colors, radius, space } from '../theme';
import { Avatar } from './Avatar';
import { HexField } from './HexField';
import { T } from './text';

/**
 * The top of a profile: a band in the player's own colour with the honeycomb behind it, and their
 * figure standing on its edge. Used for you and for everyone else, so a profile always looks like one.
 */
export function ProfileHero({
  name,
  color,
  avatar,
  subtitle,
  motto,
  children,
}: {
  name: string;
  color: string;
  avatar: AvatarData | null;
  subtitle: string;
  motto?: string;
  children?: ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: colors.panel,
        borderRadius: radius.xl,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: colors.rim,
      }}
    >
      <View style={{ height: 92, backgroundColor: color, opacity: 0.92 }}>
        <HexField width="100%" height={92} size={22} tint="#ffffff" opacity={0.28} />
      </View>
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.sm }}>
        <View
          style={{
            marginTop: -44,
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
          }}
        >
          <View
            style={{
              borderRadius: 52,
              borderWidth: 4,
              borderColor: colors.panel,
              backgroundColor: colors.panel,
            }}
          >
            <Avatar avatar={avatar} size={88} />
          </View>
          <View style={{ paddingBottom: 6 }}>{children}</View>
        </View>
        <T v="display" numberOfLines={1} adjustsFontSizeToFit>
          {name}
        </T>
        <T v="small">{subtitle}</T>
        {motto ? <T style={{ fontStyle: 'italic', color: colors.bone }}>“{motto}”</T> : null}
      </View>
    </View>
  );
}
