import { type FoundPlace, PLACE_KINDS, countryName, parseCoordinates } from '@hexhold/shared';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';
import { searchPlaces, warmSearch } from '../src/lib/places';
import { useMapTarget } from '../src/state/map';
import { Button, Empty, Field, Header, ListRow, Notice, Screen, T } from '../src/ui';

const zoomFor = (kind: number) => {
  const id = PLACE_KINDS[kind]?.id;
  return id === 'country' ? 4.2 : id === 'region' ? 6 : id === 'capital' || id === 'city' ? 10.5 : 12;
};

export default function Search() {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<FoundPlace[]>([]);
  const [status, setStatus] = useState<'idle' | 'searching' | 'done' | 'failed'>('idle');

  useEffect(warmSearch, []);
  useEffect(() => {
    const wanted = query.trim();
    if (wanted.length < 2 || parseCoordinates(wanted)) {
      setFound([]);
      setStatus('idle');
      return;
    }
    setStatus('searching');
    let stale = false;
    const timer = setTimeout(() => {
      searchPlaces(wanted)
        .then((places) => {
          if (stale) return;
          setFound(places);
          setStatus('done');
        })
        .catch(() => {
          if (stale) return;
          setFound([]);
          setStatus('failed');
        });
    }, 120);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query]);

  const go = (lat: number, lng: number, zoom: number) => {
    Keyboard.dismiss();
    useMapTarget.getState().flyTo(lat, lng, zoom);
    router.dismissTo('/(tabs)/map');
  };
  const point = parseCoordinates(query);

  return (
    <Screen header={<Header title="Search places" />}>
      <Field
        label="Search places"
        value={query}
        onChangeText={setQuery}
        placeholder="City, village, mountain, landmark"
        autoFocus
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        maxLength={80}
      />
      {point ? (
        <Button label={`Go to ${point.lat}, ${point.lng}`} onPress={() => go(point.lat, point.lng, 12)} />
      ) : null}
      {status === 'failed' ? (
        <Notice tone="bad">Search could not load. Check your connection and try again.</Notice>
      ) : null}
      {found[0]?.similar ? <T v="label">No exact match. Similar names</T> : null}
      {found.map((p) => (
        <ListRow
          key={`${p.name}|${p.lat}|${p.lng}|${p.kind}`}
          title={p.name}
          detail={`${p.alias ? `Also called ${p.alias}. ` : ''}${[PLACE_KINDS[p.kind]?.name, countryName(p.country), p.population ? `${p.population.toLocaleString()} people` : ''].filter(Boolean).join(', ')}`}
          onPress={() => go(p.lat, p.lng, zoomFor(p.kind))}
        />
      ))}
      {status === 'done' && !found.length ? (
        <Empty title="Nothing found">
          Try fewer letters or another spelling. Add a country after a comma, as in “London, Canada”.
        </Empty>
      ) : null}
      {status === 'idle' && !point && query.length < 2 ? (
        <T v="small">Try a city, a mountain or a landmark. Coordinates such as 30.9, 75.85 work too.</T>
      ) : null}
    </Screen>
  );
}
