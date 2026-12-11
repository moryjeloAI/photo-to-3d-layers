import * as THREE from 'three';
import type { BlendMode } from '../types/frost';

export function blendModeToUniformInt(mode: BlendMode): number {
  switch (mode) {
    case 'multiply':
      return 1;
    case 'screen':
      return 2;
    case 'overlay':
      return 3;
    default:
      return 0;
  }
}

export const LAYER_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  uniform sampler2D uDepthMap;
  uniform float uHasDepthMap;
  uniform float uRelief;

  void main() {
    vUv = uv;
    vec3 pos = position;
    if (uHasDepthMap > 0.5 && uRelief > 0.001) {
      float d = texture2D(uDepthMap, uv).r;
      pos.z += (d - 0.5) * uRelief * 1.4;
    }
    vec4 worldPos = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPos.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

export const LAYER_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vUv;

  uniform sampler2D uMap;
  uniform sampler2D uBackdropMap;
  uniform vec2 uViewportSize;
  uniform float uBlendMode;
  uniform vec2 uTexelSize;
  uniform float uOpacity;
  uniform float uBlurRadius;
  uniform vec3 uHazeColor;
  uniform float uHazeAmount;
  uniform float uExposure;
  uniform float uWarmth;
  uniform float uTint;
  uniform float uSaturation;
  uniform float uContrast;
  uniform float uCornerRadius;
  uniform float uAspect;
  uniform float uFrameBorderAlpha;

  // Interactive key light (positions are in layer-group space)
  varying vec3 vWorldPos;
  uniform mat4 uToGroup;
  uniform vec3 uLightPos;
  uniform vec3 uLightColor;
  uniform float uLightAmount;
  uniform float uRimStrength;
  uniform float uAttenRef;
  uniform sampler2D uDepthMap;
  uniform float uHasDepthMap;

  vec3 linearToSrgbVec(vec3 c) {
    vec3 low = c * 12.92;
    vec3 high = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
    return mix(low, high, step(vec3(0.0031308), c));
  }

  vec3 srgbToLinearVec(vec3 c) {
    vec3 low = c / 12.92;
    vec3 high = pow(max((c + 0.055) / 1.055, vec3(0.0)), vec3(2.4));
    return mix(low, high, step(vec3(0.04045), c));
  }

  // 13-tap Poisson / disc bokeh kernel
  vec4 sampleDof(sampler2D tex, vec2 uv, vec2 pxRadius) {
    if (pxRadius.x <= 0.0002 && pxRadius.y <= 0.0002) {
      return texture2D(tex, uv);
    }
    vec2 taps[12];
    taps[0] = vec2(-0.326, -0.406);
    taps[1] = vec2(-0.840, -0.074);
    taps[2] = vec2(-0.696,  0.457);
    taps[3] = vec2(-0.203,  0.621);
    taps[4] = vec2( 0.962, -0.195);
    taps[5] = vec2( 0.473, -0.480);
    taps[6] = vec2( 0.519,  0.767);
    taps[7] = vec2( 0.185, -0.893);
    taps[8] = vec2( 0.507,  0.064);
    taps[9] = vec2( 0.896,  0.412);
    taps[10] = vec2(-0.322, -0.933);
    taps[11] = vec2(-0.792, -0.598);

    vec4 sum = texture2D(tex, uv);
    for (int i = 0; i < 12; i++) {
      vec2 suv = clamp(uv + taps[i] * pxRadius, vec2(0.001), vec2(0.999));
      sum += texture2D(tex, suv);
    }
    return sum / 13.0;
  }

  float sdRoundedBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  void main() {
    vec4 tex = sampleDof(uMap, vUv, uTexelSize * uBlurRadius);

    // Rounded card/frame clipping
    if (uCornerRadius > 0.0001) {
      vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
      vec2 b = vec2(uAspect * 0.5, 0.5);
      float dist = sdRoundedBox(p, b, uCornerRadius);
      float aa = 0.004;
      float mask = 1.0 - smoothstep(-aa, aa, dist);
      tex.a *= mask;

      // Hairline inner stroke in Front frame mode
      if (uFrameBorderAlpha > 0.01) {
        float borderBand = smoothstep(-0.008, -0.003, dist) * (1.0 - smoothstep(-0.003, 0.001, dist));
        tex.rgb = mix(tex.rgb, vec3(1.0), borderBand * uFrameBorderAlpha * 0.22);
      }
    }

    if (tex.a * uOpacity < 0.008) {
      discard;
    }

    vec3 col = tex.rgb;

    // Exposure
    col *= exp2(uExposure * 1.4);

    // Contrast
    col = (col - 0.5) * (1.0 + uContrast * 0.75) + 0.5;

    // Warmth & Tint
    col.r += uWarmth * 0.12;
    col.b -= uWarmth * 0.12;
    col.g += uTint * 0.10;

    // Saturation
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(lum), col, 1.0 + uSaturation);

    // Key light: shading, distance falloff, rim light and core shadow all follow
    // where this layer sits relative to the light, so moving a layer relights it.
    if (uLightAmount > 0.001 || uRimStrength > 0.001) {
      vec3 P = (uToGroup * vec4(vWorldPos, 1.0)).xyz;
      vec3 Lv = uLightPos - P;
      float dist = max(length(Lv), 0.001);
      vec3 L = Lv / dist;
      float lxyLen = length(L.xy);
      vec2 l2 = lxyLen > 0.0001 ? L.xy / lxyLen : vec2(0.0, 1.0);
      vec2 uvScale = vec2(1.0 / max(uAspect, 0.01), 1.0);

      // Pseudo normal: a soft dome built from the cutout's alpha at two scales
      // (body shape + edge detail), refined by the depth map when there is one.
      vec2 R1 = uvScale * 0.07;
      vec2 R2 = uvScale * 0.018;
      float bx = texture2D(uMap, vUv + vec2(R1.x, 0.0)).a - texture2D(uMap, vUv - vec2(R1.x, 0.0)).a;
      float by = texture2D(uMap, vUv + vec2(0.0, R1.y)).a - texture2D(uMap, vUv - vec2(0.0, R1.y)).a;
      float ex = texture2D(uMap, vUv + vec2(R2.x, 0.0)).a - texture2D(uMap, vUv - vec2(R2.x, 0.0)).a;
      float ey = texture2D(uMap, vUv + vec2(0.0, R2.y)).a - texture2D(uMap, vUv - vec2(0.0, R2.y)).a;
      vec3 n = vec3(-(bx * 0.8 + ex * 0.7), -(by * 0.8 + ey * 0.7), 1.0);
      if (uHasDepthMap > 0.5) {
        vec2 D = uvScale * 0.012;
        float dx = texture2D(uDepthMap, vUv + vec2(D.x, 0.0)).r - texture2D(uDepthMap, vUv - vec2(D.x, 0.0)).r;
        float dy = texture2D(uDepthMap, vUv + vec2(0.0, D.y)).r - texture2D(uDepthMap, vUv - vec2(0.0, D.y)).r;
        n.xy -= vec2(dx, dy) * 3.0;
      }
      n = normalize(n);

      float lambert = max(dot(n, L), 0.0);
      float flatFacing = max(L.z, 0.3);
      float shade = clamp(lambert / flatFacing, 0.35, 1.5);
      // Inverse-square-ish falloff relative to the stack center: closer = brighter
      float atten = clamp(pow(uAttenRef / dist, 1.6), 0.5, 1.6);
      vec3 tint = mix(vec3(1.0), uLightColor, 0.35);
      col *= mix(vec3(1.0), tint * shade * atten, uLightAmount);

      // Rim light on the silhouette edge that faces the light.
      vec2 rimOff = l2 * uvScale * 0.008;
      float aT1 = texture2D(uMap, vUv + rimOff).a;
      float aT2 = texture2D(uMap, vUv + rimOff * 2.2).a;
      float rim = tex.a * clamp(1.0 - 0.5 * (aT1 + aT2), 0.0, 1.0);
      float grazing = 0.35 + 0.65 * clamp(lxyLen * 1.4, 0.0, 1.0);
      col += uLightColor * rim * uRimStrength * grazing * atten * 1.1;

      // Core shadow on the edge turned away from the light.
      float aA = texture2D(uMap, vUv - rimOff * 2.5).a;
      float core = tex.a * clamp(1.0 - aA, 0.0, 1.0);
      col *= 1.0 - core * 0.4 * uLightAmount * grazing;
    }

    // Aerial perspective / atmosphere haze
    col = mix(col, uHazeColor, clamp(uHazeAmount, 0.0, 0.92));

    col = clamp(col, 0.0, 1.0);

    // Real multi-pass framebuffer blend modes (1=multiply, 2=screen, 3=overlay)
    if (uBlendMode > 0.5 && uViewportSize.x > 0.5 && uViewportSize.y > 0.5) {
      vec2 screenUv = clamp(gl_FragCoord.xy / uViewportSize, vec2(0.0), vec2(1.0));
      vec4 dst = texture2D(uBackdropMap, screenUv);
      if (dst.a > 0.004) {
        vec3 dstSrgb = clamp(dst.rgb / dst.a, 0.0, 1.0);
        vec3 srcSrgb = clamp(linearToSrgbVec(col), 0.0, 1.0);
        vec3 blended = srcSrgb;
        if (uBlendMode < 1.5) {
          blended = srcSrgb * dstSrgb;
        } else if (uBlendMode < 2.5) {
          blended = 1.0 - (1.0 - srcSrgb) * (1.0 - dstSrgb);
        } else {
          vec3 dark = 2.0 * srcSrgb * dstSrgb;
          vec3 light = 1.0 - 2.0 * (1.0 - srcSrgb) * (1.0 - dstSrgb);
          blended = mix(dark, light, step(vec3(0.5), dstSrgb));
        }
        vec3 outSrgb = mix(srcSrgb, blended, dst.a);
        col = clamp(srgbToLinearVec(outSrgb), 0.0, 1.0);
      }
    }

    gl_FragColor = vec4(col, tex.a * uOpacity);
    #include <colorspace_fragment>
  }
