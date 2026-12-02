// Every map symbol is drawn here in code, in one painted style.
import type { LandTerrain } from '@hexhold/shared/map';
import { BANNER_COLORS } from '@hexhold/shared/palette';

type Ctx = CanvasRenderingContext2D;
type Painter = (ctx: Ctx) => void;

const SIZE = 64;
const SCALE = 2;
const INK = '#2b2018';

function shape(ctx: Ctx, points: [number, number][], fill: string) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function disc(ctx: Ctx, x: number, y: number, rx: number, ry: number, fill: string) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function stroke(ctx: Ctx, points: [number, number][], color: string, width: number) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

const shadow = (ctx: Ctx, x: number, y: number, width: number) =>
  disc(ctx, x + 2, y + 1, width, width * 0.36, 'rgba(13, 40, 38, 0.24)');

function pine(ctx: Ctx, x: number, y: number, s: number) {
  shadow(ctx, x, y, s * 0.46);
  ctx.fillStyle = '#6b4a31';
  ctx.fillRect(x - 1, y - s * 0.22, 2, s * 0.26);
  for (const [lift, half] of [
    [0.14, 0.46],
    [0.44, 0.36],
  ] as const) {
    const base = y - s * lift;
    shape(
      ctx,
      [
        [x, base - s * 0.6],
        [x - s * half, base],
        [x, base + 1],
      ],
      '#2c6b52',
    );
    shape(
      ctx,
      [
        [x, base - s * 0.6],
        [x, base + 1],
        [x + s * half, base],
      ],
      '#1d4d3b',
    );
  }
}

function broadleaf(ctx: Ctx, x: number, y: number, r: number, light: string, dark: string) {
  shadow(ctx, x, y, r * 1.1);
  ctx.fillStyle = '#6b4a31';
  ctx.fillRect(x - 1, y - r, 2, r);
  disc(ctx, x, y - r * 1.5, r, r * 0.95, dark);
  disc(ctx, x - r * 0.25, y - r * 1.75, r * 0.68, r * 0.62, light);
}

function palm(ctx: Ctx, x: number, y: number, s: number) {
  shadow(ctx, x, y, s * 0.4);
  stroke(
    ctx,
    [
      [x, y],
      [x + 1.5, y - s * 0.55],
      [x + 3, y - s * 0.8],
    ],
    '#7a5534',
    2.2,
  );
  const top: [number, number] = [x + 3, y - s * 0.82];
  for (const [dx, dy] of [
    [-9, 4],
    [-7, -4],
    [1, -7],
    [8, -3],
    [9, 5],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(...top);
    ctx.quadraticCurveTo(top[0] + dx * 0.6, top[1] + dy - 4, top[0] + dx, top[1] + dy);
    ctx.quadraticCurveTo(top[0] + dx * 0.4, top[1] + dy * 0.2, ...top);
    ctx.fillStyle = dy < 0 ? '#3f9a4f' : '#1f6b38';
    ctx.fill();
  }
}

function tuft(ctx: Ctx, x: number, y: number, color: string) {
  stroke(
    ctx,
    [
      [x - 4, y - 5],
      [x, y],
      [x + 4, y - 6],
    ],
    color,
    1.6,
  );
  stroke(
    ctx,
    [
      [x, y],
      [x, y - 7],
    ],
    color,
    1.6,
  );
}

function peakShape(ctx: Ctx, x: number, base: number, half: number, height: number, snow: number) {
  const tip: [number, number] = [x, base - height];
  shape(ctx, [tip, [x - half, base - 2], [x - 1, base + 3]], '#b4b6c4');
  shape(ctx, [tip, [x - 1, base + 3], [x + half, base - 3]], '#6f7389');
  const drop = height * snow;
  const spread = half * snow;
  shape(
    ctx,
    [
      tip,
      [x - spread, base - height + drop],
      [x - spread * 0.3, base - height + drop * 0.7],
      [x + 1, base - height + drop * 1.1],
    ],
    '#fdfaf0',
  );
  shape(ctx, [tip, [x + 1, base - height + drop * 1.1], [x + spread, base - height + drop * 0.9]], '#d9dbe6');
}

function mound(ctx: Ctx, x: number, y: number, r: number, light: string, dark: string) {
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.75, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = light;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x, y - r * 0.75);
  ctx.quadraticCurveTo(x + r * 1.1, y - r * 0.55, x + r, y);
  ctx.lineTo(x + r * 0.2, y);
  ctx.fillStyle = dark;
  ctx.fill();
}

