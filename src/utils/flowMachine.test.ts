import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_PRESET_LIST,
  FLOW_TIMELINE,
  OFFICE_HALF_EXTENT,
  PATH_TO_AUTOMATION,
  PATH_TO_RAG,
  PATH_TO_RECEPTION,
  TOTAL_FLOW_DURATION,
  WORKSTATIONS,
  WORKSTATION_BY_ID,
  evaluateFlow,
  samplePolyline,
} from './flowMachine';

test('all 4 workstations sit inside the 16x16 grid bounds', () => {
  assert.equal(WORKSTATIONS.length, 4);
  const expectedIds = ['reception', 'rag', 'automation', 'closing'];
  assert.deepEqual(
    WORKSTATIONS.map((w) => w.id),
    expectedIds,
  );

  for (const station of WORKSTATIONS) {
    assert.ok(Math.abs(station.avatarHome[0]) < OFFICE_HALF_EXTENT - 1);
    assert.ok(Math.abs(station.avatarHome[1]) < OFFICE_HALF_EXTENT - 1);
    assert.ok(Math.abs(station.deskPosition[0]) < OFFICE_HALF_EXTENT);
    assert.ok(Math.abs(station.deskPosition[2]) < OFFICE_HALF_EXTENT);
  }
});

test('all camera presets stay safely above the floor plane', () => {
  assert.equal(CAMERA_PRESET_LIST.length, 3);
  for (const preset of CAMERA_PRESET_LIST) {
    assert.ok(preset.position[1] > 2, `${preset.id} camera Y must be above floor`);
    assert.ok(preset.target[1] >= 0, `${preset.id} target Y must be >= 0`);
  }
});

test('idle evaluation keeps Reception at home desk with no active bubbles', () => {
  const state = evaluateFlow(null);
  assert.equal(state.phase, 'idle');
  assert.equal(state.isRunning, false);
  assert.equal(state.isComplete, false);
  assert.equal(state.receptionIsWalking, false);
  assert.deepEqual(state.receptionPos, WORKSTATION_BY_ID.reception.avatarHome);
  assert.deepEqual(state.bubbles, {});
  assert.equal(state.activeStepIndex, -1);
});

test('flow transitions sequentially through Reception -> RAG -> Automation -> Reception', () => {
  const observedPhases: string[] = [];
  let t = 0.05;
  for (const item of FLOW_TIMELINE) {
    const snap = evaluateFlow(t);
    observedPhases.push(snap.phase);
    t += item.duration;
  }

  assert.deepEqual(observedPhases, [
    'intake',
    'walk_to_rag',
    'consult_rag',
    'walk_to_automation',
    'consult_automation',
    'walk_to_reception',
    'complete',
  ]);
});

test('walking phases move Reception smoothly along waypoints and display status bubbles', () => {
  const intakeTime = 0.5;
  const walkRagTime = 1.5 + 1.3;
  const consultRagTime = 1.5 + 2.6 + 1.0;
  const walkAutoTime = 1.5 + 2.6 + 2.0 + 1.2;
  const consultAutoTime = 1.5 + 2.6 + 2.0 + 2.4 + 1.0;
  const walkBackTime = 1.5 + 2.6 + 2.0 + 2.4 + 2.0 + 1.3;
  const doneTime = TOTAL_FLOW_DURATION + 0.2;

  const intake = evaluateFlow(intakeTime);
  assert.equal(intake.phase, 'intake');
  assert.ok(intake.bubbles.reception);

  const walkingRag = evaluateFlow(walkRagTime);
  assert.equal(walkingRag.phase, 'walk_to_rag');
  assert.equal(walkingRag.receptionIsWalking, true);
  assert.ok(walkingRag.bubbles.reception);

  const consultRag = evaluateFlow(consultRagTime);
  assert.equal(consultRag.phase, 'consult_rag');
  assert.equal(consultRag.receptionIsWalking, false);
  assert.ok(consultRag.bubbles.rag);
  assert.ok(consultRag.bubbles.reception);

  const walkingAuto = evaluateFlow(walkAutoTime);
  assert.equal(walkingAuto.phase, 'walk_to_automation');
  assert.equal(walkingAuto.receptionIsWalking, true);

  const consultAuto = evaluateFlow(consultAutoTime);
  assert.equal(consultAuto.phase, 'consult_automation');
  assert.ok(consultAuto.bubbles.automation);
  assert.ok(consultAuto.bubbles.reception);

  const walkingBack = evaluateFlow(walkBackTime);
  assert.equal(walkingBack.phase, 'walk_to_reception');
  assert.equal(walkingBack.receptionIsWalking, true);

  const done = evaluateFlow(doneTime);
  assert.equal(done.phase, 'complete');
  assert.equal(done.isComplete, true);
  assert.equal(done.isRunning, false);
  assert.deepEqual(done.receptionPos, WORKSTATION_BY_ID.reception.avatarHome);
  assert.ok(done.bubbles.reception);
  assert.ok(done.bubbles.closing);
});

test('polyline sampler starts and ends at exact endpoints for all three paths', () => {
  for (const path of [PATH_TO_RAG, PATH_TO_AUTOMATION, PATH_TO_RECEPTION]) {
    const start = samplePolyline(path, 0);
    const end = samplePolyline(path, 1);
    assert.ok(Math.abs(start.position[0] - path[0][0]) < 1e-6);
    assert.ok(Math.abs(start.position[1] - path[0][1]) < 1e-6);
    assert.ok(Math.abs(end.position[0] - path[path.length - 1][0]) < 1e-6);
    assert.ok(Math.abs(end.position[1] - path[path.length - 1][1]) < 1e-6);
  }
});
