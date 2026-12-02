/*
 * Draws a player's figure as SVG. Every input is an index into a fixed list, so the
 * markup can only ever contain what is written here.
 */
import {
  type Avatar,
  BACKDROPS,
  COATS,
  EXTRAS,
  EYES,
  type Emote,
  FIGURES,
  HATS,
  MOUTHS,
  OUTFITS,
  PROPS,
  SCENES,
  SKIES,
} from '@hexhold/shared';

const INK = '#231a12';
const CREAM = '#fbf5e3';

function shade(hex: string, amount: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const mix = (channel: number) => {
    const target = amount < 0 ? 0 : 255;
    return Math.round(channel + (target - channel) * Math.abs(amount));
  };
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map(mix) as [
    number,
    number,
    number,
  ];
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

const circle = (x: number, y: number, r: number, fill: string, extra = '') =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
const oval = (x: number, y: number, rx: number, ry: number, fill: string, extra = '') =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" ${extra}/>`;
const path = (d: string, fill: string, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const line = (d: string, color = INK, width = 2.4) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

const OUTLINES: Record<(typeof BACKDROPS)[number], string> = {
  hex: 'M50 2 92 26v48L50 98 8 74V26z',
  circle: 'M50 2a48 48 0 1 1-.1 0z',
  shield: 'M10 8h80v46c0 24-18 36-40 44C28 90 10 78 10 54z',
  banner: 'M12 2h76v96L50 82 12 98z',
  diamond: 'M50 1 99 50 50 99 1 50z',
  squircle: 'M22 3h56c13 0 19 6 19 19v56c0 13-6 19-19 19H22C9 97 3 91 3 78V22C3 9 9 3 22 3z',
};

function scene(name: (typeof SCENES)[number], sky: string): string {
  const dark = shade(sky, -0.28);
  const light = shade(sky, 0.25);
  switch (name) {
    case 'mountains':
      return path('M0 78 26 46l16 20 18-30 40 46v20H0z', dark) + path('m53 47 7-11 9 11-7-3z', CREAM);
    case 'waves':
      return [68, 80, 92].map((y) => line(`M0 ${y}q12-8 25 0t25 0 25 0 25 0`, light, 4)).join('');
    case 'forest':
      return (
        [12, 28, 74, 90].map((x, i) => path(`m${x} ${46 + (i % 2) * 8} 13 34H${x - 13}z`, dark)).join('') +
        path('M0 80h100v20H0z', dark)
      );
    case 'dunes':
      return path('M0 76q26-18 52 0t48-4v28H0z', light) + path('M0 90q30-16 58 0t42-2v12H0z', dark);
    case 'stars':
      return [
        [18, 20],
        [80, 16],
        [88, 46],
        [12, 52],
        [66, 8],
        [30, 8],
      ]
        .map(([x, y]) =>
          path(`m${x} ${(y as number) - 4} 1.5 3 3 1-3 1.500-1.500 3-1.500-3-3-1.500 3-1z`, CREAM),
        )
        .join('');
    case 'rays':
      return Array.from({ length: 10 }, (_, i) =>
        path('M50 50 44-20h12z', light, `opacity=".5" transform="rotate(${i * 36} 50 50)"`),
      ).join('');
    case 'grid':
      return [20, 40, 60, 80].map((v) => line(`M${v} 0v100M0 ${v}h100`, dark, 1.2)).join('');
    default:
      return '';
  }
}

type Figure = (typeof FIGURES)[number];

/** What sits behind the head: ears, antlers, manes and the like. */
function behind(figure: Figure, coat: string): string {
  const dark = shade(coat, -0.3);
  const ears = (d1: string, d2: string, fill = coat) => path(d1, fill) + path(d2, fill);
  switch (figure) {
    case 'fox':
    case 'wolf':
      return (
        ears('M28 40 24 12l22 18z', 'M72 40l4-28-22 18z') +
        ears('M31 33 29 20l11 10z', 'M69 33l2-13-11 10z', figure === 'fox' ? CREAM : dark)
      );
    case 'cat':
    case 'tiger':
      return (
        ears('M29 40 28 17l19 14z', 'M71 40l1-23-19 14z') +
        ears('M32 33l-1-9 9 7z', 'M68 33l1-9-9 7z', '#e8a0a0')
      );
    case 'bear':
    case 'panda':
      return ears('M33 22a10 10 0 1 0 .1 0z', 'M67 22a10 10 0 1 0 .1 0z', figure === 'panda' ? INK : coat);
    case 'koala':
      return (
        circle(27, 36, 14, coat) +
        circle(73, 36, 14, coat) +
        circle(27, 36, 7, CREAM) +
        circle(73, 36, 7, CREAM)
      );
    case 'rabbit':
      return (
        oval(39, 19, 7, 20, coat) +
        oval(61, 19, 7, 20, coat) +
        oval(39, 20, 3, 14, '#f0b6b6') +
        oval(61, 20, 3, 14, '#f0b6b6')
      );
    case 'deer':
      return (
        line('M36 30 28 14m3 6-10-2M64 30l8-16m-3 6 10-2', '#8d6a45', 4) +
        ears('M28 44 14 36l18-2z', 'M72 44l14-8-18-2z')
      );
    case 'lion':
      return Array.from({ length: 14 }, (_, i) =>
        circle(50 + 26 * Math.cos((i / 14) * 6.283), 47 + 26 * Math.sin((i / 14) * 6.283), 9, dark),
      ).join('');
    case 'dragon':
      return (
        ears('M34 30 24 10l20 14z', 'M66 30l10-20-20 14z', CREAM) +
        path('M25 52 10 44l8 20z', dark) +
        path('M75 52l15-8-8 20z', dark)
      );
    case 'owl':
      return ears('M28 36 26 18l18 12z', 'M72 36l2-18-18 12z');
    case 'frog':
      return circle(35, 29, 12, coat) + circle(65, 29, 12, coat);
    case 'octopus':
      return [20, 33, 67, 80]
        .map((x, i) => line(`M${x + (x < 50 ? 10 : -10)} 62q${i % 2 ? 6 : -6} 14 0 24`, coat, 8))
        .join('');
    case 'robot':
      return (
        line('M50 22V9', INK, 3) +
        circle(50, 9, 4.5, '#ff6b57') +
        path('M20 40h8v18h-8zM72 40h8v18h-8z', dark)
      );
    default:
      return '';
  }
}

function head(figure: Figure, coat: string): string {
  const dark = shade(coat, -0.28);
  const base =
    figure === 'robot'
      ? `<rect x="27" y="22" width="46" height="46" rx="10" fill="${coat}"/>`
      : oval(50, 46, 24, 23, coat);
  switch (figure) {
    case 'fox':
      return base + path('M27 50q12 2 23 14 11-12 23-14-3 20-23 20S30 70 27 50z', CREAM);
    case 'wolf':
    case 'lion':
    case 'bear':
    case 'koala':
    case 'deer':
    case 'tiger':
    case 'cat':
      return (
        base +
        oval(50, 56, 12, 9, CREAM) +
        (figure === 'tiger' ? line('M50 24v9M40 26l3 8M60 26l-3 8M27 46h8M73 46h-8', INK, 2.6) : '')
      );
    case 'owl':
      return base + circle(40, 43, 10, CREAM) + circle(60, 43, 10, CREAM);
    case 'penguin':
      return (
        oval(50, 46, 24, 23, '#232c3a') + path('M33 44q3-14 17-5 14-9 17 5 1 22-17 24-18-2-17-24z', CREAM)
      );
    case 'panda':
      return (
        oval(50, 46, 24, 23, '#f7f5ee') +
        oval(40, 43, 8, 9, INK, 'transform="rotate(25 40 43)"') +
        oval(60, 43, 8, 9, INK, 'transform="rotate(-25 60 43)"')
      );
    case 'yeti':
      return oval(50, 46, 27, 25, '#eef4f6') + oval(50, 49, 17, 16, coat);
    case 'robot':
      return `${base}<rect x="33" y="33" width="34" height="24" rx="7" fill="#cfe6ee"/>`;
    case 'dragon':
      return (
        base +
        oval(50, 57, 13, 8, shade(coat, 0.2)) +
        circle(45, 55, 1.6, INK) +
        circle(55, 55, 1.6, INK) +
        path('m44 24 6-9 6 9z', dark)
      );
    case 'astronaut':
      return circle(50, 46, 28, '#eef0f4') + oval(50, 47, 21, 19, '#2b4a66') + oval(50, 48, 17, 16, coat);
    case 'ghost':
      return path('M26 48c0-32 48-32 48 0v24l-8-6-8 6-8-6-8 6-8-6-8 6z', shade(coat, 0.45));
    default:
      return base;
  }
}

function eyes(kind: (typeof EYES)[number], dark: boolean): string {
  const ink = dark ? INK : INK;
  const both = (draw: (x: number) => string) => draw(41) + draw(59);
  switch (kind) {
    case 'happy':
      return both((x) => line(`M${x - 4} 44q4-6 8 0`, ink));
    case 'wink':
      return circle(41, 43, 3.2, ink) + line('M55 43q4-5 8 0', ink);
    case 'sleepy':
      return both((x) => line(`M${x - 4} 43h8`, ink));
    case 'wide':
      return both(
        (x) => circle(x, 43, 5.2, CREAM, `stroke="${ink}" stroke-width="1.600"`) + circle(x, 43, 2.4, ink),
      );
    case 'focused':
      return both((x) => circle(x, 45, 2.8, ink)) + line('M35 37l11 3M65 37l-11 3', ink);
    case 'stars':
      return both((x) =>
        path(
          `m${x} 37 1.800 4 4.400.5-3.300 3 1 4.500-3.900-2.300-3.900 2.300 1-4.500-3.300-3 4.400-.5z`,
          '#f5b841',
          `stroke="${ink}" stroke-width="1"`,
        ),
      );
    case 'hearts':
      return both((x) => path(`M${x} 48c-9-6-5-13 0-8 5-5 9 2 0 8z`, '#e5383b'));
    case 'cross':
      return both((x) => line(`M${x - 3.5} 40l7 7m0-7-7 7`, ink));
    case 'dizzy':
      return both((x) => line(`M${x} 43a1.500 1.500 0 1 1 2 2 4 4 0 1 1-6-3`, ink, 1.7));
    default:
      return both((x) => circle(x, 43, 3.2, ink) + circle(x + 1, 42, 1, CREAM));
  }
}

function mouth(kind: (typeof MOUTHS)[number]): string {
  switch (kind) {
    case 'grin':
      return path('M40 55q10 14 20 0z', INK) + path('M43 55h14l-2 3H45z', CREAM);
    case 'flat':
      return line('M43 59h14');
    case 'open':
      return oval(50, 60, 5, 6, INK) + oval(50, 63, 3, 2, '#e8737b');
    case 'tongue':
      return line('M41 56q9 8 18 0') + path('M47 60q3 11 9-1z', '#e8737b');
    case 'frown':
      return line('M42 62q8-8 16 0');
    case 'smirk':
      return line('M43 59q9 5 15-5');
    case 'whistle':
      return circle(53, 59, 3, INK) + line('M62 56l5-3m-5 8 6 1', INK, 1.6);
    case 'teeth':
      return (
        path('M40 55h20v6q-10 5-20 0z', CREAM, `stroke="${INK}" stroke-width="1.800"`) +
        line('M45 55v8M50 55v9M55 55v8', INK, 1.2)
      );
    case 'wavy':
      return line('M41 59q4-5 8 0t10 0');
    default:
      return line('M42 56q8 9 16 0');
  }
}

function outfit(kind: (typeof OUTFITS)[number], color: string): string {
  const dark = shade(color, -0.3);
  const body = path('M20 100c2-24 14-32 30-32s28 8 30 32z', color);
  switch (kind) {
    case 'scarf':
      return (
        body +
        path('M33 67q17 10 34 0l2 9q-19 11-38 0z', '#e5383b') +
        path('m60 74 8 22-10-2-4-18z', '#b9262a')
      );
    case 'jacket':
      return body + line('M50 76v24', dark, 3) + path('M38 70l12 14-16 2zM62 70 50 84l16 2z', dark);
    case 'hoodie':
      return body + line('M32 74q18 16 36 0', dark, 6) + line('M45 82v14M55 82v14', CREAM, 2);
    case 'armour':
      return (
        path('M20 100c2-24 14-32 30-32s28 8 30 32z', '#aab3bd') +
        path('M36 76h28l-5 20H41z', '#77828f') +
        circle(50, 84, 4, '#f5b841')
      );
    case 'cloak':
      return (
        path('M12 100c4-28 20-36 38-36s34 8 38 36z', dark) +
        path('M38 70h24l-12 30z', color) +
        circle(50, 72, 4, '#f5b841')
      );
    case 'vest':
      return body + path('M32 74 44 70l6 30H28zM68 74 56 70l-6 30h22z', dark);
    case 'suit':
      return (
        path('M20 100c2-24 14-32 30-32s28 8 30 32z', '#232c3a') +
        path('M40 69h20L50 92z', CREAM) +
        path('m50 73 4 5-4 20-4-20z', color)
      );
    case 'sweater':
      return body + [80, 88, 96].map((y) => line(`M24 ${y}q26 6 52 0`, dark, 2.6)).join('');
    case 'kimono':
      return body + line('M37 70l22 30M63 70 49 87', CREAM, 5) + line('M27 92h46', dark, 6);
    default:
      return body + line('M38 72v28M62 72v28', dark, 5) + path('M38 84h24v16H38z', dark);
  }
}

function hat(kind: (typeof HATS)[number], color: string): string {
  const dark = shade(color, -0.3);
  switch (kind) {
    case 'ranger':
      return (
        oval(50, 27, 32, 6, '#8d6a45') +
        path('M34 27q2-18 16-17 14-1 16 17z', '#a67f55') +
        line('M35 24h30', color, 3.5)
      );
    case 'beanie':
      return path('M28 32q2-24 22-24t22 24z', color) + line('M29 31h42', dark, 6) + circle(50, 8, 5, CREAM);
    case 'crown':
      return (
        path('M31 29V10l9 9 10-13 10 13 9-9v19z', '#f5b841', `stroke="${INK}" stroke-width="1.400"`) +
        circle(50, 22, 3, '#e5383b')
      );
    case 'captain':
      return (
        path('M29 28q0-20 21-20t21 20z', CREAM) +
        line('M29 28h42', '#232c3a', 7) +
        circle(50, 20, 4, '#f5b841')
      );
    case 'wizard':
      return path('M30 29 52 0l18 29z', color) + oval(50, 29, 28, 5, dark) + circle(51, 15, 2.6, '#ffd45c');
    case 'helmet':
      return path('M26 36q0-28 24-28t24 28l-8-5H34z', '#aab3bd') + line('M50 9v20', '#77828f', 4);
    case 'cap':
      return path('M30 31q2-21 20-21t20 21z', color) + path('M52 28h32l-4 7H56z', dark);
    case 'flower':
      return (
        [0, 72, 144, 216, 288]
          .map((a) =>
            circle(
              68 + 7 * Math.cos((a * Math.PI) / 180),
              24 + 7 * Math.sin((a * Math.PI) / 180),
              5.5,
              '#ff8fb1',
            ),
          )
          .join('') + circle(68, 24, 4, '#ffd45c')
      );
    case 'headphones':
      return (
        line('M25 48q-2-36 25-36t25 36', '#232c3a', 5) +
        oval(25, 49, 6, 10, color) +
        oval(75, 49, 6, 10, color)
      );
    case 'tophat':
      return (
        path('M35 4h30v23H35z', '#232c3a') + oval(50, 28, 26, 5, '#232c3a') + line('M36 22h28', color, 5)
      );
    case 'bandana':
      return (
        path('M27 34q4-22 23-22t23 22q-23-9-46 0z', color) +
        path('m71 31 14 3-10 8z', dark) +
        circle(44, 22, 2, CREAM) +
        circle(58, 24, 2, CREAM)
      );
    case 'viking':
      return (
        path('M29 31q1-22 21-22t21 22z', '#9aa3ad') +
        path('M31 24Q14 22 17 6q4 12 18 11zM69 24q17-2 14-18-4 12-18 11z', CREAM) +
        line('M29 31h42', '#6f4631', 5)
      );
    case 'party':
      return (
        path('m36 28 17-27 11 28z', color) +
        circle(53, 3, 4, '#ffd45c') +
        line('M42 19l17 5M47 11l10 3', CREAM, 2.6)
      );
    case 'graduate':
      return (
        path('M50 6 82 18 50 30 18 18z', '#232c3a') +
        path('M34 24v9q16 7 32 0v-9L50 30z', '#232c3a') +
        line('M76 20v14', '#f5b841', 2.4)
      );
    case 'pirate':
      return (
        path('M20 30q8-4 12-8 4-17 18-17t18 17q4 4 12 8-30 8-60 0z', '#232c3a') +
        circle(50, 18, 4, CREAM) +
        line('M43 24l14 5m0-5-14 5', CREAM, 1.8)
      );
    case 'chef':
      return (
        circle(38, 16, 11, CREAM) +
        circle(62, 16, 11, CREAM) +
        circle(50, 11, 13, CREAM) +
        path('M36 16h28v15H36z', CREAM)
      );
    case 'halo':
      return oval(50, 9, 20, 5.5, 'none', 'stroke="#ffd45c" stroke-width="4"');
    default:
      return '';
  }
}

function extra(kind: (typeof EXTRAS)[number]): string {
  switch (kind) {
    case 'glasses':
      return (
        circle(41, 43, 7.5, 'none', `stroke="${INK}" stroke-width="1.800"`) +
        circle(59, 43, 7.5, 'none', `stroke="${INK}" stroke-width="1.800"`) +
        line('M48.500 43h3', INK, 1.8)
      );
    case 'shades':
      return path('M32 39h16v5q-3 6-9 5t-7-10zM52 39h16q-1 9-7 10t-9-5z', INK) + line('M47 41h6', INK, 2);
    case 'monocle':
      return (
        circle(59, 43, 8, 'none', 'stroke="#f5b841" stroke-width="2"') +
        line('M66 47q4 12 0 22', '#f5b841', 1.2)
      );
    case 'goggles':
      return (
        line('M27 40h46', '#6f4631', 4) +
        circle(41, 42, 8, '#9bd6e8', 'stroke="#6f4631" stroke-width="3"') +
        circle(59, 42, 8, '#9bd6e8', 'stroke="#6f4631" stroke-width="3"')
      );
    case 'moustache':
      return path('M50 54q-6-5-12 0t-8-1q3 9 11 7t9-4q1 2 9 4t11-7q-2 6-8 1t-12 0z', '#4a3526');
    case 'freckles':
      return [
        [34, 52],
        [38, 55],
        [33, 57],
        [66, 52],
        [62, 55],
        [67, 57],
      ]
        .map(([x, y]) => circle(x as number, y as number, 1.2, '#8d4f2a'))
        .join('');
    case 'blush':
      return oval(34, 53, 5, 3, '#ff7a8a', 'opacity=".6"') + oval(66, 53, 5, 3, '#ff7a8a', 'opacity=".6"');
    case 'eyepatch':
      return line('M28 32 72 52', INK, 2) + oval(59, 43, 7.5, 7, INK);
    case 'earring':
      return circle(27, 56, 3.5, 'none', 'stroke="#ffd45c" stroke-width="2"');
    case 'leaf':
      return path('M62 62q18-6 18-20-16 0-18 20z', '#5ea04a') + line('M60 64 76 46', '#2f6b32', 1.4);
    case 'scar':
      return line('M64 30l-7 24m-1-18 9 3m-11 5 9 3', '#b0453a', 1.8);
    default:
      return '';
  }
}

const PROP_ART: Record<(typeof PROPS)[number], string> = {
  none: '',
  flag: line('M5 24V2', INK, 2.4) + path('M6 3h18l-18 10z', '#e5383b'),
  heart: path('M13 23C-3 13 3-1 13 7c10-8 16 6 0 16z', '#e5383b'),
  coffee:
    path('M5 9h13v10q-6 7-13 0z', CREAM) +
    line('M18 11q8 1 0 7', CREAM, 2.4) +
    line('M9 6q-3-3 0-6m5 6q-3-3 0-6', CREAM, 1.8),
  book: path('M2 5q6-3 11 1v17q-5-4-11-1zM24 5q-6-3-11 1v17q5-4 11-1z', CREAM) + line('M13 6v17', INK, 1.4),
  trophy:
    path('M6 3h14v7q0 8-7 8t-7-8zM11 18h4v4h4v3H7v-3h4z', '#f5b841') +
    line('M6 6H2q0 7 6 7m12-7h4q0 7-6 7', '#f5b841', 2),
  zzz: line('M3 15h8L3 23h8M14 4h9l-9 9h9', CREAM, 2.6),
  bulb: circle(13, 10, 9, '#ffd45c') + path('M9 18h8v6H9z', '#9aa3ad'),
  fire:
    path('M13 1q12 11 8 19-3 6-8 6t-8-6q-3-7 4-12-1 7 4 7-4-7 0-14z', '#f77f00') +
    path('M13 14q6 6 0 11-6-5 0-11z', '#ffd45c'),
  star: path('m13 1 3.5 8 9 .8-7 6 2 9-7.500-5-7.500 5 2-9-7-6 9-.8z', '#ffd45c'),
  question: line('M7 9q0-7 7-7t6 7q0 4-6 7v2', CREAM, 3.6) + circle(14, 23, 2.4, CREAM),
  exclaim: line('M13 3v13', '#ffd45c', 5) + circle(13, 23, 3, '#ffd45c'),
  music: line('M9 20V5l13-3v15', CREAM, 2.6) + circle(6, 20, 3.8, CREAM) + circle(19, 17, 3.8, CREAM),
  map: path('m2 5 8-3 7 3 8-3v19l-8 3-7-3-8 3z', CREAM) + line('M7 18q6-12 12-6', '#e5383b', 2),
  compass: circle(13, 13, 11, CREAM) + path('m13 4 3 9h-6z', '#e5383b') + path('m13 22-3-9h6z', INK),
  sword: line('M5 21 22 4', '#cfd6de', 4) + line('m5 14 8 8M3 24l4-4', '#8d6a45', 3),
  shield: path('M3 3h20v9q0 10-10 13Q3 22 3 12z', '#3a56e8') + line('M13 6v15M7 12h12', CREAM, 2.4),
  check: circle(13, 13, 12, '#3f9a4f') + line('m7 13 4 5 8-10', CREAM, 3.4),
  clock: circle(13, 13, 11, CREAM) + line('M13 7v6l5 3', INK, 2.4),
  rocket:
    path('M13 1q9 8 5 18H8Q4 9 13 1z', CREAM) +
    circle(13, 10, 3, '#3a56e8') +
    path('m8 14-5 8 6-3zm10 0 5 8-6-3z', '#e5383b') +
    path('m10 20 3 6 3-6z', '#f77f00'),
  gift:
    path('M3 10h20v14H3z', '#e5383b') +
    line('M13 10v14M3 14h20', '#ffd45c', 2.6) +
    line('M13 10Q4 8 7 3t6 7q3-12 6-7t-6 7', '#ffd45c', 2),
  umbrella:
    path('M1 13Q3 2 13 2t12 11q-3-3-6 0-3-3-6 0-3-3-6 0-3-3-6 0z', '#8338ec') +
    line('M13 13v9q0 4-4 3', CREAM, 2),
};

export interface ArtOptions {
  /** Replaces the face and adds a prop. */
  emote?: Emote | null;
  size?: number;
}

export function avatarSvg(avatar: Avatar, { emote = null, size = 64 }: ArtOptions = {}): string {
  const figure = FIGURES[avatar.figure] ?? 'explorer';
  const coat = COATS[avatar.coat] ?? '#f2c9a0';
  const sky = SKIES[avatar.sky] ?? '#1d6280';
  const outline = OUTLINES[BACKDROPS[avatar.backdrop] ?? 'hex'];
  // Clothes and hats take a colour that stands apart from the backdrop.
  const cloth = SKIES[(avatar.sky + 3 + (avatar.outfit % 4)) % SKIES.length] ?? '#e5383b';
  const clip = `a${avatar.backdrop}`;
  const face =
    eyes(EYES[emote?.eyes ?? avatar.eyes] ?? 'round', false) +
    mouth(MOUTHS[emote?.mouth ?? avatar.mouth] ?? 'smile');
  const prop = emote ? PROP_ART[PROPS[emote.prop] ?? 'none'] : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true"><defs><clipPath id="${clip}"><path d="${outline}"/></clipPath></defs><g clip-path="url(#${clip})"><path d="M0 0h100v100H0z" fill="${sky}"/>${scene(SCENES[avatar.scene] ?? 'plain', sky)}<g class="figure">${outfit(OUTFITS[avatar.outfit] ?? 'scarf', cloth)}${behind(figure, coat)}${head(figure, coat)}${face}${extra(EXTRAS[avatar.extra] ?? 'none')}${hat(HATS[avatar.hat] ?? 'none', cloth)}</g></g><path d="${outline}" fill="none" stroke="${CREAM}" stroke-width="3"/>${
    prop
      ? `<g transform="translate(68 66) scale(1.15)"><circle cx="13" cy="13" r="17" fill="#10283b" opacity=".85"/>${prop}</g>`
      : ''
  }</svg>`;
}