function house(ctx: Ctx, x: number, y: number, w: number, h: number, roof: string) {
  shadow(ctx, x + 1, y, w * 0.7);
  ctx.fillStyle = '#efe6cf';
  ctx.fillRect(x - w / 2, y - h, w / 2, h);
  ctx.fillStyle = '#bfb196';
  ctx.fillRect(x, y - h, w / 2, h);
  shape(
    ctx,
    [
      [x - w / 2 - 2, y - h],
      [x, y - h - w * 0.55],
      [x + w / 2 + 2, y - h],
    ],
    roof,
  );
  ctx.fillStyle = '#4a6076';
  ctx.fillRect(x - w / 4 - 1, y - h * 0.7, 3, 3.5);
  ctx.fillRect(x + w / 4 - 2, y - h * 0.7, 3, 3.5);
}

const steppeTufts =
  (color: string): Painter =>
  (c) => {
    tuft(c, 21, 33, color);
    tuft(c, 40, 27, color);
    tuft(c, 37, 46, color);
  };

/** Rows of crops: strips of alternating colour. */
function furrows(c: Ctx, x: number, y: number, colors: [string, string]) {
  for (let row = 0; row < 4; row++) {
    stroke(
      c,
      [
        [x - 11 + row * 2, y + row * 6],
        [x + 11 + row * 2, y - 4 + row * 6],
      ],
      colors[row % 2]!,
      2.6,
    );
  }
}

function reeds(c: Ctx, x: number, y: number) {
  disc(c, x, y + 2, 11, 3.4, '#6fb7c4');
  for (const [dx, height] of [
    [-6, 9],
    [-1, 13],
    [4, 8],
  ] as const) {
    stroke(
      c,
      [
        [x + dx, y + 2],
        [x + dx + 1, y - height],
      ],
      '#3f6b3a',
      1.6,
    );
    disc(c, x + dx + 1, y - height - 2, 1.5, 3.2, '#7a5230');
  }
}

