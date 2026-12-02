import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { buildDepot, claim, sweep } from '../game/actions';
import { cells, players, useGame } from '../game/store';
import { useEnergy } from '../game/useEnergy';
import { colors, lift, radius, space } from '../theme';
import { Button, IconButton, Row } from './base';
import { T } from './text';

/**
 * What you can do with the hexagon you tapped, as a card that sits above the tab bar so the map
 * stays visible. The server decides every move, and says why when it refuses.
 */
export function CellCard({ cell, bottom, onClose }: { cell: string; bottom: number; onClose: () => void }) {
  const me = useGame((s) => s.me);
  const status = useGame((s) => s.status);
  const energy = useEnergy();
  useGame((s) => s.revision);
  const record = cells.get(cell);
  const owner = record ? players.get(record.owner) : undefined;
  const mine = !!me && record?.owner === me.id;
  const founding = !!me && !me.capital;
  const cost = energy ? `${energy.spendable} energy and supplies ready` : '';

  return (
    <Animated.View
      entering={FadeInDown.duration(200)}
      exiting={FadeOutDown.duration(140)}
      style={[
        {
          position: 'absolute',
          left: space.lg,
          right: space.lg,
          bottom,
          maxWidth: 520,
          alignSelf: 'center',
          backgroundColor: colors.panel,
          borderRadius: radius.xl,
          borderWidth: 1,
          borderColor: colors.rim,
          padding: space.lg,
          gap: space.md,
        },
        lift,
      ]}
    >
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ flex: 1, gap: space.md }}>
          <View
            style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: owner?.color ?? colors.rim }}
          />
          <View style={{ flex: 1 }}>
            <T v="heading" numberOfLines={1}>
              {mine ? 'Your land' : owner ? `${owner.name}’s land` : 'Wild land'}
            </T>
            <T v="small">
              {record
                ? `${record.wall ? `Wall ${record.wall}. ` : ''}${record.depot ? 'Depot. ' : ''}${record.supply === 0 ? 'Cut off from its capital.' : 'Supplied.'}`
                : 'Nobody holds this hexagon yet.'}
            </T>
          </View>
        </Row>
        <IconButton icon="close" label="Close" onPress={onClose} />
      </Row>
      {status !== 'online' ? (
        <T v="small">
          <Ionicons name="cloud-offline" size={13} color={colors.danger} /> Reconnecting to the world…
        </T>
      ) : mine ? (
        <Row>
          <Button
            label="Sweep"
            icon="sparkles"
            variant="secondary"
            onPress={() => sweep(cell)}
            style={{ flex: 1 }}
          />
          <Button
            label="Build depot"
            icon="home"
            variant="secondary"
            onPress={() => buildDepot(cell)}
            style={{ flex: 1 }}
          />
        </Row>
      ) : (
        <Button
          label={founding ? 'Found your capital here' : owner ? 'Capture' : 'Claim'}
          icon={founding ? 'flag' : 'add-circle'}
          onPress={() => claim(cell)}
        />
      )}
      {cost ? <T v="small">{cost}</T> : null}
    </Animated.View>
  );
}
