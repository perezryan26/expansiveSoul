// TEMPORARY gallery of hero animations to choose from; keep the winner, delete the rest.
// Each design is a pure function of time and breath that returns the lines to draw, in a box
// from -100 to 100.
export interface Frame {
  /** ms, document timeline. */
  now: number;
  /** Lungs: 0 empty, 1 full. */
  v: number;
  /** 1 while breathing out, 0 while breathing in (eased between). */
  out: number;
}
export interface Line {
  d: string;
  /** Opacity. */
  o: number;
  /** Color: 0 = accent, 1 = second line color. */
  c?: number;
  /** Stroke width in px. */
  w?: number;
  /** Filled dots instead of a line. */
  dots?: boolean;
  /** Painted in the primary color out to `front` units from the centre; `glow` only near that edge. */
  lit?: { paint: 'lit' | 'glow'; front: number };
}
type Point = readonly [number, number];
type Design = (f: Frame) => Line[];

const TAU = Math.PI * 2;
const { sin, cos, abs, min, max, sqrt, PI } = Math;
const n2 = (x: number) => Math.round(x * 100) / 100; // much faster than toFixed, and it adds up
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (x: number) => {
  const k = min(1, max(0, x));
  return k * k * (3 - 2 * k);
};
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const path = (pts: Point[], close = true) =>
  `M${pts.map(([x, y]) => `${n2(x)} ${n2(y)}`).join('L')}${close ? 'Z' : ''}`;
/**
 * A smooth line across the drawing through `y(x)`. Curves between points 6 units apart, so it
 * takes under half the points (and the maths behind each) that straight segments would.
 */
const wave = (y: (x: number) => number) => {
  const ys = range(65).map((j) => y(j * 6 - 192));
  let d = `M-192 ${n2(ys[0] ?? 0)}`;
  for (let j = 1; j < 65; j++) {
    const here = ys[j] ?? 0;
    const x = j * 6 - 192;
    const slope = ((ys[j + 1] ?? here) - (ys[j - 1] ?? here)) / 6;
    d += `S${x - 2} ${n2(here - slope)} ${x} ${n2(here)}`;
  }
  return d;
};
const circle = (x: number, y: number, r: number) =>
  `M${n2(x - r)} ${n2(y)}a${n2(r)} ${n2(r)} 0 1 0 ${n2(2 * r)} 0a${n2(r)} ${n2(r)} 0 1 0 ${n2(-2 * r)} 0Z`;