const SCENERY: Record<LandTerrain, Painter> = {
  town: (c) => {
    house(c, 24, 42, 14, 12, '#c8553d');
    house(c, 42, 47, 12, 10, '#d9822f');
  },
  farmland: (c) => {
    furrows(c, 22, 24, ['#8f7a2c', '#e3d36b']);
    furrows(c, 42, 40, ['#4f7f33', '#a7bd4b']);
  },
  glacier: (c) => {
    peakShape(c, 32, 46, 19, 26, 1);
    stroke(
      c,
      [
        [27, 38],
        [31, 46],
        [29, 52],
      ],
      '#7fc3d8',
      2.4,
    );
  },
  larch: (c) => {
    pine(c, 22, 40, 0.8);
    pine(c, 40, 48, 0.95);
    disc(c, 33, 26, 2, 2, '#d8a83c');
  },
  broadleaf: (c) => {
    broadleaf(c, 23, 40, 9, '#7cb245', '#3e6b26');
    broadleaf(c, 42, 47, 8, '#92bf4c', '#4c7a2a');
  },
  evergreen: (c) => {
    broadleaf(c, 22, 38, 8, '#4f9a5c', '#225c36');
    broadleaf(c, 41, 46, 9, '#5aa765', '#2a6a3e');
    pine(c, 35, 30, 0.6);
  },
  openwoods: (c) => {
    broadleaf(c, 27, 38, 7, '#9cc05a', '#5d8334');
    tuft(c, 43, 47, '#6b8a38');
  },
  mountainforest: (c) => {
    peakShape(c, 36, 46, 17, 22, 0);
    pine(c, 21, 50, 0.65);
    pine(c, 45, 52, 0.55);
  },
  wetland: (c) => {
    reeds(c, 24, 34);
    reeds(c, 42, 48);
  },
  mangrove: (c) => {
    disc(c, 32, 48, 17, 5, '#5da6b4');
    for (const x of [23, 40]) {
      stroke(
        c,
        [
          [x - 5, 49],
          [x, 38],
          [x + 5, 49],
        ],
        '#5c3d24',
        1.8,
      );
      disc(c, x, 34, 9, 7, '#2f6f45');
    }
  },
  drylandscrub: (c) => {
    for (const [x, y] of [
      [22, 34],
      [42, 44],
      [29, 50],
    ] as const) {
      disc(c, x, y, 6, 3.6, '#8d8a45');
      disc(c, x - 2, y - 2, 3, 2.4, '#a7a258');
    }
  },
  barren: (c) => {
    mound(c, 25, 41, 10, '#bfb2a2', '#877866');
    mound(c, 43, 48, 7, '#b2a393', '#7c6e5f');
  },
  alpine: (c) => {
    peakShape(c, 40, 36, 11, 13, 1);
    tuft(c, 22, 44, '#5f7d3a');
    for (const [x, y] of [
      [30, 50],
      [43, 47],
      [19, 33],
    ] as const)
      disc(c, x, y, 1.8, 1.8, '#f2d7f0');
  },
  city: (c) => {
    house(c, 22, 38, 13, 12, '#c8553d');
    house(c, 41, 35, 11, 20, '#5b6c86');
    house(c, 31, 50, 15, 13, '#d9822f');
    house(c, 47, 49, 10, 9, '#c8553d');
  },
  meadow: (c) => {
    tuft(c, 22, 30, '#4f7f33');
    tuft(c, 43, 42, '#4f7f33');
    for (const [x, y] of [
      [33, 24],
      [19, 45],
      [44, 28],
    ] as const)
      disc(c, x, y, 1.6, 1.6, '#fbeaa8');
  },
  grassland: (c) => {
    for (const [x, y] of [
      [22, 34],
      [36, 30],
      [29, 46],
      [44, 43],
    ] as const) {
      stroke(
        c,
        [
          [x, y],
          [x + 1, y - 10],
        ],
        '#8f7a2c',
        1.4,
      );
      disc(c, x + 1, y - 11, 1.8, 4, '#e8c65a');
    }
  },
  subtropical: (c) => {
    broadleaf(c, 22, 40, 6, '#8ab84c', '#527f30');
    tuft(c, 39, 33, '#4f7f33');
    palm(c, 38, 50, 20);
  },
  coldwoods: (c) => {
    pine(c, 22, 40, 19);
    broadleaf(c, 41, 42, 7, '#74a14b', '#436e33');
    pine(c, 31, 52, 21);
  },
  woodland: (c) => {
    broadleaf(c, 22, 38, 8, '#78a84a', '#4b7c36');
    broadleaf(c, 42, 40, 7, '#78a84a', '#3f6c2f');
    broadleaf(c, 32, 50, 8.5, '#88b653', '#4b7c36');
  },
  monsoon: (c) => {
    palm(c, 24, 42, 24);
    broadleaf(c, 41, 44, 7.5, '#4aa351', '#25703a');
    palm(c, 33, 52, 22);
  },
  steppe: steppeTufts('#8d7433'),
  coldsteppe: steppeTufts('#7d7a52'),
  colddesert: (c) => {
    mound(c, 25, 39, 13, '#e0d0ac', '#ab956c');
    for (const [x, y, r] of [
      [43, 45, 4],
      [37, 29, 3],
    ] as const) {
      shadow(c, x, y, r);
      shape(
        c,
        [
          [x - r, y],
          [x - r * 0.3, y - r],
          [x + r, y],
        ],
        '#a99f8c',
      );
    }
  },
  hills: (c) => {
    mound(c, 24, 39, 13, '#a9a05e', '#6f6a38');
    mound(c, 41, 47, 11, '#b6ac6a', '#6f6a38');
  },
  plateau: (c) => {
    shadow(c, 34, 47, 20);
    shape(
      c,
      [
        [10, 46],
        [19, 29],
        [41, 28],
        [52, 46],
      ],
      '#bd9a68',
    );
    shape(
      c,
      [
        [19, 29],
        [41, 28],
        [37, 33],
        [23, 33],
      ],
      '#d9bd8a',
    );
    shape(
      c,
      [
        [41, 28],
        [52, 46],
        [40, 46],
        [37, 33],
      ],
      '#8f6f47',
    );
  },
  scrub: (c) => {
    for (const [x, y, r] of [
      [24, 35, 7],
      [41, 42, 6],
      [38, 27, 5],
    ] as const) {
      shadow(c, x, y + 2, r);
      disc(c, x, y - 2, r, r * 0.75, '#5d7a3e');
      disc(c, x - 2, y - 4, r * 0.55, r * 0.45, '#7d9a52');
    }
  },
  savanna: (c) => {
    shadow(c, 33, 44, 14);
    stroke(
      c,
      [
        [31, 44],
        [32, 34],
        [26, 27],
      ],
      '#6b4a31',
      2.2,
    );
    stroke(
      c,
      [
        [32, 34],
        [39, 28],
      ],
      '#6b4a31',
      2,
    );
    disc(c, 32, 23, 16, 5.5, '#5f7f33');
    disc(c, 29, 21, 10, 3.4, '#87a548');
    tuft(c, 17, 47, '#8d7433');
  },
  taiga: (c) => {
    pine(c, 22, 39, 21);
    pine(c, 43, 42, 19);
    pine(c, 33, 52, 23);
  },
  rainforest: (c) => {
    broadleaf(c, 20, 40, 8, '#2f9148', '#175c30');
    palm(c, 40, 42, 26);
    broadleaf(c, 31, 52, 9, '#3aa253', '#1b6a37');
  },
  desert: (c) => {
    mound(c, 24, 38, 15, '#f0d593', '#c99f5c');
    mound(c, 42, 47, 12, '#f0d593', '#c99f5c');
    stroke(
      c,
      [
        [36, 25],
        [41, 23],
        [46, 25],
      ],
      '#c99f5c',
      1.3,
    );
  },
  tundra: (c) => {
    for (const [x, y, r] of [
      [23, 37, 6],
      [41, 44, 5],
    ] as const) {
      shadow(c, x, y, r);
      shape(
        c,
        [
          [x - r, y],
          [x - r * 0.4, y - r],
          [x + r * 0.5, y - r * 0.8],
          [x + r, y],
        ],
        '#a9a9a2',
      );
      shape(
        c,
        [
          [x + r * 0.5, y - r * 0.8],
          [x + r, y],
          [x, y],
        ],
        '#7d7f7b',
      );
    }
    tuft(c, 40, 28, '#7c7f52');
  },
  ice: (c) => {
    for (const [x, y, s] of [
      [24, 40, 12],
      [40, 45, 9],
      [37, 29, 7],
    ] as const) {
      shadow(c, x, y, s * 0.6);
      shape(
        c,
        [
          [x, y - s],
          [x - s * 0.55, y],
          [x, y + 2],
        ],
        '#ffffff',
      );
      shape(
        c,
        [
          [x, y - s],
          [x, y + 2],
          [x + s * 0.55, y],
        ],
        '#a9d3e2',
      );
    }
  },
  mountain: (c) => {
    shadow(c, 34, 48, 22);
    peakShape(c, 24, 46, 15, 27, 0.34);
    peakShape(c, 40, 49, 17, 34, 0.36);
  },
  peak: (c) => {
    shadow(c, 34, 49, 24);
    peakShape(c, 21, 46, 15, 30, 0.55);
    peakShape(c, 45, 47, 14, 28, 0.55);
    peakShape(c, 33, 52, 20, 47, 0.6);
  },
};

