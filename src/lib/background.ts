// Breathing background (SPEC §5.1): one fixed full-viewport canvas, plain WebGL,
// one fragment shader. Palette comes from the same CSS custom properties as the UI.
import { THEME_SHADER_LERP_MS } from '../config';
import { breathValue, onFrame, prefersReducedMotion, syncCssBreath } from './breath';

/** body[data-breath] values. `calm` = shop (slowed, dimmed); `static` = admin / reading. */
type Mode = 'full' | 'calm' | 'static';
const MODES: Record<Mode, { speed: number; amp: number; dim: number }> = {
  full: { speed: 1, amp: 1, dim: 1 },
  calm: { speed: 0.6, amp: 0.45, dim: 0.75 },
  static: { speed: 0, amp: 0, dim: 1 },
};
const MAX_DPR = 1.5;
const BLOBS = 5;

const VERT = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

const FRAG = `
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_breath;
uniform float u_dim;
uniform vec3 u_bg;
uniform vec3 u_blob[${BLOBS}];
uniform float u_w[${BLOBS}];
uniform float u_ceil;

void main(){
  float aspect = u_res.x / u_res.y;
  vec2 p = (gl_FragCoord.xy / u_res - .5) * vec2(aspect, 1.);
  float b = u_breath;
  vec3 col = u_bg;
  for (int i = 0; i < ${BLOBS}; i++) {
    float f = float(i);
    // Independent slow drift: incommensurate frequencies per blob.
    vec2 c = vec2(
      sin(u_time * (.043 + .011 * f) + f * 1.7) * .42 * aspect,
      cos(u_time * (.037 + .009 * f) + f * 2.3) * .36
    );
    c *= 1. + .08 * b;                         // slight outward spread
    float r = (.34 + .05 * f) * (1. + .15 * b);  // radius x1.0 -> x1.15
    vec2 d = p - c;
    col = mix(col, u_blob[i], exp(-dot(d, d) / (r * r)) * u_w[i]);
  }
  col = col * (1. + .06 * b) + .01 * b;        // slight luminance lift
  col = mix(u_bg, col, u_dim);
  // Soft ceiling: where blobs pile up (all of them, on a phone), keep the hue but cap the
  // brightness, so text over it always has contrast.
  float q = dot(col * col, vec3(.2126, .7152, .0722)) / u_ceil;
  col *= pow(1. + q * q * q * q, -.125);
  // ~2.5% dither (interleaved gradient noise) against banding.
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + floor(u_time * 24.) * 5.588238, vec2(.06711056, .00583715))));
  col += (n - .5) * .025;
  gl_FragColor = vec4(col, 1.);
}`;

type Palette = number[]; // bg(3) + blobs(15) + weights(5) + ceiling(1)

function readPalette(): Palette {
  const s = getComputedStyle(document.documentElement);
  // The CSS minifier shortens colours (#ffffff → #fff, or a name); a 2D context
  // normalises any opaque colour back to #rrggbb.
  const ctx = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
  const rgb = (name: string) => {
    ctx.fillStyle = s.getPropertyValue(name).trim();
    const h = String(ctx.fillStyle).slice(1);
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  };
  const weights = s.getPropertyValue('--blob-weights').trim().split(/\s+/).map(Number);
  return [
    ...rgb('--bg-base'),
    ...Array.from({ length: BLOBS }, (_, i) => rgb(`--blob-${i + 1}`)).flat(),
    ...weights,
    Number(s.getPropertyValue('--bg-ceiling')),
  ];
}

function isLowEnd() {
  const n = navigator as Navigator & { deviceMemory?: number };
  return (n.deviceMemory ?? 8) <= 2 || (navigator.hardwareConcurrency ?? 8) <= 2;
}

/**
 * No GPU: Chrome still offers WebGL through a CPU rasterizer (SwiftShader, llvmpipe), and a
 * full-screen shader there blocks the main thread for seconds. Keep the static CSS gradient.
 */
function softwareGl(gl: WebGLRenderingContext) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  if (!/swiftshader|llvmpipe|softpipe|software/i.test(renderer)) return false;
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return true;
}

