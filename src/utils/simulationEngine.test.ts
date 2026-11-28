import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_PRESET_LIST,
  GRID_SIZE,
  MAX_SMOKE_PARTICLES,
  MAX_SPARK_PARTICLES,
  MAX_TASK_BOXES,
  STATION_BY_ID,
} from '../types/simulation';
import {
  createInitialEngineState,
  stepSimulation,
  toggleChaosFlag,
  toggleDefenseFlag,
  unleashFullChaos,
} from './simulationEngine';

function advanceSeconds(state: ReturnType<typeof createInitialEngineState>, seconds: number, step = 0.1) {
  const steps = Math.round(seconds / step);
  for (let i = 0; i < steps; i++) {
    stepSimulation(state, step);
  }
}

test('spatial topology matches 20x20 Hub & Spoke coordinates and safe camera presets', () => {
  assert.equal(GRID_SIZE, 20);
  assert.deepEqual(STATION_BY_ID.intake.position, [-6, 0, 6]);
  assert.deepEqual(STATION_BY_ID.reasoning.position, [-6, 0, -6]);
  assert.deepEqual(STATION_BY_ID.tools.position, [6, 0, -6]);
  assert.deepEqual(STATION_BY_ID.delivery.position, [6, 0, 6]);

  for (const preset of CAMERA_PRESET_LIST) {
    assert.ok(preset.position[1] >= 4, `Camera ${preset.id} must stay well above floor`);
    assert.ok(preset.target[1] >= 0, `Target ${preset.id} must not clip underground`);
  }
});

test('initial baseline starts calm and healthy with all 4 defenses OFF', () => {
  const state = createInitialEngineState(100);
  assert.equal(state.health, 'healthy');
  assert.equal(state.telemetry.chaosIndex, 0);
  assert.equal(state.defenses.redisQueue, false);
  assert.equal(state.defenses.schemaGuardrails, false);
  assert.equal(state.defenses.selfHealing, false);
  assert.equal(state.defenses.loopBreaker, false);

  const initialCompleted = state.telemetry.tasksCompleted;
  advanceSeconds(state, 5);
  assert.equal(state.health, 'healthy');
  assert.ok(
    state.telemetry.tasksCompleted > initialCompleted,
    'Baseline autonomous loop should complete tasks cleanly',
  );
});

test('Traffic Spike piles boxes at Intake and Redis Queue aligns them into a neat queue', () => {
  const state = createInitialEngineState(200);
  toggleChaosFlag(state, 'trafficSpike', true);
  advanceSeconds(state, 3);

  const piled = state.taskBoxes.filter((b) => b.stage === 'intake_pile');
  assert.ok(piled.length >= 6, 'Unmitigated Traffic Spike should pile boxes on the floor');
  assert.equal(state.agents.intake.status, 'Overloaded!');

  // Hot-swap Redis Queue defense ON mid-chaos
  toggleDefenseFlag(state, 'redisQueue', true);
  assert.equal(
    state.taskBoxes.filter((b) => b.stage === 'intake_pile').length,
    0,
    'All floor pile boxes must immediately convert to intake_queue',
  );
  assert.ok(
    state.taskBoxes.some((b) => b.stage === 'intake_queue'),
    'Queued boxes should form orderly single-file queue',
  );
  advanceSeconds(state, 1);
  assert.equal(state.agents.intake.status, 'Processing');
});

test('Infinite Agent Loop surges Token Burn & smoke; Loop Breaker halts at 3 retries and clears smoke', () => {
  const state = createInitialEngineState(300);
  toggleChaosFlag(state, 'infiniteLoop', true);
  const startBurn = state.telemetry.tokensBurnedUsd;
  advanceSeconds(state, 3);

  assert.ok(
    state.telemetry.tokensBurnedUsd - startBurn > 10,
    'Infinite loop should aggressively burn tokens',
  );
  assert.ok(
    state.smokeParticles.some((p) => p.active),
    'Voxel smoke cubes should rise from Central Core during unmitigated loop',
  );
  assert.equal(state.agents.intake.status, 'Retrying...');
  assert.equal(state.agents.reasoning.status, 'Retrying...');

  // Hot-swap Loop & Budget Breaker ON
  toggleDefenseFlag(state, 'loopBreaker', true);
  assert.equal(state.telemetry.loopRetries, 3);
  assert.equal(
    state.smokeParticles.some((p) => p.active),
    false,
    'Loop Breaker should clear voxel smoke from the Core',
  );

  const burnAfterBreak = state.telemetry.tokensBurnedUsd;
  advanceSeconds(state, 2);
  assert.ok(
    state.telemetry.tokensBurnedUsd - burnAfterBreak < 0.25,
    'Runaway token burn must remain frozen after Loop Breaker trips',
  );
});