function pennant(ctx: Ctx, x: number, y: number, color: string, height: number) {
  stroke(
    ctx,
    [
      [x, y],
      [x, y - height],
    ],
    INK,
    1.8,
  );
  shape(
    ctx,
    [
      [x, y - height],
      [x + 13, y - height + 4],
      [x, y - height + 9],
    ],
    color,
  );
  stroke(
    ctx,
    [
      [x, y - height],
      [x + 13, y - height + 4],
      [x, y - height + 9],
    ],
    'rgba(20,14,10,0.6)',
    0.9,
  );
}

function tower(ctx: Ctx, x: number, base: number, width: number, height: number) {
  ctx.fillStyle = '#f2e9d2';
  ctx.fillRect(x - width / 2, base - height, width / 2, height);
  ctx.fillStyle = '#c4b698';
  ctx.fillRect(x, base - height, width / 2, height);
  ctx.fillStyle = '#f2e9d2';
  for (let k = 0; k < 3; k++)
    ctx.fillRect(x - width / 2 + (k * width) / 2.5, base - height - 3, width / 5, 3);
}

const castle =
  (color: string): Painter =>
  (c) => {
    const base = 50;
    shadow(c, 34, base, 22);
    tower(c, 19, base, 10, 20);
    tower(c, 45, base, 10, 20);
    tower(c, 32, base + 1, 17, 26);
    disc(c, 32, base - 5, 4, 5, '#4a3526');
    c.fillStyle = '#4a3526';
    c.fillRect(28, base - 5, 8, 6);
    shape(
      c,
      [
        [13, 27],
        [19, 17],
        [25, 27],
      ],
      color,
    );
    shape(
      c,
      [
        [39, 27],
        [45, 17],
        [51, 27],
      ],
      color,
    );
    pennant(c, 32, 22, color, 20);
  };