const polar = (r: number, a: number): Point => [r * cos(a), r * sin(a)];
/** Repeatable "random" number for index `i`. */
const rnd = (i: number, salt: number) => {
  const x = sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
/** 0→1→0 around a loop, so two colors meet without a seam. */
const loop = (i: number, n: number) => 1 - abs((2 * i) / n - 1);

/**
 * A sea of level lines that never cross: one shared swell runs through them all, and the rest is
 * the gaps between neighbours, which widen and narrow but always stay open.
 */
const tide: Design = ({ now, v }) => {
  const t = now / 1000;
  const size = 0.25 + 0.95 * v;
  const swell = (x: number) =>
    (sin(x / 26 - t * 0.55) * 4 + sin(x / 47 + t * 0.32) * 8 + sin(x / 13 - t * 0.8)) * size;
  const gap = (x: number, i: number) =>
    9.3 * (0.72 + 0.28 * v) * (1 + 0.5 * min(1, size) * sin(x / 34 - t * 0.45 + i * 0.75)) +
    // The middle parts like a chest filling.
    Math.exp(-((x / 95) ** 2)) * 12 * v * Math.exp(-(((i - 8.5) / 1.6) ** 2));
  // Gap `i` lies between lines `i` and `i + 1`; line 9 is the middle one, so sum outwards from it.
  return range(19).map((i) => ({
    d: wave((x) => {
      let y = swell(x);
      for (let g = 9; g < i; g++) y += gap(x, g);
      for (let g = i; g < 9; g++) y -= gap(x, g);
      return y;
    }),
    o: 0.3 + 0.55 * (1 - abs(i / 18 - 0.5) * 1.4),
    c: i / 18,
  }));
};

/**
 * One line on the empty lungs. The inhale opens it from the middle into many, each a little
 * behind the last; the exhale folds them back into one.
 */
const unfold: Design = ({ now, v }) => {
  const t = now / 1000;
  return range(17).map((i) => {
    const side = i / 8 - 1;
    const far = abs(side);
    const d = wave((x) => {
      // Opens in the middle first and at the edges last, taking the whole breath.
      const open = smooth(v * 1.3 - ((sqrt(x * x + 1600) - 40) / 154) * 0.3);
      const h = t - far * open * 0.8;
      const swell = sin(x / 42 - h * 0.6) * 15 + sin(x / 24 + h * 0.37) * 4;
      return swell * (1 - 0.35 * far * open) + side * 74 * open;
    });
    return {
      d,
      o: lerp(0.5, 0.85 - 0.45 * far, v),
      c: far,
      w: lerp(2.6, 1.5, smooth(v * 2)),
    };
  });
};

/** Turning ellipses: a ring of energy seen from above, narrow then round. */
const torus: Design = ({ now, v }) =>
  range(24).map((i) => {
    const a = (i / 24) * PI + (now / 150_000) * TAU;
    const rx = 58 + 42 * v;
    const ry = rx * lerp(0.1, 0.56, smooth(v));
    return {
      d: path(
        range(72).map((j) => {
          const t = (j / 72) * TAU;
          const [x, y] = [rx * cos(t), ry * sin(t)];
          return [x * cos(a) - y * sin(a), x * sin(a) + y * cos(a)];
        }),
      ),
      o: 0.4 + 0.25 * v,
      c: loop(i, 24),
    };
  });

// ------------------------------------------------------------------ psychedelic
const STRANDS = range(108).map((i) => ({
  x: (rnd(i, 1) - 0.5) * 300,
  y: (rnd(i, 2) - 0.5) * 190,
  a: rnd(i, 3) * PI,
  len: 14 + rnd(i, 4) * 60,
  sx: 0.05 + rnd(i, 5) * 0.12,
  sy: 0.05 + rnd(i, 6) * 0.12,
  p: rnd(i, 7) * TAU,
  /** Golden-angle order: neighbours in the pattern were never neighbours before. */
  to: (i * 2.399963) % TAU,
  ring: i % 3,
  late: rnd(i, 8) * 0.28,
}));
/**
 * Stray lines, each on its own drift. As the breath fills, every one swings round to become a
 * tangent of the same three circles, and the pattern was there all along.
 */
const convergence: Design = ({ now, v }) => {
  const t = now / 1000;
  return range(6).map((group) => ({
    d: STRANDS.filter((_, i) => i % 6 === group)
      .map((s) => {
        const w = smooth((v - s.late * 0.7) / 0.72);
        const drift = sin(t * 0.06) * 0.6 * (s.ring % 2 ? -1 : 1);
        const phi = s.to + drift;
        const inner = [34, 52, 70][s.ring] ?? 52;
        const outer = 66 + 34 * v;
        const rho = inner * (0.62 + 0.38 * v);
        const [tx, ty] = polar(rho, phi);
        const x = lerp(s.x + sin(t * s.sx * 4 + s.p) * 16, tx, w);
        const y = lerp(s.y + cos(t * s.sy * 4 + s.p) * 14, ty, w);
        const sway = sin(t * s.sx * 2 + s.p) * 0.9;
        // Lines have no direction: turn the short way, picked once so it never flips midway.
        let turn = (s.to + PI / 2 - s.a) % PI;
        if (turn > PI / 2) turn -= PI;
        if (turn < -PI / 2) turn += PI;
        const angle = s.a + sway * (1 - w) + (turn + drift) * w;
        const half = lerp(s.len / 2, sqrt(max(1, outer * outer - rho * rho)), w);
        const [dx, dy] = polar(half, angle);
        return path(
          [
            [x - dx, y - dy],
            [x + dx, y + dy],
          ],
          false,
        );
      })
      .join(''),
    o: 0.42 + 0.22 * v,
    c: group / 5,
    w: 1.25,
  }));
};

// ------------------------------------------------------------------ practice

/** The next frame's state. */
export const nextFrame = (prev: Frame, now: number, v: number): Frame => ({
  now,
  v,
  out: prev.out + ((v < prev.v - 1e-5 ? 1 : v > prev.v + 1e-5 ? 0 : prev.out) - prev.out) * 0.06,
});

/** How settled a line is. Gathers one by one on the inhale; lets go late on the exhale. */
const settled = (v: number, out: number, late: number) =>
  lerp(smooth((v - late * 0.35) / 0.6), smooth(v / 0.5), out);
const CURRENTS = range(19).map((i) => ({
  late: rnd(i, 11),
  shift: (rnd(i, 12) - 0.5) * 70,
  tilt: (rnd(i, 13) - 0.5) * 0.5,
  waves: range(3).map((j) => ({
    f: 1 / lerp([70, 34, 15][j] ?? 34, [40, 20, 9][j] ?? 20, rnd(i, 14 + j)),
    a: ([22, 12, 4][j] ?? 12) * (0.6 + 0.8 * rnd(i, 17 + j)),
    s: (rnd(i, 20 + j) - 0.5) * 1.5,
    p: rnd(i, 23 + j) * TAU,
  })),
}));
/** Seconds: three breaths, so the pulse always leaves on an exhale. */
export const STORY = 33;
/** Together at distance `d` from the centre: 0 before the pulse has passed, 1 after. */
export const together = (T: number, d: number, late: number) =>
  smooth((pulseFront(T) - d + 8) / 60) * (1 - smooth((T - 29 - late * 0.8) / 3.2));
const pulseFront = (T: number) => lerp(-50, 330, min(1, max(0, (T - 4) / 4.6)));
/**
 * Breathing before and after breathwork. Each line starts with its own quick, shallow, uneven
 * rhythm. One pulse (learning the practice) trickles out from the centre, and every line it
 * reaches joins the same slow, deep wave. Much later they loosen, lose their color, and it begins again.
 */
const practice: Design = ({ now, v }) => {
  const t = now / 1000;
  const T = t % STORY;
  const front = pulseFront(T);
  // Color drains slowly, starting just before the lines slip out of step.
  const color = 1 - smooth((T - 26) / 6.9);
  const lines = CURRENTS.map((c, i) => {
    const k = i / 18;
    const side = k * 2 - 1;
    const far = abs(side);
    const lane = side * 84;
    const d = wave((x) => {
      // The 100 rounds off the point at the very centre.
      const dist = sqrt(x * x + 1.69 * lane * lane + 100);
      const joined = together(T, dist, c.late);
      let y = 0;
      // Most of the time a line is wholly in one state: skip the maths of the other.
      if (joined < 1)
        y +=
          (1 - joined) *
          (lane * 0.86 +
            c.shift * 0.16 +
            c.tilt * x * 0.12 +
            sin(t * (1.5 + c.late * 1.6) + c.shift) * 1.8 +
            c.waves.reduce((a, w) => a + w.a * 0.24 * sin(x * w.f + t * w.s * 2 + w.p), 0));
      // Breathe along: every line rises on the inhale and falls on the exhale, highest in the
      // middle. The drift is small, so it never hides which way the breath is going.
      if (joined > 0)
        y +=
          joined *
          (lane * (0.84 + 0.14 * v) +
            (0.5 - v) * 34 * (0.35 + 0.65 * cos(x / 62)) +
            sin(x / 48 - (t * TAU) / 11 + k * 0.7) * 3);
      const away = dist - front;
      if (abs(away) < 75)
        y += Math.exp(-((away / 24) ** 2)) * (sin(away / 5.5) * 4 + sin(x / 7 + t * 1.7) * 1.8);
      return y;
    });
    const joined = together(T, far * 84, c.late);
    return { d, o: (0.42 + 0.3 * joined * (0.5 + 0.5 * v)) * (1 - far * 0.3), c: k, w: 1.4 };
  });
  // Nothing to paint before the pulse, or once the color is gone.
  const d = front > -30 && color > 0.002 ? lines.map((l) => l.d).join('') : '';
  return [
    ...lines,
    { d, o: (0.18 + 0.27 * v) * color, w: 9, lit: { paint: 'glow', front } },
    { d, o: 0.95 * color, w: 2, lit: { paint: 'lit', front } },
  ];
};

/** `n` points spread evenly along a closed outline. */
const evenly = (pts: Point[], n: number): Point[] => {
  const ring = [...pts, pts[0] ?? [0, 0]] as Point[];
  const at = [0];
  ring.forEach(([x, y], i) => {
    const [px, py] = ring[i - 1] ?? [x, y];
    if (i) at.push((at[i - 1] ?? 0) + Math.hypot(x - px, y - py));
  });
  const total = at.at(-1) ?? 0;
  return range(n).map((i) => {
    const want = (i / n) * total;
    const j = max(
      1,
      at.findIndex((d) => d > want),
    );
    const [a, b] = [ring[j - 1] ?? [0, 0], ring[j] ?? [0, 0]];
    const u = (want - (at[j - 1] ?? 0)) / ((at[j] ?? 1) - (at[j - 1] ?? 0));
    return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
  });
};
const HEART = range(360).map((i): Point => {
  const a = (i / 360) * TAU;
  const y = 13 * cos(a) - 5 * cos(2 * a) - 2 * cos(3 * a) - cos(4 * a);
  return [62 * sin(a) ** 3, 17 - ((y + 2.5) / 16) * 65];
});
/** One tongue of flame: a teardrop from its root to its tip. */
const tongue = (x: number, root: number, tip: number, wide: number, lean: number) =>
  range(80).map((i): Point => {
    const a = (i / 80) * TAU;
    const up = (1 - cos(a)) / 2;
    return [x + lean * up * up + wide * sin(a) * (1 - up) ** 0.6, lerp(root, tip, up)];
  });

type Part = 'heart' | 'thorn' | 'flame' | 'cross' | 'ray';
/** The Sacred Heart: heart, crown of thorns, flame, cross, and light around it. */
const SACRED: { at: Point; part: Part; r: number }[] = [
  ...evenly(HEART, 150).map((at) => ({ at, part: 'heart' as const, r: 0.85 })),
  ...evenly(HEART, 84).map(([x, y]) => ({
    at: [x * 0.9, 17 + (y - 17) * 0.9] as Point,
    part: 'heart' as const,
    r: 0.45,
  })),
  // Two strands woven round the heart, with a thorn at every other crossing.
  ...range(68).map((i) => {
    const x = lerp(-37, 37, i / 67);
    const weave = sin(x / 3.4 + (i % 2) * PI) * 2.6;
    return { at: [x, 38 + 5 * cos(x / 24) + weave] as Point, part: 'thorn' as const, r: 0.55 };
  }),
  ...range(20).map((i) => {
    const x = lerp(-34, 34, Math.floor(i / 2) / 9);
    const s = Math.floor(i / 2) % 2 ? 1 : -1;
    const y = 38 + 5 * cos(x / 24) + s * (4.6 + (i % 2) * 2.2);
    return { at: [x + (i % 2) * 1.4, y] as Point, part: 'thorn' as const, r: 0.5 - (i % 2) * 0.15 };
  }),
  ...[
    ...evenly(tongue(0, -14, -62, 13, 0), 50),
    ...evenly(tongue(-9, -18, -50, 9, -7), 32),
    ...evenly(tongue(9, -18, -50, 9, 7), 32),
  ].map((at) => ({ at, part: 'flame' as const, r: 0.7 })),
  ...range(11).map((i) => ({ at: [0, -56 - i * 2.3] as Point, part: 'cross' as const, r: 0.8 })),
  ...[-6.9, -4.6, -2.3, 2.3, 4.6, 6.9].map((x) => ({
    at: [x, -72.1] as Point,
    part: 'cross' as const,
    r: 0.8,
  })),
  // Rays, leaving the top clear for the flame.
  ...range(26).flatMap((i) => {
    const a = lerp(-0.3, PI + 0.3, i / 25);
    return range(5).map((j) => ({ at: [a, j / 5] as Point, part: 'ray' as const, r: 0.6 }));
  }),
];
const ATOMS = SACRED.map((s, i) => ({
  ...s,
  x: (rnd(i, 51) - 0.5) * 330,
  y: (rnd(i, 52) - 0.5) * 190,
  p: rnd(i, 53) * TAU,
  q: rnd(i, 54) * TAU,
  speed: 0.25 + rnd(i, 55) * 0.5,
  late: rnd(i, 56),
  loose: 0.42 + rnd(i, 57) * 0.32,
}));
/** Loose particles drift like a gas; the inhale gathers them into the Sacred Heart, beating. */
const sacredHeart: Design = ({ now, v, out }) => {
  const t = now / 1000;
  const beat = (at: number) => Math.exp(-((((t / 1.5 - at) % 1) - 0.12) ** 2) / 0.004);
  const pulse = beat(0) + 0.6 * beat(0.22); // lub-dub
  const size = (0.8 + 0.2 * v) * (1 + 0.022 * pulse);
  const dots = ['', ''];
  const halos = ['', ''];
  ATOMS.forEach((a, i) => {
    const w = settled(v, out, a.late);
    // Heat: a slow wander with a quick shiver on top.
    const fx = a.x + sin(t * a.speed + a.p) * 20 + sin(t * 5.3 + a.q) * 0.7;
    const fy = a.y + cos(t * a.speed * 0.9 + a.q) * 18 + cos(t * 6.1 + a.p) * 0.7;
    let [tx, ty] = a.at;
    let r = a.r;
    let loose = a.loose;
    if (a.part === 'flame') {
      const high = max(0, (-14 - ty) / 48);
      tx += (sin(t * 2.6 + ty / 9) + 0.5 * sin(t * 4.3 - ty / 5)) * 3 * high;
      ty -= sin(t * 3.1 + tx / 6) * 2.4 * high;
    } else if (a.part === 'ray') {
      // Light leaving the heart: grows from nothing, travels out, fades to nothing.
      const [angle, start] = a.at;
      const k = (start + t * 0.09) % 1;
      const reach = 76 + k * 40;
      [tx, ty] = [reach * cos(angle), 14 + reach * 0.92 * sin(angle)];
      // Dark at both ends, loose or not, so the restart is never seen.
      r = 0.95 * sin(PI * k);
      loose *= sin(PI * k);
    }
    // Loose size to settled size; everything shivers a little, always.
    const x = lerp(fx, tx * size + sin(t * 4.1 + a.p) * 0.25, w);
    const y = lerp(fy, ty * size + cos(t * 4.7 + a.q) * 0.25, w);
    const radius = lerp(loose, r * (1 + 0.18 * pulse), w);
    const g = a.part === 'heart' ? 0 : 1;
    dots[g] += circle(x, y, radius);
    if (i % 3 === 0 || a.part === 'cross') halos[g] += circle(x, y, radius * 2.8);
  });
  return [
    ...halos.map((d, c): Line => ({ d, o: 0.1 + 0.08 * v, c, dots: true })),
    ...dots.map((d, c): Line => ({ d, o: 0.65 + 0.3 * v, c, dots: true })),
  ];
};

export const GALLERY = [
  { id: 'practice', name: 'Practice', draw: practice },
  { id: 'unfold', name: 'Unfold', draw: unfold },
  { id: 'tide', name: 'Tide', draw: tide },
  { id: 'torus', name: 'Torus', draw: torus },
  { id: 'convergence', name: 'Convergence', draw: convergence },
  { id: 'sacred-heart', name: 'Sacred Heart', draw: sacredHeart },
];