test('Hallucination Cascade triggers red flash & alerts; Schema Guardrails intercept & sanitize at Core', () => {
  const state = createInitialEngineState(400);
  toggleChaosFlag(state, 'hallucinationCascade', true);
  advanceSeconds(state, 3);

  assert.ok(
    state.logs.some((l) => l.message.includes('BAD PAYLOAD EXECUTED!')),
    'Unmitigated hallucination should log BAD PAYLOAD EXECUTED!',
  );

  // Hot-swap Strict Schema Guardrails ON
  toggleDefenseFlag(state, 'schemaGuardrails', true);
  advanceSeconds(state, 3.5);

  assert.ok(
    state.telemetry.guardrailBlockedCount > 0,
    'Schema Guardrails must intercept crimson hallucination boxes',
  );
  assert.ok(
    state.logs.some((l) => l.tag === 'GUARDRAIL' && l.message.includes('Blocked invalid JSON')),
    'Guardrail interception should appear in live event log',
  );
});

test('Kill External API stalls Tool Engine; Self-Healing bypass restores throughput and Uptime > 95%', () => {
  const state = createInitialEngineState(500);
  toggleChaosFlag(state, 'killExternalApi', true);
  advanceSeconds(state, 3.5);

  assert.equal(state.agents.tools.status, 'Blocked');
  assert.ok(
    state.sparkParticles.some((sp) => sp.active),
    'Dead Tool Engine should emit red spark cubes',
  );

  const completedWhileDead = state.telemetry.tasksCompleted;
  advanceSeconds(state, 2.5);
  assert.equal(
    state.telemetry.tasksCompleted,
    completedWhileDead,
    'Completed throughput must stall at 0 while Tool Engine is dead without Self-Healing',
  );

  // Hot-swap Self-Healing & Fallbacks ON
  toggleDefenseFlag(state, 'selfHealing', true);
  advanceSeconds(state, 5);

  assert.equal(state.agents.tools.status, 'Rerouting...');
  assert.ok(
    state.telemetry.tasksCompleted > completedWhileDead,
    'Golden bypass conduit should resume completed task throughput',
  );
  assert.ok(
    state.telemetry.uptimePct >= 95,
    `Self-Healing must stabilize Uptime above 95% (got ${state.telemetry.uptimePct.toFixed(1)}%)`,
  );
});

test('UNLEASH FULL CHAOS stays strictly within 60 FPS entity caps', () => {
  const state = createInitialEngineState(600);
  unleashFullChaos(state);
  advanceSeconds(state, 8);

  assert.equal(state.health, 'critical');
  assert.equal(state.telemetry.chaosIndex, 100);
  assert.ok(state.taskBoxes.length <= MAX_TASK_BOXES);
  assert.equal(state.smokeParticles.length, MAX_SMOKE_PARTICLES);
  assert.equal(state.sparkParticles.length, MAX_SPARK_PARTICLES);

  // Flip all 4 defenses ON mid-meltdown
  toggleDefenseFlag(state, 'redisQueue', true);
  toggleDefenseFlag(state, 'schemaGuardrails', true);
  toggleDefenseFlag(state, 'selfHealing', true);
  toggleDefenseFlag(state, 'loopBreaker', true);
  advanceSeconds(state, 5);

  assert.ok(
    state.telemetry.chaosIndex <= 30,
    'All 4 defenses active should dramatically reduce Chaos Index',
  );
  assert.ok(
    state.telemetry.uptimePct >= 94,
    `All 4 defenses should recover Uptime near 95%+ (got ${state.telemetry.uptimePct.toFixed(1)}%)`,
  );
});

test('agents walk smoothly along waypoints without jittering or crawling in place', () => {
  const state = createInitialEngineState(777);
  toggleChaosFlag(state, 'infiniteLoop', true);

  // Sample Reasoning & Intake over 0.6s at 60Hz to confirm continuous forward travel toward Core
  const startReasX = state.agents.reasoning.x;
  const startReasZ = state.agents.reasoning.z;
  const startCycle = state.agents.reasoning.walkCycle;

  let walkingFrames = 0;
  for (let i = 0; i < 36; i++) {
    stepSimulation(state, 1 / 60);
    if (state.agents.reasoning.isWalking) walkingFrames++;
  }

  const movedDist = Math.hypot(
    state.agents.reasoning.x - startReasX,
    state.agents.reasoning.z - startReasZ,
  );
  assert.ok(
    movedDist > 2.0,
    `Reasoning agent must travel smoothly toward Core during loop (moved ${movedDist.toFixed(2)}m)`,
  );
  assert.ok(
    walkingFrames >= 30,
    `Reasoning agent must remain smoothly walking without per-frame start/stop jitter (${walkingFrames}/36 frames)`,
  );
  assert.ok(
    state.agents.reasoning.walkCycle > startCycle + 6,
    'Leg stride cycle must advance proportionally with walked distance',
  );

  // Tool Engine walks with active legs to the blocked position before stopping
  const state2 = createInitialEngineState(888);
  toggleChaosFlag(state2, 'killExternalApi', true);
  stepSimulation(state2, 0.1);
  assert.equal(
    state2.agents.tools.isWalking,
    true,
    'Tool Engine must animate walking legs while moving toward stalled queue',
  );
  advanceSeconds(state2, 1.5);
  assert.equal(
    state2.agents.tools.isWalking,
    false,
    'Tool Engine must stop walking once arrived at stalled queue',
  );
});