const depot =
  (color: string): Painter =>
  (c) => {
    shadow(c, 34, 47, 17);
    for (const [x, y, w] of [
      [18, 34, 15],
      [33, 36, 13],
      [25, 22, 13],
    ] as const) {
      c.fillStyle = '#b8844a';
      c.fillRect(x, y, w, 13);
      c.fillStyle = '#8f6434';
      c.fillRect(x + w - 4, y, 4, 13);
      stroke(
        c,
        [
          [x, y + 6.5],
          [x + w, y + 6.5],
        ],
        '#6d4a26',
        1.4,
      );
    }
    pennant(c, 42, 36, color, 25);
  };

const wonder: Painter = (c) => {
  const glow = c.createRadialGradient(32, 30, 2, 32, 30, 30);
  glow.addColorStop(0, 'rgba(255, 214, 92, 0.9)');
  glow.addColorStop(1, 'rgba(255, 214, 92, 0)');
  c.fillStyle = glow;
  c.fillRect(0, 0, SIZE, SIZE);
  shadow(c, 33, 48, 14);
  shape(
    c,
    [
      [22, 49],
      [25, 42],
      [39, 42],
      [42, 49],
    ],
    '#d8cbac',
  );
  shape(
    c,
    [
      [32, 12],
      [27, 20],
      [28, 42],
      [32, 44],
    ],
    '#ffd45c',
  );
  shape(
    c,
    [
      [32, 12],
      [37, 20],
      [36, 42],
      [32, 44],
    ],
    '#d99a22',
  );
  stroke(
    c,
    [
      [32, 12],
      [27, 20],
      [28, 42],
      [32, 44],
      [36, 42],
      [37, 20],
      [32, 12],
    ],
    'rgba(60,40,10,0.65)',
    1.2,
  );
};

const warning: Painter = (c) => {
  shape(
    c,
    [
      [32, 12],
      [54, 50],
      [10, 50],
    ],
    '#ff7a4d',
  );
  stroke(
    c,
    [
      [32, 12],
      [54, 50],
      [10, 50],
      [32, 12],
    ],
    '#4a1606',
    3,
  );
  stroke(
    c,
    [
      [32, 25],
      [32, 37],
    ],
    '#4a1606',
    4.5,
  );
  disc(c, 32, 44, 2.6, 2.6, '#4a1606');
};

const cutoffPattern: Painter = (c) => {
  for (let k = -SIZE; k < SIZE * 2; k += 16)
    stroke(
      c,
      [
        [k, 0],
        [k - SIZE, SIZE],
      ],
      'rgba(24, 14, 8, 0.55)',
      4,
    );
};

