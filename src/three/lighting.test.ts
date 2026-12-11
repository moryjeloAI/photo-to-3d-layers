import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLightPosition,
  projectToCasterPlane,
  resolveLighting,
  roleLightWeight,
  roleShadowWeight,
} from './lighting';

test('resolveLighting fills defaults for projects saved before lighting existed', () => {
  const l = resolveLighting({ shadowDirX: -0.4, shadowDirY: 0.6, shadowStrength: 0.2, shadowSoftness: 0.5 });
  assert.equal(l.enabled, true);
  assert.equal(l.x, -0.4);
  assert.equal(l.y, 0.6);
  assert.ok(l.intensity > 0);
  assert.ok(l.rim > 0);
  assert.match(l.color, /^#/);
});

test('resolveLighting clamps out-of-range values', () => {
  const l = resolveLighting({ shadowDirX: 9, lightIntensity: -3, lightHeight: 4 });
  assert.equal(l.x, 1.5);
  assert.equal(l.intensity, 0);
  assert.equal(l.height, 1);
});

test('light sits in front of the nearest layer', () => {
  const lp = computeLightPosition({ x: 0, y: 0, height: 0 }, 9.6, 5.4, 1.2);
  assert.ok(lp.z > 1.2);
});

test('a shadow shifts away from the light as the caster moves', () => {
  const light = { x: -3, y: 2, z: 6 };
  // Receiver point directly behind a caster point at x=0 vs x=2
  const a = projectToCasterPlane(light, { x: 0.5, y: 0, z: -1 }, 0);
  const b = projectToCasterPlane(light, { x: 2.5, y: 0, z: -1 }, 0);
  assert.ok(a && b);
  assert.ok(b!.x > a!.x);
  // Light behind the receiver casts nothing
  assert.equal(projectToCasterPlane({ x: 0, y: 0, z: -5 }, { x: 0, y: 0, z: -1 }, 0), null);
});

test('backgrounds keep their baked light and cast no shadow', () => {
  assert.equal(roleLightWeight('background', false), 0);
  assert.equal(roleShadowWeight('subject', true), 0);
  assert.equal(roleLightWeight('subject', false), 1);
});
