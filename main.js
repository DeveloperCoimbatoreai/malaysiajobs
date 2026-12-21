const canvas = document.getElementById('ocean-canvas');
const gl = canvas.getContext('webgl2', {
  alpha: false,
  antialias: false,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: false,
});

if (!gl) {
  document.body.style.background =
    'linear-gradient(180deg, #1b9ec2 0%, #074363 38%, #032038 72%, #010a14 100%)';
  throw new Error('WebGL2 is not supported in this browser.');
}

const VERTEX_SHADER_SOURCE = `#version 300 es
precision highp float;

const vec2 POSITIONS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);

out vec2 vUv;

void main() {
  vec2 pos = POSITIONS[gl_VertexID];
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;
// 24-second seamless loop period
const float LOOP_DURATION = 24.0;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

float noise3D(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);

  float n000 = hash13(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash13(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);

  float nxy0 = mix(nx00, nx10, u.y);
  float nxy1 = mix(nx01, nx11, u.y);

  return mix(nxy0, nxy1, u.z);
}

float periodicFbm(vec2 p, float phase, float radius) {
  float sum = 0.0;
  float amp = 0.52;
  float freq = 1.0;
  vec2 loopOffset = vec2(cos(phase), sin(phase)) * radius;

  for (int i = 0; i < 4; i++) {
    sum += amp * noise3D(vec3(p * freq + loopOffset * 0.35, sin(phase) * radius * 0.5 + float(i) * 3.17));
    p = mat2(0.8, 0.6, -0.6, 0.8) * p;
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

float volumetricSunbeams(vec2 uv, float aspect, float phase) {
  vec2 origin = vec2(0.46 * aspect, 1.38);
  vec2 pos = vec2(uv.x * aspect, uv.y);
  vec2 delta = pos - origin;

  float dist = length(delta);
  float angle = atan(delta.x, -delta.y);

  float sway = sin(phase) * 0.045 + cos(phase * 2.0) * 0.02;
  float a = angle + sway;

  float rayCoord1 = a * 7.5;
  float rayCoord2 = a * 15.0 - 1.3;
  float rayCoord3 = a * 26.0 + 2.7;

  float n1 = periodicFbm(vec2(rayCoord1, dist * 0.45), phase, 0.85);
  float n2 = periodicFbm(vec2(rayCoord2, dist * 0.75), phase + 1.1, 1.15);
  float n3 = noise3D(vec3(rayCoord3, dist * 1.1, cos(phase) * 0.7 + 2.0));

  float shaft = smoothstep(0.36, 0.82, n1) * 0.65
              + smoothstep(0.42, 0.86, n2) * 0.38
              + smoothstep(0.50, 0.90, n3) * 0.16;

  float coneMask = exp(-pow(angle * 1.35, 2.0));
  float depthFade = pow(clamp(uv.y, 0.0, 1.0), 1.35);
  float surfaceBoost = smoothstep(0.55, 1.05, uv.y) * 0.35;

  return (shaft * coneMask * depthFade + surfaceBoost * coneMask) * 0.82;
}

float surfaceCaustics(vec2 uv, float aspect, float phase) {
  vec2 p = vec2(uv.x * aspect * 3.2, (1.0 - uv.y) * 5.5);
  float t1 = cos(phase) * 0.65;
  float t2 = sin(phase) * 0.65;

  float c1 = noise3D(vec3(p * 1.6 + vec2(t1, t2), t1 * 0.8));
  float c2 = noise3D(vec3(p * 2.9 - vec2(t2, t1) * 1.2, t2 * 0.8 + 4.1));
  float ridge = 1.0 - abs(c1 - c2) * 2.2;
  ridge = pow(clamp(ridge, 0.0, 1.0), 4.0);

  float topMask = smoothstep(0.52, 1.0, uv.y);
  return ridge * topMask * 0.28;
}

vec3 particleLayer(
  vec2 uv,
  float aspect,
  float phase,
  float scale,
  float speedCells,
  float dofBlur,
  float isBubbleLayer,
  float seedOffset,
  float rayIntensity
) {
  float loopT = phase / TAU;

  vec2 p = vec2(uv.x * aspect, uv.y) * scale;
  p.y -= loopT * speedCells;

  float globalSway = sin(phase + uv.y * 2.8 + seedOffset) * 0.18;
  p.x += globalSway;

  vec2 cell = floor(p);
  vec2 local = fract(p);

  vec3 accum = vec3(0.0);

  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 neighbor = vec2(float(x), float(y));
      vec2 id = cell + neighbor;
      vec2 wrappedId = vec2(id.x, mod(id.y, speedCells * 4.0));

      vec2 rnd = hash22(wrappedId + seedOffset);
      float rnd3 = hash12(wrappedId * 1.37 + seedOffset + 19.3);

      float densityThreshold = mix(0.68, 0.84, isBubbleLayer);
      if (rnd3 < densityThreshold) continue;

      float indivSwayX = sin(phase * 2.0 + rnd.x * TAU) * 0.14;
      float indivSwayY = cos(phase + rnd.y * TAU) * 0.06;

      vec2 center = neighbor + 0.18 + 0.64 * rnd + vec2(indivSwayX, indivSwayY);
      vec2 d = local - center;
      float dist = length(d);

      if (isBubbleLayer > 0.5) {
        float radius = mix(0.022, 0.072, fract(rnd3 * 13.7));
        float edge = radius * (0.28 + dofBlur * 1.45);

        float body = smoothstep(radius + edge, radius - edge * 0.6, dist);
        if (body <= 0.001) continue;

        float normR = clamp(dist / max(radius, 0.0001), 0.0, 1.0);
        float rim = smoothstep(0.45, 0.96, normR) * body;
        vec2 specPos = d - vec2(-radius * 0.32, radius * 0.32);
        float spec = exp(-dot(specPos, specPos) / (radius * radius * (0.14 + dofBlur * 0.45))) * body;

        float lightCatch = 0.45 + 0.85 * rayIntensity + 0.35 * uv.y;
        vec3 bubbleColor = vec3(0.55, 0.88, 0.98) * (body * 0.14 + rim * 0.42)
                         + vec3(0.88, 0.97, 1.0) * spec * (0.75 - dofBlur * 0.4);

        float opacity = mix(0.18, 0.48, fract(rnd.x * 7.1)) * (1.0 - dofBlur * 0.38);
        accum += bubbleColor * lightCatch * opacity;
      } else {
        float radius = mix(0.008, 0.024, fract(rnd3 * 23.1));
        float softness = radius * (1.1 + dofBlur * 2.2);

        vec2 stretched = vec2(d.x, d.y * 0.82);
        float sDist = length(stretched);
        float glow = smoothstep(radius + softness, 0.0, sDist);
        if (glow <= 0.001) continue;

        float twinkle = 0.72 + 0.28 * sin(phase * 2.0 + rnd.y * TAU);
        float lightCatch = 0.28 + 1.15 * rayIntensity + 0.25 * uv.y;
        vec3 speckColor = mix(vec3(0.32, 0.72, 0.86), vec3(0.78, 0.95, 1.0), rayIntensity);

        float opacity = mix(0.12, 0.38, fract(rnd.y * 9.3)) * (1.0 - dofBlur * 0.3);
        accum += speckColor * glow * glow * twinkle * lightCatch * opacity;
      }
    }
  }

  return accum;
}

vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / max(uResolution.y, 1.0);

  float phase = mod(uTime, LOOP_DURATION) / LOOP_DURATION * TAU;

  float waveDrift = sin(uv.y * 3.5 + phase) * 0.0035 + cos(uv.x * 2.5 - phase) * 0.0025;
  vec2 waterUv = uv + vec2(waveDrift, waveDrift * 0.5);

  vec3 deepAbyss   = vec3(0.006, 0.032, 0.068);
  vec3 midDepth    = vec3(0.014, 0.115, 0.215);
  vec3 upperOcean  = vec3(0.042, 0.315, 0.455);
  vec3 surfaceCyan = vec3(0.185, 0.685, 0.815);

  float y = clamp(waterUv.y, 0.0, 1.0);
  vec3 waterColor = mix(deepAbyss, midDepth, smoothstep(0.0, 0.42, y));
  waterColor = mix(waterColor, upperOcean, smoothstep(0.32, 0.78, y));
  waterColor = mix(waterColor, surfaceCyan, smoothstep(0.68, 1.02, y));

  float ambientCloud = periodicFbm(vec2(waterUv.x * aspect * 1.4, waterUv.y * 1.8), phase, 0.55);
  waterColor *= 0.90 + 0.20 * ambientCloud;

  float rays = volumetricSunbeams(waterUv, aspect, phase);
  vec3 rayColor = mix(vec3(0.12, 0.55, 0.72), vec3(0.58, 0.92, 0.98), pow(y, 0.85));
  waterColor += rayColor * rays * 0.62;

  float caustics = surfaceCaustics(waterUv, aspect, phase);
  waterColor += vec3(0.45, 0.88, 0.96) * caustics;

  waterColor += particleLayer(uv, aspect, phase, 16.0, 2.0, 0.55, 0.0, 11.3, rays) * 0.55;
  waterColor += particleLayer(uv, aspect, phase, 10.5, 3.0, 0.12, 0.0, 37.9, rays) * 0.85;
  waterColor += particleLayer(uv, aspect, phase, 6.5, 4.0, 0.10, 1.0, 73.1, rays) * 0.95;
  waterColor += particleLayer(uv, aspect, phase, 3.4, 5.0, 0.78, 1.0, 129.7, rays) * 0.65;

  vec2 vigUv = uv * 2.0 - 1.0;
  float vignette = 1.0 - dot(vigUv * vec2(0.55, 0.68), vigUv * vec2(0.55, 0.68)) * 0.42;
  waterColor *= clamp(vignette, 0.52, 1.0);

  vec3 color = acesFilm(waterColor * 1.12);
  color = pow(color, vec3(1.0 / 2.2));

  float dither = (hash12(gl_FragCoord.xy + fract(uTime) * 100.0) - 0.5) / 255.0;
  color += dither;

  fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

function compileShader(type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compilation failed:\n${info}`);
  }
  return shader;
}

const vertexShader = compileShader(gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
const fragmentShader = compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);

const program = gl.createProgram();
gl.attachShader(program, vertexShader);
gl.attachShader(program, fragmentShader);
gl.linkProgram(program);

if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
  const info = gl.getProgramInfoLog(program);
  throw new Error(`Program linking failed:\n${info}`);
}

gl.useProgram(program);

const uResolution = gl.getUniformLocation(program, 'uResolution');
const uTime = gl.getUniformLocation(program, 'uTime');

const vao = gl.createVertexArray();
gl.bindVertexArray(vao);

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.floor(window.innerWidth * dpr);
  const height = Math.floor(window.innerHeight * dpr);

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
  }
}

window.addEventListener('resize', resize, { passive: true });
resize();

const startTime = performance.now();

function render(now) {
  const elapsedSeconds = (now - startTime) * 0.001;
  gl.uniform2f(uResolution, canvas.width, canvas.height);
  gl.uniform1f(uTime, elapsedSeconds);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  requestAnimationFrame(render);
}

requestAnimationFrame(render);