const buoy: Painter = (c) => {
  disc(c, 32, 48, 20, 6, 'rgba(210, 244, 240, 0.5)');
  shape(
    c,
    [
      [24, 46],
      [28, 26],
      [36, 26],
      [40, 46],
    ],
    '#e5483b',
  );
  c.fillStyle = '#fbf5e3';
  c.fillRect(27, 33, 10, 5);
  stroke(
    c,
    [
      [32, 26],
      [32, 17],
    ],
    INK,
    2,
  );
  disc(c, 32, 15, 3.6, 3.6, '#ffd45c');
};

const whale: Painter = (c) => {
  disc(c, 33, 48, 28, 6, 'rgba(210, 244, 240, 0.45)');
  c.beginPath();
  c.moveTo(8, 42);
  c.bezierCurveTo(10, 22, 44, 22, 48, 40);
  c.bezierCurveTo(52, 38, 52, 30, 58, 28);
  c.bezierCurveTo(57, 33, 62, 34, 62, 30);
  c.bezierCurveTo(63, 44, 52, 46, 44, 47);
  c.bezierCurveTo(30, 52, 12, 51, 8, 42);
  c.fillStyle = '#31506b';
  c.fill();
  stroke(
    c,
    [
      [12, 44],
      [24, 47],
      [40, 45],
    ],
    '#cfe3ec',
    2,
  );
  disc(c, 18, 37, 2, 2, '#fbf5e3');
  stroke(
    c,
    [
      [28, 25],
      [26, 14],
      [20, 12],
    ],
    '#d8f2f6',
    2.4,
  );
  stroke(
    c,
    [
      [28, 17],
      [34, 11],
    ],
    '#d8f2f6',
    2.4,
  );
};

const serpent: Painter = (c) => {
  disc(c, 32, 50, 29, 6, 'rgba(210, 244, 240, 0.4)');
  for (const [x, r] of [
    [48, 7],
    [33, 10],
  ] as const) {
    c.beginPath();
    c.arc(x, 48, r, Math.PI, 0);
    c.strokeStyle = '#2f7d5b';
    c.lineWidth = 7;
    c.stroke();
  }
  stroke(
    c,
    [
      [18, 48],
      [17, 30],
      [12, 22],
    ],
    '#2f7d5b',
    8,
  );
  disc(c, 12, 20, 9, 7, '#3b9a70');
  disc(c, 9, 18, 1.8, 1.8, '#ffd45c');
  stroke(
    c,
    [
      [3, 23],
      [0, 26],
    ],
    '#e5483b',
    2,
  );
  shape(
    c,
    [
      [14, 14],
      [20, 8],
      [19, 17],
    ],
    '#e5483b',
  );
};

/** Works on the page and inside a worker. */
function canvasOf(width: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, width);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = width;
  return canvas;
}

function draw(paint: Painter, size = SIZE) {
  const canvas = canvasOf(size * SCALE);
  const ctx = canvas.getContext('2d') as Ctx;
  ctx.scale(SCALE, SCALE);
  paint(ctx);
  return { canvas, ctx };
}

function render(paint: Painter, size = SIZE): ImageData {
  return draw(paint, size).ctx.getImageData(0, 0, size * SCALE, size * SCALE);
}

/** Terrain symbols as ready-to-stamp pictures, for the tile painter. */
export const sceneryStamp = (terrain: LandTerrain) => draw(SCENERY[terrain]).canvas;

export const ICON_PIXEL_RATIO = SCALE;

export function mapIcons(): [string, ImageData][] {
  return [
    ...BANNER_COLORS.map((color): [string, ImageData] => [`castle-${color}`, render(castle(color))]),
    ...BANNER_COLORS.map((color): [string, ImageData] => [`depot-${color}`, render(depot(color))]),
    ['wonder', render(wonder)],
    ['warning', render(warning)],
    ['cutoff', render(cutoffPattern, 32)],
  ];
}

const CREATURES: Record<string, Painter> = {
  'null-island': buoy,
  'point-nemo': whale,
  dragons: serpent,
  deep: serpent,
  triangle: buoy,
};

export function creature(discoveryId: string): string | null {
  const paint = CREATURES[discoveryId];
  if (!paint) return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE * SCALE;
  const ctx = canvas.getContext('2d') as Ctx;
  ctx.scale(SCALE, SCALE);
  paint(ctx);
  return canvas.toDataURL();
}
