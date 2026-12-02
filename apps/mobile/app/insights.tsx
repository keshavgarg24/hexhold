import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { api } from '../src/api/client';
import { minutes } from '../src/lib/format';
import { colors, radius, space } from '../src/theme';
import { Card, CardSkeleton, Empty, Header, Load, Row, Screen, Section, Stat, T } from '../src/ui';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const hourName = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? ' am' : ' pm'}`;
const percent = (n: number) => `${Math.round(n * 100)}%`;

/** A row of bars, the tallest one filling the height. Colour marks the best bar. */
function Bars({ values, labels }: { values: number[]; labels: (i: number) => string | null }) {
  const top = Math.max(1, ...values);
  const best = values.indexOf(Math.max(...values));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 96, gap: 3 }}>
      {values.map((value, i) => (
        <View
          key={labels(i) ?? i}
          style={{ flex: 1, alignItems: 'center', gap: 4, justifyContent: 'flex-end', height: '100%' }}
        >
          <View
            accessibilityLabel={`${labels(i) ?? i}: ${minutes(value)}`}
            style={{
              width: '100%',
              height: Math.max(3, (value / top) * 72),
              borderRadius: 4,
              backgroundColor: i === best && value > 0 ? colors.gold : colors.sea,
            }}
          />
          <T v="small" style={{ fontSize: 10, lineHeight: 12 }}>
            {labels(i) ?? ' '}
          </T>
        </View>
      ))}
    </View>
  );
}

export default function Insights() {
  const query = useQuery({ queryKey: ['insights'], queryFn: api.insights });
  return (
    <Screen
      header={<Header title="Your rhythm" />}
      onRefresh={() => void query.refetch()}
      refreshing={query.isRefetching}
    >
      <Load
        query={query}
        skeleton={
          <>
            <CardSkeleton lines={4} />
            <CardSkeleton lines={4} />
          </>
        }
      >
        {(data) =>
          data.sessions === 0 ? (
            <Empty title="No sessions yet" icon="stats-chart-outline">
              Finish a few focus sessions and your best hours and days show up here.
            </Empty>
          ) : (
            <>
              <Card>
                <Row>
                  <Stat value={data.sessions} label="sessions, 90 days" />
                  <Stat value={`${Math.round(data.averageMinutes)} min`} label="average length" />
                </Row>
                <Row>
                  <Stat value={percent(data.finishedShare)} label="finished" tint={colors.good} />
                  <Stat value={percent(data.goalsReachedShare)} label="goals reached" tint={colors.gold} />
                </Row>
                {data.bestHour !== null ? (
                  <T v="small">You focus most around {hourName(data.bestHour)}.</T>
                ) : null}
              </Card>
              <Section title="By hour of the day">
                <Card>
                  <Bars
                    values={data.byHour}
                    labels={(i) => (i % 6 === 0 ? hourName(i).replace(' ', '') : null)}
                  />
                </Card>
              </Section>
              <Section title="By day of the week">
                <Card>
                  <Bars values={data.byWeekday} labels={(i) => DAYS[i] ?? null} />
                </Card>
              </Section>
              <Card>
                <Row>
                  <Stat value={data.distractionsPerHour.toFixed(1)} label="distractions an hour" />
                  <Stat
                    value={data.checksAnsweredShare === null ? 'None yet' : percent(data.checksAnsweredShare)}
                    label="presence checks answered"
                  />
                </Row>
                <Row>
                  <Stat value={percent(data.verifiedShare)} label="time verified" />
                  <Stat
                    value={data.averageRating === null ? 'None yet' : data.averageRating.toFixed(1)}
                    label="average rating"
                  />
                </Row>
              </Card>
            </>
          )
        }
      </Load>
    </Screen>
  );
}