`;

let sharedEmptyBackdrop: THREE.DataTexture | null = null;
function getEmptyBackdropTexture(): THREE.DataTexture {
  if (!sharedEmptyBackdrop) {
    sharedEmptyBackdrop = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
    sharedEmptyBackdrop.needsUpdate = true;
  }
  return sharedEmptyBackdrop;
}

export function createLayerShaderMaterial(
  texture: THREE.Texture,
  aspect: number,
  side: THREE.Side = THREE.DoubleSide
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: LAYER_VERTEX_SHADER,
    fragmentShader: LAYER_FRAGMENT_SHADER,
    uniforms: {
      uMap: { value: texture },
      uBackdropMap: { value: getEmptyBackdropTexture() },
      uViewportSize: { value: new THREE.Vector2(1, 1) },
      uBlendMode: { value: 0 },
      uDepthMap: { value: null },
      uHasDepthMap: { value: 0 },
      uRelief: { value: 0 },
      uTexelSize: { value: new THREE.Vector2(1 / 1024, 1 / 1024) },
      uOpacity: { value: 1 },
      uBlurRadius: { value: 0 },
      uHazeColor: { value: new THREE.Color('#AFC0FF') },
      uHazeAmount: { value: 0 },
      uExposure: { value: 0 },
      uWarmth: { value: 0 },
      uTint: { value: 0 },
      uSaturation: { value: 0 },
      uContrast: { value: 0 },
      uCornerRadius: { value: 0.032 },
      uAspect: { value: aspect },
      uFrameBorderAlpha: { value: 0 },
      uToGroup: { value: new THREE.Matrix4() },
      uLightPos: { value: new THREE.Vector3(0, 0, 6) },
      uLightColor: { value: new THREE.Color('#FFE7C7') },
      uLightAmount: { value: 0 },
      uRimStrength: { value: 0 },
      uAttenRef: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    side,
    toneMapped: false,
  });
}

export const SHADOW_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

// Projects a caster layer's silhouette from the key light onto a receiver layer.
// The mesh sits on the receiver, so the shadow lands only where the receiver has pixels.
export const SHADOW_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  uniform sampler2D uReceiverMap;
  uniform sampler2D uCasterMap;
  uniform mat4 uToGroup;
  uniform vec3 uLightPos;
  uniform float uCasterZ;
  uniform vec2 uCasterCenter;
  uniform vec2 uCasterSize;
  uniform float uStrength;
  uniform float uSoftness;
  uniform float uAspect;
  uniform vec3 uShadowColor;

  uniform float uCasterTexSize;
  uniform float uThrow;

  float casterAlpha(vec2 uv, float bias) {
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
    return texture2D(uCasterMap, uv, bias).a;
  }

  void main() {
    if (uStrength < 0.002) discard;
    float recA = texture2D(uReceiverMap, vUv).a;
    if (recA < 0.02) discard;

    vec3 P = (uToGroup * vec4(vWorldPos, 1.0)).xyz;
    // Flat cut-outs read best with a shortened shadow throw, so project onto a
    // virtual plane between caster and receiver (uThrow = 1 is physically exact).
    float realGap = uCasterZ - P.z;
    if (realGap <= 0.0) discard;
    P.z = uCasterZ - realGap * uThrow;
    float denom = P.z - uLightPos.z;
    if (denom > -0.0001) discard;
    float t = (uCasterZ - uLightPos.z) / denom;
    vec2 Q = uLightPos.xy + (P.xy - uLightPos.xy) * t;
    vec2 cuv = (Q - uCasterCenter) / uCasterSize + 0.5;

    float gap = realGap;
    float r = 0.003 + gap * (0.012 + uSoftness * 0.05);
    vec2 rad = vec2(r / max(uAspect, 0.01), r);
    // Mip bias gives a cheap wide blur; a small rotated disc smooths it out.
    float bias = clamp(log2(max(r * uCasterTexSize, 1.0)) - 1.0, 0.0, 7.0);
    float sum = casterAlpha(cuv, bias) * 2.0;
    sum += casterAlpha(cuv + vec2( 0.70,  0.10) * rad, bias);
    sum += casterAlpha(cuv + vec2(-0.10,  0.70) * rad, bias);
    sum += casterAlpha(cuv + vec2(-0.70, -0.10) * rad, bias);
    sum += casterAlpha(cuv + vec2( 0.10, -0.70) * rad, bias);
    sum += casterAlpha(cuv + vec2( 0.45,  0.45) * rad * 0.55, bias);
    sum += casterAlpha(cuv + vec2(-0.45,  0.45) * rad * 0.55, bias);
    sum += casterAlpha(cuv + vec2(-0.45, -0.45) * rad * 0.55, bias);
    sum += casterAlpha(cuv + vec2( 0.45, -0.45) * rad * 0.55, bias);
    float a = (sum / 10.0) * uStrength * recA / (1.0 + gap * 0.5);
    if (a < 0.004) discard;
    gl_FragColor = vec4(uShadowColor, a);
    #include <colorspace_fragment>
  }
`;

export function createShadowMaterial(
  receiverMap: THREE.Texture,
  casterMap: THREE.Texture,
  aspect: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: SHADOW_VERTEX_SHADER,
    fragmentShader: SHADOW_FRAGMENT_SHADER,
    uniforms: {
      uReceiverMap: { value: receiverMap },
      uCasterMap: { value: casterMap },
      uToGroup: { value: new THREE.Matrix4() },
      uLightPos: { value: new THREE.Vector3(0, 0, 6) },
      uCasterZ: { value: 0 },
      uCasterCenter: { value: new THREE.Vector2() },
      uCasterSize: { value: new THREE.Vector2(1, 1) },
      uStrength: { value: 0 },
      uSoftness: { value: 0.5 },
      uAspect: { value: aspect },
      uShadowColor: { value: new THREE.Color('#05060C') },
      uCasterTexSize: { value: 1024 },
      uThrow: { value: 0.45 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}