export function startBackground(canvas: HTMLCanvasElement) {
  if (isLowEnd()) return; // static CSS gradient stays
  const gl = canvas.getContext('webgl', {
    antialias: false,
    alpha: false,
    powerPreference: 'low-power',
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl || softwareGl(gl)) return;

  const prog = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, VERT],
    [gl.FRAGMENT_SHADER, FRAG],
  ] as const) {
    const s = gl.createShader(type);
    if (!s) return;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);

  // Compile off the main thread where supported: querying LINK_STATUS before the
  // driver finishes blocks for ~1s+ on a cold shader cache (long task, hurts TBT/INP).
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const whenReady = () => {
    if (parallel && !gl.getProgramParameter(prog, parallel.COMPLETION_STATUS_KHR)) {
      requestAnimationFrame(whenReady);
      return;
    }
    if (gl.getProgramParameter(prog, gl.LINK_STATUS)) run(canvas, gl, prog);
    // else: CSS gradient stays
  };
  whenReady();
}

function run(canvas: HTMLCanvasElement, gl: WebGLRenderingContext, prog: WebGLProgram) {
  gl.useProgram(prog);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const u = (n: string) => gl.getUniformLocation(prog, n);
  const uRes = u('u_res'),
    uTime = u('u_time'),
    uBreath = u('u_breath'),
    uDim = u('u_dim');
  const uBg = u('u_bg'),
    uBlob = u('u_blob'),
    uW = u('u_w'),
    uCeil = u('u_ceil');

  const reduced = prefersReducedMotion();
  let mode: Mode = (document.body.dataset.breath as Mode) || 'full';
  if (!(mode in MODES)) mode = 'full';
  let palette = readPalette();
  let from = palette;
  let to = palette;
  let lerpStart = 0;
  let stopLoop: (() => void) | null = null;

  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, MAX_DPR);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };

  const draw = (now: number) => {
    const t = lerpStart ? Math.min(1, (now - lerpStart) / THEME_SHADER_LERP_MS) : 1;
    const k = t * t * (3 - 2 * t);
    palette = to.map((v, i) => from[i] + (v - from[i]) * k);
    if (t >= 1) lerpStart = 0;

    const m = MODES[mode];
    const animated = !reduced && m.speed > 0;
    // Static frames sit mid-breath at a fixed, pleasant arrangement.
    const time = animated ? (now / 1000) * m.speed : 40;
    const breath = animated ? breathValue(now, m.speed) * m.amp : 0.5 * MODES.full.amp;

    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, time);
    gl.uniform1f(uBreath, breath);
    gl.uniform1f(uDim, m.dim);
    gl.uniform3fv(uBg, palette.slice(0, 3));
    gl.uniform3fv(uBlob, palette.slice(3, 3 + BLOBS * 3));
    gl.uniform1fv(uW, palette.slice(3 + BLOBS * 3, 3 + BLOBS * 4));
    gl.uniform1f(uCeil, palette[3 + BLOBS * 4]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  // Animate continuously in full/calm; otherwise only while a theme crossfade runs.
  const schedule = () => {
    const continuous = !reduced && MODES[mode].speed > 0;
    canvas.dataset.ready = continuous ? 'live' : 'static';
    if (continuous || lerpStart) {
      stopLoop ??= onFrame((now) => {
        draw(now);
        if (!continuous && !lerpStart) {
          stopLoop?.();
          stopLoop = null;
        }
      });
    } else {
      stopLoop?.();
      stopLoop = null;
      draw(performance.now());
    }
  };

  new MutationObserver(() => {
    const next = readPalette();
    from = palette;
    to = next;
    lerpStart = reduced ? 0 : performance.now();
    if (reduced) palette = from = next;
    schedule();
  }).observe(document.documentElement, { attributeFilter: ['data-theme'] });

  new MutationObserver(() => {
    const next = document.body.dataset.breath as Mode;
    mode = next in MODES ? next : 'full';
    schedule();
  }).observe(document.body, { attributeFilter: ['data-breath'] });

  addEventListener('resize', () => {
    resize();
    if (!stopLoop) draw(performance.now());
  });

  resize();
  draw(performance.now());
  schedule();
  syncCssBreath();
}
