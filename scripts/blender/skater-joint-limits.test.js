// The joint limit data file of the skaters (#504): each joint of the Mixamo
// rig has a limit, and each value has a source or a reason. The Python unit
// tests of the gate measures run here also, when python3 and numpy are
// installed.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(readFileSync(join(here, 'skater_joint_limits.json'), 'utf8'));

const sides = ['Left', 'Right'];
const fingers = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];
const MIXAMO_JOINTS = [
  'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'HeadTop_End',
  ...sides.flatMap((s) => [
    `${s}Shoulder`, `${s}Arm`, `${s}ForeArm`, `${s}Hand`,
    ...fingers.flatMap((f) => [1, 2, 3, 4].map((i) => `${s}Hand${f}${i}`)),
    `${s}UpLeg`, `${s}Leg`, `${s}Foot`, `${s}ToeBase`, `${s}Toe_End`,
  ]),
];

describe('skater_joint_limits.json', () => {
  it('has a profile for each of the 65 joints of the rig', () => {
    expect(MIXAMO_JOINTS).toHaveLength(65);
    expect(Object.keys(data.joints).sort()).toEqual([...MIXAMO_JOINTS].sort());
    for (const joint of MIXAMO_JOINTS) {
      expect(data.profiles[data.joints[joint]], joint).toBeDefined();
    }
  });

  it('gives the left and the right joint the same profile', () => {
    for (const joint of MIXAMO_JOINTS.filter((j) => j.startsWith('Left'))) {
      expect(data.joints[joint.replace('Left', 'Right')], joint).toBe(data.joints[joint]);
    }
  });

  it('has a source or a reason for each profile and each value', () => {
    const sources = Object.keys(data.sources);
    for (const [name, profile] of Object.entries(data.profiles)) {
      expect(profile.source || profile.reason, name).toBeTruthy();
      const kinds = Object.values(profile.dof).map((d) => d.kind).sort();
      expect(kinds.includes('twist') && kinds.includes('swing_a'), name).toBe(true);
      expect(kinds).toHaveLength(3);
      for (const [key, dof] of Object.entries(profile.dof)) {
        expect(dof.source || dof.reason, `${name} ${key}`).toBeTruthy();
        expect(dof.min, `${name} ${key}`).toBeLessThanOrEqual(0);
        expect(dof.max, `${name} ${key}`).toBeGreaterThanOrEqual(0);
        expect(dof.max - dof.min, `${name} ${key}`).toBeGreaterThan(0);
        for (const source of (dof.source || '').split(',').map((x) => x.trim()).filter(Boolean)) {
          expect(sources, `${name} ${key}`).toContain(source);
        }
      }
    }
  });

  it('has the flip and ground limits of the issue', () => {
    expect(data.checks.skate_below_ground_max_m.value).toBe(0.005);
    for (const key of ['ankle_flip_max_deg_per_frame', 'wheel_flip_max_deg_per_frame']) {
      expect(data.checks[key].value, key).toBeGreaterThan(0);
      expect(data.checks[key].value, key).toBeLessThan(175);
      expect(data.checks[key].reason || data.checks[key].source, key).toBeTruthy();
    }
  });

  it('keeps the 13 Crossroads limits, with FAIL above WARN', () => {
    const { limits, impossible } = data.anatomy;
    expect(Object.keys(limits)).toHaveLength(13);
    for (const key of Object.keys(limits)) {
      expect(impossible[key], key).toBeGreaterThan(limits[key]);
    }
  });
});

const numpy = spawnSync('python3', ['-c', 'import numpy'], { encoding: 'utf8' });

describe('joint_gate.py', () => {
  it.skipIf(numpy.status !== 0)('passes its Python unit tests', () => {
    const run = spawnSync('python3', ['-B', '-m', 'unittest', join(here, 'test_joint_gate.py')], { encoding: 'utf8' });
    expect(run.status, run.stderr).toBe(0);
  });
});
