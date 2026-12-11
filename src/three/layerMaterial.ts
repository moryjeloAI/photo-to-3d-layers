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
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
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
    },
    transparent: true,
    depthWrite: false,
    side,
    toneMapped: false,
  });
}
