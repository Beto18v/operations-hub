import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_PRESET_LIST,
  CENTRAL_CORE,
  HUB_HALF_EXTENT,
  HUB_STATIONS,
  SCENARIO_TIMELINE,
  STATION_BY_ID,
  TOTAL_SCENARIO_DURATION,
  evaluateScenario,
  getIdleConduitPulseProgress,
  samplePolyline,
} from './systems';

test('all 4 corner stations and central core sit cleanly inside the 20x20 grid', () => {
  assert.equal(HUB_STATIONS.length, 4);
  assert.deepEqual(
    HUB_STATIONS.map((s) => s.id),
    ['nunca-cierro', 'matcher', 'sia', 'ai-lab'],
  );
  assert.equal(CENTRAL_CORE.name, 'n8n & AI Orchestrator');

  for (const station of HUB_STATIONS) {
    assert.ok(Math.abs(station.zoneCenter[0]) < HUB_HALF_EXTENT - 2);
    assert.ok(Math.abs(station.zoneCenter[1]) < HUB_HALF_EXTENT - 2);
    assert.ok(Math.abs(station.avatarHome[0]) < HUB_HALF_EXTENT - 1.5);
    assert.ok(Math.abs(station.avatarHome[1]) < HUB_HALF_EXTENT - 1.5);
    assert.equal(station.scenario.traceSteps.length, 5);
  }
});

test('AI Engineering Lab includes bridge link to https://aienglab.vercel.app', () => {
  const lab = STATION_BY_ID['ai-lab'];
  assert.equal(lab.name, 'AI Engineering Lab');
  assert.equal(lab.externalUrl, 'https://aienglab.vercel.app');
  assert.ok(lab.stackBadgeText.includes('aienglab.vercel.app'));
});

test('all camera presets and station focus targets stay safely above floor plane', () => {
  for (const preset of CAMERA_PRESET_LIST) {
    assert.ok(preset.position[1] > 3, `preset ${preset.id} Y must be > 3`);
    assert.ok(preset.target[1] >= 0, `preset ${preset.id} target Y must be >= 0`);
  }
  for (const station of HUB_STATIONS) {
    assert.ok(station.cameraFocus.position[1] > 3);
    assert.ok(station.cameraFocus.target[1] >= 0);
  }
});

test('each station conduit connects from station corner to central core perimeter', () => {
  for (const station of HUB_STATIONS) {
    const start = samplePolyline(station.conduitPoints, 0, false);
    const end = samplePolyline(station.conduitPoints, 1, false);
    const startDist = Math.hypot(start.position[0], start.position[1]);
    const endDist = Math.hypot(end.position[0], end.position[1]);
    assert.ok(startDist > 6, `${station.id} conduit should start in outer quadrant`);
    assert.ok(endDist < 3.2, `${station.id} conduit should terminate at central core`);
  }
});

test('scenario transitions sequentially through all 5 phases and pulses the central core', () => {
  const observedPhases: string[] = [];
  let t = 0.1;
  for (const item of SCENARIO_TIMELINE) {
    const snap = evaluateScenario('nunca-cierro', t);
    observedPhases.push(snap.phase);
    t += item.duration;
  }

  assert.deepEqual(observedPhases, [
    'dispatch',
    'route_to_core',
    'core_orchestrate',
    'return_sync',
    'complete',
  ]);

  const duringCore = evaluateScenario('matcher', 1.5 + 2.6 + 1.15);
  assert.equal(duringCore.phase, 'core_orchestrate');
  assert.ok(duringCore.corePulseIntensity > 0.85, 'core should pulse strongly during orchestration');
  assert.ok(duringCore.coreBubble, 'core bubble should display during orchestration');

  const finished = evaluateScenario('sia', TOTAL_SCENARIO_DURATION + 0.5);
  assert.equal(finished.phase, 'complete');
  assert.equal(finished.isComplete, true);
  assert.equal(finished.isRunning, false);
  assert.deepEqual(finished.agentPos, STATION_BY_ID.sia.avatarHome);
});

test('idle mode conduit pulses stay strictly within [0, 1)', () => {
  for (let i = 0; i < 4; i++) {
    for (const t of [0, 1.2, 3.7, 12.4]) {
      const p = getIdleConduitPulseProgress(i, t);
      assert.ok(p >= 0 && p < 1);
    }
  }
});
