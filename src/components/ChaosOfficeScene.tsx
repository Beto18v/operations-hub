import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { TranslationDictionary } from '../i18n/translations';
import {
  BYPASS_CONDUIT_POINTS,
  CAMERA_PRESETS,
  GRID_SIZE,
  HEALTH_COLORS,
  LOOP_PINGPONG_POINTS,
  MAX_SMOKE_PARTICLES,
  MAX_SPARK_PARTICLES,
  MAX_TASK_BOXES,
  PAYLOAD_COLORS,
  STATIONS,
  type AgentHudSummary,
  type CameraPresetId,
  type CoreAlertKind,
  type SimulationEngineState,
  type SimulationHudSnapshot,
  type StationConfig,
  type StationId,
  type Vec2Tuple,
  type Vec3Tuple,
} from '../types/simulation';
import { sampleSmoothPath } from '../utils/simulationEngine';

interface ChaosOfficeSceneProps {
  simRef: React.MutableRefObject<SimulationEngineState>;
  hud: SimulationHudSnapshot;
  cameraPreset: CameraPresetId;
  cameraRequestNonce: number;
  onAdvanceSimulation: (dtSeconds: number) => void;
  t: TranslationDictionary;
}

let cachedSoftwareWebGL: boolean | null = null;

function detectSoftwareWebGL(): boolean {
  if (cachedSoftwareWebGL !== null) return cachedSoftwareWebGL;
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      cachedSoftwareWebGL = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareWebGL = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareWebGL;
  } catch {
    cachedSoftwareWebGL = true;
    return true;
  }
}

/**
 * Procedural beveled technical container chassis so payloads read as engineered
 * data packets rather than plain generic cubes.
 */
function createBeveledPayloadGeometry(): THREE.BufferGeometry {
  const s = 0.42;
  const r = 0.08;
  const shape = new THREE.Shape();
  shape.moveTo(-s + r, -s);
  shape.lineTo(s - r, -s);
  shape.quadraticCurveTo(s, -s, s, -s + r);
  shape.lineTo(s, s - r);
  shape.quadraticCurveTo(s, s, s - r, s);
  shape.lineTo(-s + r, s);
  shape.quadraticCurveTo(-s, s, -s, s - r);
  shape.lineTo(-s, -s + r);
  shape.quadraticCurveTo(-s, -s, -s + r, -s);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.62,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.07,
    bevelThickness: 0.07,
  });
  geo.rotateX(Math.PI / 2);
  geo.center();
  return geo;
}

function createConduitCurve(points: Vec2Tuple[], y: number): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3(
    points.map(([x, z]) => new THREE.Vector3(x, y, z)),
    false,
    'catmullrom',
    0.5,
  );
}

// Shared procedural geometries (100% procedural, zero external assets)
const SHARED_BOX = new THREE.BoxGeometry(1, 1, 1);
const SHARED_CYLINDER = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
const SHARED_SHIELD_RING = new THREE.CylinderGeometry(2.55, 2.55, 2.35, 24, 1, true);
const SHARED_CRYSTAL = new THREE.CylinderGeometry(0.46, 0.46, 0.92, 6);
const SHARED_PAYLOAD_CHASSIS = createBeveledPayloadGeometry();
const SHARED_PAYLOAD_BAND = new THREE.BoxGeometry(1.03, 0.22, 1.03);
const SHARED_PAYLOAD_STRIPE = new THREE.BoxGeometry(0.72, 0.09, 0.36);

// Payload chassis dark slate tints per state so beveled metallic bodies contrast cleanly with top bands
const PAYLOAD_BODY_COLORS = {
  normal: '#1b354c',
  hallucination: '#4b1222',
  loop: '#4a2e0b',
  sanitized: '#0e3c2e',
} as const;

const MAX_LOOP_TRAIL_BEADS = 18;
const PULSE_BEADS_PER_CONDUIT = 3;
const TOTAL_CONDUIT_PULSES = STATIONS.length * PULSE_BEADS_PER_CONDUIT;

// Pre-allocated scratch helpers (zero GC inside useFrame)
const _dummy = new THREE.Object3D();
const _tempColor = new THREE.Color();
const _targetHealthColor = new THREE.Color();
const _currentHealthColor = new THREE.Color('#10b981');
const _hemiSkyNormal = new THREE.Color('#e0ecff');
const _hemiSkyAlert = new THREE.Color('#fca5a5');
const _hemiGroundNormal = new THREE.Color('#1e293b');
const _hemiGroundAlert = new THREE.Color('#7f1d1d');

function StudioEnvironment() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmremGenerator = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    return () => {
      scene.environment = null;
      envTarget.dispose();
    };
  }, [gl, scene]);

  return null;
}

/**
 * Studio 3-point lighting rig: soft ambient + cool hemisphere fill + crisp warm directional key + rim light.
 */
function DynamicOfficeLighting({
  simRef,
  isSoftwareGl,
}: {
  simRef: React.MutableRefObject<SimulationEngineState>;
  isSoftwareGl: boolean;
}) {
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const alertLightRef = useRef<THREE.PointLight>(null);
  const coreLightRef = useRef<THREE.PointLight>(null);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const sim = simRef.current;

    _targetHealthColor.set(HEALTH_COLORS[sim.health]);
    _currentHealthColor.lerp(_targetHealthColor, Math.min(1, dt * 5.5));

    const flash = sim.redFlashIntensity;

    if (hemiRef.current) {
      hemiRef.current.color
        .copy(_hemiSkyNormal)
        .lerp(_hemiSkyAlert, Math.min(1, flash * 0.88));
      hemiRef.current.groundColor
        .copy(_hemiGroundNormal)
        .lerp(_hemiGroundAlert, Math.min(1, flash * 0.8));
    }

    if (alertLightRef.current) {
      alertLightRef.current.intensity = flash * 15;
    }

    if (coreLightRef.current) {
      coreLightRef.current.color.copy(_currentHealthColor);
      coreLightRef.current.intensity = 2.4 + sim.corePulseIntensity * 2.1;
    }
  });

  return (
    <>
      <ambientLight intensity={0.16} color="#e2e8f0" />
      <hemisphereLight ref={hemiRef} args={['#e0ecff', '#1e293b', 0.88]} />
      <directionalLight
        position={[17, 25, 15]}
        intensity={1.42}
        color="#fff6eb"
        castShadow={!isSoftwareGl}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={4}
        shadow-camera-far={66}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={14}
        shadow-camera-bottom={-14}
        shadow-bias={-0.0004}
        shadow-normalBias={0.022}
      />
      <directionalLight
        position={[-16, 14, -15]}
        intensity={0.6}
        color="#93c5fd"
      />
      <pointLight
        ref={coreLightRef}
        position={[0, 3.2, 0]}
        intensity={2.8}
        distance={15}
        decay={2}
        color="#10b981"
      />
      <pointLight
        ref={alertLightRef}
        position={[4, 7.5, 2]}
        intensity={0}
        distance={26}
        decay={1.4}
        color="#f43f5e"
      />
    </>
  );
}

/**
 * 20x20 architectural voxel floor grid with crisp diorama contrast against #0B101B backdrop.
 */
function OfficeFloorGrid({
  simRef,
  toolsDead,
}: {
  simRef: React.MutableRefObject<SimulationEngineState>;
  toolsDead: boolean;
}) {
  const tilesRef = useRef<THREE.InstancedMesh>(null);
  const studsRef = useRef<THREE.InstancedMesh>(null);
  const plinthTrimMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const tileCount = GRID_SIZE * GRID_SIZE;

  const studPositions = useMemo<Vec3Tuple[]>(() => {
    const pts: Vec3Tuple[] = [];
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      for (let gz = 0; gz < GRID_SIZE; gz++) {
        const isFrontOrRightEdge = gx === GRID_SIZE - 1 || gz === GRID_SIZE - 1;
        if (!isFrontOrRightEdge) continue;
        if (gx === 0 || gz === 0) continue;
        const wx = gx - GRID_SIZE / 2 + 0.5;
        const wz = gz - GRID_SIZE / 2 + 0.5;
        pts.push([wx - 0.22, 0.036, wz - 0.22]);
        pts.push([wx + 0.22, 0.036, wz + 0.22]);
      }
    }
    return pts;
  }, []);

  useEffect(() => {
    const mesh = tilesRef.current;
    if (!mesh) return;
    let idx = 0;
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      for (let gz = 0; gz < GRID_SIZE; gz++) {
        const wx = gx - GRID_SIZE / 2 + 0.5;
        const wz = gz - GRID_SIZE / 2 + 0.5;
        _dummy.position.set(wx, -0.19, wz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(0.95, 0.38, 0.95);
        _dummy.updateMatrix();
        mesh.setMatrixAt(idx, _dummy.matrix);

        const isBorder =
          gx === 0 || gx === GRID_SIZE - 1 || gz === 0 || gz === GRID_SIZE - 1;
        const isAxis = Math.abs(wx) < 2.1 || Math.abs(wz) < 2.1;
        const checker = (gx + gz) % 2 === 0;

        if (isBorder) {
          _tempColor.set('#1f2c42');
        } else if (isAxis) {
          _tempColor.set(checker ? '#b8c6d9' : '#aebdd2');
        } else {
          _tempColor.set(checker ? '#d3dde9' : '#c7d3e2');
        }
        mesh.setColorAt(idx, _tempColor);
        idx++;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);

  useEffect(() => {
    const mesh = studsRef.current;
    if (!mesh) return;
    studPositions.forEach((p, idx) => {
      _dummy.position.set(p[0], p[1], p[2]);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(0.24, 0.072, 0.24);
      _dummy.updateMatrix();
      mesh.setMatrixAt(idx, _dummy.matrix);
      _tempColor.set('#33445e');
      mesh.setColorAt(idx, _tempColor);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [studPositions]);

  useFrame(() => {
    if (plinthTrimMatRef.current) {
      const hex = HEALTH_COLORS[simRef.current.health];
      plinthTrimMatRef.current.color.set(hex);
      plinthTrimMatRef.current.emissive.set(hex);
    }
  });

  return (
    <group>
      {/* Architectural dark slate plinth beneath 20x20 platform */}
      <mesh
        geometry={SHARED_BOX}
        position={[0, -0.62, 0]}
        scale={[20.46, 0.5, 20.46]}
        receiveShadow
      >
        <meshStandardMaterial color="#11192a" roughness={0.62} metalness={0.26} />
      </mesh>
      <mesh
        geometry={SHARED_BOX}
        position={[0, -0.37, 0]}
        scale={[20.22, 0.06, 20.22]}
      >
        <meshStandardMaterial
          ref={plinthTrimMatRef}
          color="#10b981"
          emissive="#10b981"
          emissiveIntensity={0.42}
          roughness={0.32}
        />
      </mesh>

      {/* 20x20 Instanced Voxel Floor Tiles */}
      <instancedMesh
        ref={tilesRef}
        args={[SHARED_BOX, undefined, tileCount]}
        receiveShadow
      >
        <meshStandardMaterial color="#ffffff" roughness={0.58} metalness={0.04} />
      </instancedMesh>

      {/* Perimeter LEGO Studs */}
      <instancedMesh
        ref={studsRef}
        args={[SHARED_BOX, undefined, studPositions.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#ffffff" roughness={0.38} metalness={0.14} />
      </instancedMesh>

      {/* 4 Corner Station Zone Mats */}
      {STATIONS.map((st) => {
        const isOffline = st.id === 'tools' && toolsDead;
        return (
          <group
            key={`pad-${st.id}`}
            position={[st.position[0], 0, st.position[2]]}
          >
            <mesh
              geometry={SHARED_BOX}
              position={[0, 0.02, 0]}
              scale={[5.1, 0.036, 5.1]}
              receiveShadow
            >
              <meshStandardMaterial
                color={isOffline ? '#334155' : st.accentHex}
                emissive={isOffline ? '#7f1d1d' : st.accentHex}
                emissiveIntensity={isOffline ? 0.24 : 0.14}
                roughness={0.4}
              />
            </mesh>
            <mesh
              geometry={SHARED_BOX}
              position={[0, 0.028, 0]}
              scale={[4.76, 0.036, 4.76]}
              receiveShadow
            >
              <meshStandardMaterial
                color={isOffline ? '#64748b' : st.floorTintHex}
                roughness={0.68}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/**
 * Low cutaway walls framing North (-Z) and West (-X) edges of the 20x20 voxel office.
 */
function OfficeLowWalls() {
  const capStudsRef = useRef<THREE.InstancedMesh>(null);
  const capStudPositions = useMemo<Vec3Tuple[]>(() => {
    const pts: Vec3Tuple[] = [];
    for (let i = -9; i <= 9; i++) {
      pts.push([i, 2.82, -9.65]);
      if (i > -9) pts.push([-9.65, 2.82, i]);
    }
    return pts;
  }, []);

  useEffect(() => {
    const mesh = capStudsRef.current;
    if (!mesh) return;
    capStudPositions.forEach((p, idx) => {
      _dummy.position.set(p[0], p[1], p[2]);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(0.26, 0.08, 0.26);
      _dummy.updateMatrix();
      mesh.setMatrixAt(idx, _dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [capStudPositions]);

  return (
    <group>
      {/* North Wall (-Z = -9.65) */}
      <mesh geometry={SHARED_BOX} position={[0, 0.45, -9.65]} scale={[19.8, 0.9, 0.48]} castShadow receiveShadow>
        <meshStandardMaterial color="#e2e8f0" roughness={0.76} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0, 0.1, -9.39]} scale={[19.4, 0.2, 0.06]}>
        <meshStandardMaterial color="#1e293b" roughness={0.45} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0, 2.52, -9.65]} scale={[19.8, 0.36, 0.48]} castShadow receiveShadow>
        <meshStandardMaterial color="#e2e8f0" roughness={0.76} />
      </mesh>
      {[-9.65, -2.5, 2.5, 9.65].map((px, i) => (
        <mesh
          key={`np-${i}`}
          geometry={SHARED_BOX}
          position={[px, 1.62, -9.65]}
          scale={[i === 0 || i === 3 ? 0.56 : 1.7, 1.48, 0.48]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#e2e8f0" roughness={0.76} />
        </mesh>
      ))}
      <mesh geometry={SHARED_BOX} position={[0, 1.62, -9.65]} scale={[3.4, 1.48, 0.48]} castShadow receiveShadow>
        <meshStandardMaterial color="#d8e1ec" roughness={0.74} />
      </mesh>

      {/* Recessed North Windows */}
      {[-6.1, 6.1].map((wx, i) => (
        <group key={`nw-${i}`} position={[wx, 1.62, -9.65]}>
          <mesh geometry={SHARED_BOX} position={[0, 0.7, 0]} scale={[5.4, 0.09, 0.34]}>
            <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.55} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.7, 0]} scale={[5.4, 0.09, 0.34]}>
            <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.55} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0, 0]} scale={[0.1, 1.42, 0.34]}>
            <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.55} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0, 0]} scale={[5.26, 1.32, 0.08]}>
            <meshStandardMaterial
              color="#93c5fd"
              roughness={0.15}
              transparent
              opacity={0.28}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* West Wall (-X = -9.65) */}
      <mesh geometry={SHARED_BOX} position={[-9.65, 0.45, 0]} scale={[0.48, 0.9, 19.8]} castShadow receiveShadow>
        <meshStandardMaterial color="#e2e8f0" roughness={0.76} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[-9.39, 0.1, 0]} scale={[0.06, 0.2, 19.4]}>
        <meshStandardMaterial color="#1e293b" roughness={0.45} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[-9.65, 2.52, 0]} scale={[0.48, 0.36, 19.8]} castShadow receiveShadow>
        <meshStandardMaterial color="#e2e8f0" roughness={0.76} />
      </mesh>
      {[-9.65, -2.1, 2.1, 9.65].map((pz, i) => (
        <mesh
          key={`wp-${i}`}
          geometry={SHARED_BOX}
          position={[-9.65, 1.62, pz]}
          scale={[0.48, 1.48, i === 0 || i === 3 ? 0.56 : 1.5]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#e2e8f0" roughness={0.76} />
        </mesh>
      ))}
      <mesh geometry={SHARED_BOX} position={[-9.65, 1.62, 0]} scale={[0.48, 1.48, 2.8]} castShadow receiveShadow>
        <meshStandardMaterial color="#d8e1ec" roughness={0.74} />
      </mesh>

      {/* Recessed West Windows */}
      {[-5.9, 5.9].map((wz, i) => (
        <group key={`ww-${i}`} position={[-9.65, 1.62, wz]}>
          <mesh geometry={SHARED_BOX} position={[0, 0.7, 0]} scale={[0.34, 0.09, 5.9]}>
            <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.55} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.7, 0]} scale={[0.34, 0.09, 5.9]}>
            <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.55} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0, 0]} scale={[0.34, 1.42, 0.1]}>
            <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.55} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0, 0]} scale={[0.08, 1.32, 5.76]}>
            <meshStandardMaterial
              color="#93c5fd"
              roughness={0.15}
              transparent
              opacity={0.28}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* Warm Oak Top Coping Caps + Studs */}
      <mesh geometry={SHARED_BOX} position={[0, 2.74, -9.65]} scale={[19.9, 0.1, 0.56]} castShadow receiveShadow>
        <meshStandardMaterial color="#c6986b" roughness={0.54} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[-9.65, 2.74, 0]} scale={[0.56, 0.1, 19.9]} castShadow receiveShadow>
        <meshStandardMaterial color="#c6986b" roughness={0.54} />
      </mesh>
      <instancedMesh
        ref={capStudsRef}
        args={[SHARED_BOX, undefined, capStudPositions.length]}
        castShadow
      >
        <meshStandardMaterial color="#d4aa7d" roughness={0.42} />
      </instancedMesh>
    </group>
  );
}

/**
 * Curved CatmullRom floor conduits with directional flow pulses, dead-API red flicker,
 * Redis Queue lane highlighting, loop arc guide, and emerald-gold self-healing bypass.
 */
function HealthReactiveConduits({
  simRef,
  bypassActive,
  toolsDead,
}: {
  simRef: React.MutableRefObject<SimulationEngineState>;
  bypassActive: boolean;
  toolsDead: boolean;
}) {
  const stationRailMatRefs = useRef<Record<StationId, THREE.MeshStandardMaterial | null>>({
    intake: null,
    reasoning: null,
    tools: null,
    delivery: null,
  });
  const bypassRailMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const loopGuideMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const pulseBeadsRef = useRef<THREE.InstancedMesh>(null);
  const bypassBeaconRef = useRef<THREE.Mesh>(null);

  const conduitGeometries = useMemo(() => {
    const stations = STATIONS.map((st) => {
      const curve = createConduitCurve(st.conduitPoints, 0.04);
      const casing = new THREE.TubeGeometry(curve, 32, 0.22, 8, false);
      casing.scale(1, 0.18, 1);
      const rail = new THREE.TubeGeometry(curve, 32, 0.085, 8, false);
      rail.scale(1, 0.24, 1);
      return { id: st.id, points: st.conduitPoints, casing, rail };
    });

    const bypassCurve = createConduitCurve(BYPASS_CONDUIT_POINTS, 0.055);
    const bypassCasing = new THREE.TubeGeometry(bypassCurve, 28, 0.25, 8, false);
    bypassCasing.scale(1, 0.2, 1);
    const bypassRail = new THREE.TubeGeometry(bypassCurve, 28, 0.11, 8, false);
    bypassRail.scale(1, 0.28, 1);

    const loopCurve = createConduitCurve(LOOP_PINGPONG_POINTS, 0.05);
    const loopRail = new THREE.TubeGeometry(loopCurve, 32, 0.075, 8, false);
    loopRail.scale(1, 0.22, 1);

    return { stations, bypassCasing, bypassRail, loopRail };
  }, []);

  useEffect(() => {
    return () => {
      conduitGeometries.stations.forEach((s) => {
        s.casing.dispose();
        s.rail.dispose();
      });
      conduitGeometries.bypassCasing.dispose();
      conduitGeometries.bypassRail.dispose();
      conduitGeometries.loopRail.dispose();
    };
  }, [conduitGeometries]);

  useFrame((state) => {
    const sim = simRef.current;
    const t = state.clock.elapsedTime;
    const healthHex = HEALTH_COLORS[sim.health];
    const highTraffic = sim.chaos.trafficSpike;
    const redisOn = sim.defenses.redisQueue;
    const activeLoop = sim.chaos.infiniteLoop && !sim.defenses.loopBreaker;

    for (const st of STATIONS) {
      const mat = stationRailMatRefs.current[st.id];
      if (!mat) continue;

      if (st.id === 'tools' && sim.chaos.killExternalApi) {
        // Dead Tool Engine channel dims and flickers in warning crimson
        const flicker = Math.sin(t * 14) > 0.35 || Math.sin(t * 23) > 0.72 ? 1 : 0.08;
        mat.color.set('#3f1d27');
        mat.emissive.set('#f43f5e');
        mat.emissiveIntensity = flicker * 0.78;
      } else if (st.id === 'intake' && redisOn) {
        mat.color.set('#34d399');
        mat.emissive.set('#10b981');
        mat.emissiveIntensity = 0.7 + Math.sin(t * 4.5) * 0.16;
      } else if (st.id === 'intake' && highTraffic) {
        mat.color.set('#38bdf8');
        mat.emissive.set('#38bdf8');
        mat.emissiveIntensity = 0.85 + Math.sin(t * 7.5) * 0.25;
      } else {
        mat.color.set(healthHex);
        mat.emissive.set(healthHex);
        mat.emissiveIntensity =
          0.52 + Math.sin(t * 3.2) * 0.14 + sim.corePulseIntensity * 0.32;
      }
    }

    if (bypassRailMatRef.current) {
      if (bypassActive) {
        bypassRailMatRef.current.color.set('#34d399');
        bypassRailMatRef.current.emissive.set('#10b981');
        bypassRailMatRef.current.emissiveIntensity = 1.05 + Math.sin(t * 6.0) * 0.28;
      } else {
        bypassRailMatRef.current.color.set('#334155');
        bypassRailMatRef.current.emissive.set('#10b981');
        bypassRailMatRef.current.emissiveIntensity = 0.03;
      }
    }

    if (loopGuideMatRef.current) {
      if (activeLoop) {
        loopGuideMatRef.current.opacity = 0.55 + Math.sin(t * 8.0) * 0.22;
        loopGuideMatRef.current.emissiveIntensity = 0.95 + Math.sin(t * 8.0) * 0.35;
      } else {
        loopGuideMatRef.current.opacity = 0;
        loopGuideMatRef.current.emissiveIntensity = 0;
      }
    }

    // Directional flow pulses gliding smoothly along all 4 curved conduits
    const pulses = pulseBeadsRef.current;
    if (pulses) {
      let idx = 0;
      const baseSpeed = highTraffic ? 0.58 : 0.32;

      for (let sIdx = 0; sIdx < STATIONS.length; sIdx++) {
        const st = STATIONS[sIdx];
        const reverse = st.id !== 'intake';
        const isDead = st.id === 'tools' && sim.chaos.killExternalApi;

        for (let b = 0; b < PULSE_BEADS_PER_CONDUIT; b++) {
          if (isDead) {
            _dummy.position.set(0, -100, 0);
            _dummy.scale.setScalar(0.001);
            _dummy.updateMatrix();
            pulses.setMatrixAt(idx, _dummy.matrix);
          } else {
            const p = (t * baseSpeed + b / PULSE_BEADS_PER_CONDUIT + sIdx * 0.17) % 1;
            const sample = sampleSmoothPath(st.conduitPoints, p, reverse);
            _dummy.position.set(sample.x, 0.075, sample.z);
            _dummy.rotation.set(0, sample.yaw, 0);
            _dummy.scale.set(0.11, 0.045, 0.36);
            _dummy.updateMatrix();
            pulses.setMatrixAt(idx, _dummy.matrix);

            if (st.id === 'intake' && redisOn) {
              _tempColor.set('#34d399');
            } else if (st.id === 'intake' && highTraffic) {
              _tempColor.set('#38bdf8');
            } else {
              _tempColor.set(healthHex);
            }
            pulses.setColorAt(idx, _tempColor);
          }
          idx++;
        }
      }
      pulses.instanceMatrix.needsUpdate = true;
      if (pulses.instanceColor) pulses.instanceColor.needsUpdate = true;
    }

    if (bypassBeaconRef.current) {
      if (bypassActive) {
        bypassBeaconRef.current.visible = true;
        const p = (t * 0.85) % 1;
        const sample = sampleSmoothPath(BYPASS_CONDUIT_POINTS, p, false);
        bypassBeaconRef.current.position.set(sample.x, 0.13, sample.z);
        bypassBeaconRef.current.rotation.set(0, sample.yaw, 0);
      } else {
        bypassBeaconRef.current.visible = false;
      }
    }
  });

  return (
    <group>
      {conduitGeometries.stations.map((seg) => (
        <group key={seg.id}>
          <mesh geometry={seg.casing} position={[0, 0.025, 0]} receiveShadow>
            <meshStandardMaterial color="#1b2538" roughness={0.48} metalness={0.38} />
          </mesh>
          <mesh geometry={seg.rail} position={[0, 0.045, 0]}>
            <meshStandardMaterial
              ref={(el) => {
                stationRailMatRefs.current[seg.id] = el;
              }}
              color={seg.id === 'tools' && toolsDead ? '#3f1d27' : '#10b981'}
              emissive={seg.id === 'tools' && toolsDead ? '#f43f5e' : '#10b981'}
              emissiveIntensity={0.62}
              roughness={0.24}
            />
          </mesh>
        </group>
      ))}

      {/* Directional Flow Pulses along active floor conduits */}
      <instancedMesh
        ref={pulseBeadsRef}
        args={[SHARED_BOX, undefined, TOTAL_CONDUIT_PULSES]}
        frustumCulled={false}
      >
        <meshBasicMaterial color="#ffffff" transparent opacity={0.9} />
      </instancedMesh>

      {/* Subtle amber floor trace connecting Intake <-> Reasoning during active Infinite Loop */}
      <mesh geometry={conduitGeometries.loopRail} position={[0, 0.055, 0]}>
        <meshStandardMaterial
          ref={loopGuideMatRef}
          color="#f59e0b"
          emissive="#f59e0b"
          emissiveIntensity={0}
          transparent
          opacity={0}
          depthWrite={false}
          roughness={0.25}
        />
      </mesh>

      {/* Self-Healing Curved Bypass Conduit: Core [0,0,0] -> Delivery [6,0,6] */}
      <mesh geometry={conduitGeometries.bypassCasing} position={[0, 0.03, 0]} receiveShadow>
        <meshStandardMaterial
          color={bypassActive ? '#0c3b2e' : '#1b2538'}
          roughness={0.46}
          metalness={0.4}
        />
      </mesh>
      <mesh geometry={conduitGeometries.bypassRail} position={[0, 0.056, 0]}>
        <meshStandardMaterial
          ref={bypassRailMatRef}
          color={bypassActive ? '#34d399' : '#334155'}
          emissive="#10b981"
          emissiveIntensity={bypassActive ? 1.1 : 0.03}
          roughness={0.22}
        />
      </mesh>

      {/* Moving emerald-gold fallback beacon on curved bypass route */}
      <mesh
        ref={bypassBeaconRef}
        geometry={SHARED_BOX}
        scale={[0.26, 0.14, 0.52]}
        visible={bypassActive}
      >
        <meshStandardMaterial
          color="#fbbf24"
          emissive="#10b981"
          emissiveIntensity={1.2}
          roughness={0.2}
        />
      </mesh>
    </group>
  );
}

/**
 * Elevated Central Server Core [0,0,0] with health-reactive crystal & Strict Schema Guardrails scanning ring.
 */
function OrchestratorCore({
  simRef,
  guardrailActive,
  coreAlertKind,
  health,
  portalRef,
  t,
}: {
  simRef: React.MutableRefObject<SimulationEngineState>;
  guardrailActive: boolean;
  coreAlertKind: CoreAlertKind | null;
  health: SimulationHudSnapshot['health'];
  portalRef: React.RefObject<HTMLDivElement | null>;
  t: TranslationDictionary;
}) {
  const crystalRef = useRef<THREE.Mesh>(null);
  const cageRef = useRef<THREE.Group>(null);
  const shieldGroupRef = useRef<THREE.Group>(null);
  const shieldMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const trimMatRef = useRef<THREE.MeshStandardMaterial>(null);

  useFrame((state) => {
    const time = state.clock.elapsedTime;
    const sim = simRef.current;
    const hex = HEALTH_COLORS[sim.health];
    const pulse = sim.corePulseIntensity;

    if (crystalRef.current) {
      crystalRef.current.rotation.y = time * (0.9 + pulse * 1.8);
      crystalRef.current.position.y = 1.72 + Math.sin(time * 2.6) * 0.09;
      const s = 0.92 + Math.sin(time * 3.4) * 0.06 + pulse * 0.22;
      crystalRef.current.scale.setScalar(s);
      const mat = crystalRef.current.material as THREE.MeshStandardMaterial;
      mat.color.set(hex);
      mat.emissive.set(hex);
      mat.emissiveIntensity = 0.8 + pulse * 0.95;
    }

    if (cageRef.current) {
      cageRef.current.rotation.y = -time * (0.6 + pulse * 1.2);
      cageRef.current.rotation.z = Math.sin(time * 0.85) * 0.16;
    }

    if (trimMatRef.current) {
      trimMatRef.current.color.set(hex);
      trimMatRef.current.emissive.set(hex);
      trimMatRef.current.emissiveIntensity = 0.5 + pulse * 0.65;
    }

    if (shieldGroupRef.current && shieldMatRef.current) {
      shieldGroupRef.current.visible = guardrailActive;
      if (guardrailActive) {
        shieldGroupRef.current.rotation.y = time * 1.4;
        const gFlash = sim.guardrailFlashIntensity;
        shieldMatRef.current.opacity = 0.2 + Math.sin(time * 4) * 0.04 + gFlash * 0.26;
        shieldMatRef.current.emissiveIntensity = 0.78 + gFlash * 1.2;
      }
    }
  });

  const healthHex = HEALTH_COLORS[health];
  const coreAlertText = coreAlertKind ? t.coreAlerts[coreAlertKind] : null;
  const isBadPayloadAlert = coreAlertKind === 'badPayload';

  return (
    <group position={[0, 0, 0]}>
      {/* Multi-tier Dark Server Platform */}
      <mesh geometry={SHARED_BOX} position={[0, 0.15, 0]} scale={[4.4, 0.3, 4.4]} castShadow receiveShadow>
        <meshStandardMaterial color="#182234" roughness={0.46} metalness={0.42} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0, 0.31, 0]} scale={[4.48, 0.05, 4.48]}>
        <meshStandardMaterial
          ref={trimMatRef}
          color={healthHex}
          emissive={healthHex}
          emissiveIntensity={0.6}
          roughness={0.25}
        />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0, 0.44, 0]} scale={[3.35, 0.24, 3.35]} castShadow receiveShadow>
        <meshStandardMaterial color="#0f172a" roughness={0.38} metalness={0.5} />
      </mesh>

      {/* Cylindrical Server Pedestal Core */}
      <mesh geometry={SHARED_CYLINDER} position={[0, 0.76, 0]} scale={[1.38, 0.4, 1.38]} castShadow receiveShadow>
        <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.55} />
      </mesh>

      {/* 4 Architectural Corner Server Pillars */}
      {[
        [-1.32, -1.32],
        [1.32, -1.32],
        [-1.32, 1.32],
        [1.32, 1.32],
      ].map(([px, pz], idx) => (
        <group key={`cp-${idx}`} position={[px, 0.56, pz]}>
          <mesh geometry={SHARED_BOX} position={[0, 1.15, 0]} scale={[0.4, 2.3, 0.4]} castShadow receiveShadow>
            <meshStandardMaterial color="#1e293b" roughness={0.38} metalness={0.52} />
          </mesh>
          {[0.46, 1.0, 1.54, 2.02].map((ly, li) => (
            <mesh key={li} geometry={SHARED_BOX} position={[0, ly, 0]} scale={[0.44, 0.09, 0.44]}>
              <meshStandardMaterial
                color={healthHex}
                emissive={healthHex}
                emissiveIntensity={0.68}
                roughness={0.22}
              />
            </mesh>
          ))}
        </group>
      ))}

      {/* Overhead Bridge Frame */}
      <mesh geometry={SHARED_BOX} position={[0, 2.94, -1.32]} scale={[3.06, 0.16, 0.22]} castShadow>
        <meshStandardMaterial color="#334155" roughness={0.38} metalness={0.5} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0, 2.94, 1.32]} scale={[3.06, 0.16, 0.22]} castShadow>
        <meshStandardMaterial color="#334155" roughness={0.38} metalness={0.5} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[-1.32, 2.94, 0]} scale={[0.22, 0.16, 2.64]} castShadow>
        <meshStandardMaterial color="#334155" roughness={0.38} metalness={0.5} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[1.32, 2.94, 0]} scale={[0.22, 0.16, 2.64]} castShadow>
        <meshStandardMaterial color="#334155" roughness={0.38} metalness={0.5} />
      </mesh>

      {/* Levitating Health-Reactive Energy Crystal */}
      <mesh
        ref={crystalRef}
        geometry={SHARED_CRYSTAL}
        position={[0, 1.72, 0]}
        castShadow
      >
        <meshStandardMaterial
          color={healthHex}
          emissive={healthHex}
          emissiveIntensity={0.9}
          roughness={0.18}
          metalness={0.2}
        />
      </mesh>

      {/* Counter-Rotating Voxel Containment Frame */}
      <group ref={cageRef} position={[0, 1.72, 0]}>
        {[
          [0, 0.62, 0, 1.24, 0.08, 0.08],
          [0, -0.62, 0, 1.24, 0.08, 0.08],
          [0.62, 0, 0, 0.08, 1.24, 0.08],
          [-0.62, 0, 0, 0.08, 1.24, 0.08],
          [0, 0, 0.62, 0.08, 0.08, 1.24],
          [0, 0, -0.62, 0.08, 0.08, 1.24],
        ].map(([x, y, z, sx, sy, sz], i) => (
          <mesh key={i} geometry={SHARED_BOX} position={[x, y, z]} scale={[sx, sy, sz]}>
            <meshStandardMaterial
              color="#94a3b8"
              emissive={healthHex}
              emissiveIntensity={0.38}
              roughness={0.25}
              metalness={0.5}
            />
          </mesh>
        ))}
      </group>

      {/* Strict Schema Guardrails Translucent Scanning Ring Shield */}
      <group ref={shieldGroupRef} position={[0, 1.5, 0]} visible={guardrailActive}>
        <mesh geometry={SHARED_SHIELD_RING} renderOrder={4}>
          <meshStandardMaterial
            ref={shieldMatRef}
            color="#38bdf8"
            emissive="#10b981"
            emissiveIntensity={0.85}
            transparent
            opacity={0.22}
            side={THREE.DoubleSide}
            depthWrite={false}
            roughness={0.15}
          />
        </mesh>
        {[1.15, 0, -1.15].map((ry, i) => (
          <mesh
            key={`rib-${i}`}
            geometry={SHARED_CYLINDER}
            position={[0, ry, 0]}
            scale={[5.2, 0.07, 5.2]}
            renderOrder={5}
          >
            <meshStandardMaterial
              color="#34d399"
              emissive="#38bdf8"
              emissiveIntensity={1.15}
              transparent
              opacity={0.52}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>

      {/* Orchestrator Core Localized Label */}
      <Html
        position={[0, 3.95, 0]}
        center
        portal={portalRef as React.MutableRefObject<HTMLElement>}
        zIndexRange={[16, 10]}
        style={{ pointerEvents: 'none' }}
      >
        <div
          className="px-2.5 py-1 rounded-lg whitespace-nowrap text-center"
          style={{
            background: 'rgba(10, 16, 30, 0.92)',
            border: `1.5px solid ${healthHex}`,
            boxShadow: '0 8px 24px rgba(0,0,0,0.48)',
          }}
        >
          <div className="font-display text-[11px] font-bold text-white leading-none">
            {t.core.name}
          </div>
          <div
            className="font-mono-num text-[9.5px] font-semibold mt-0.5 leading-none uppercase"
            style={{ color: healthHex }}
          >
            {t.health[health]}
          </div>
        </div>
      </Html>

      {/* Dynamic Core Alert Bubble */}
      {coreAlertText && (
        <Html
          position={[0, 4.9, 0]}
          center
          portal={portalRef as React.MutableRefObject<HTMLElement>}
          zIndexRange={[35, 25]}
          style={{ pointerEvents: 'none' }}
        >
          <div
            className="px-3 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap"
            style={{
              background: isBadPayloadAlert
                ? 'rgba(127, 29, 29, 0.96)'
                : 'rgba(6, 78, 59, 0.96)',
              border: `1.5px solid ${isBadPayloadAlert ? '#f43f5e' : '#34d399'}`,
              color: '#ffffff',
              boxShadow: '0 10px 26px rgba(0,0,0,0.55)',
            }}
          >
            {coreAlertText}
          </div>
        </Html>
      )}
    </group>
  );
}

/**
 * Corner Workstation (composite desk, dual monitors, specialty hardware, Redis buffer rails, power-outage visual).
 */
function OfficeStation({
  station,
  toolsDead,
  redisQueueActive,
  portalRef,
  t,
}: {
  station: StationConfig;
  toolsDead: boolean;
  redisQueueActive: boolean;
  portalRef: React.RefObject<HTMLDivElement | null>;
  t: TranslationDictionary;
}) {
  const isOffline = station.id === 'tools' && toolsDead;
  const screenColor = isOffline ? '#0f172a' : station.accentHex;
  const screenEmissiveIntensity = isOffline ? 0 : 0.65;
  const stationCopy = t.stations[station.id];

  return (
    <group>
      {/* Workstation Desk */}
      <group
        position={[station.deskPosition[0], 0.04, station.deskPosition[2]]}
        rotation={[0, station.deskRotationY, 0]}
      >
        <mesh geometry={SHARED_BOX} position={[0, 0.008, 0]} scale={[2.76, 0.01, 1.26]}>
          <meshStandardMaterial color="#0f172a" transparent opacity={0.22} depthWrite={false} roughness={1} />
        </mesh>

        {[
          [-1.18, 0.38, -0.44],
          [1.18, 0.38, -0.44],
          [-1.18, 0.38, 0.44],
          [1.18, 0.38, 0.44],
        ].map(([lx, ly, lz], i) => (
          <mesh key={i} geometry={SHARED_BOX} position={[lx, ly, lz]} scale={[0.12, 0.76, 0.12]} castShadow>
            <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.55} />
          </mesh>
        ))}

        <mesh geometry={SHARED_BOX} position={[0, 0.78, 0]} scale={[2.68, 0.1, 1.18]} castShadow receiveShadow>
          <meshStandardMaterial color="#f1f5f9" roughness={0.48} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0, 0.78, 0.595]} scale={[2.68, 0.09, 0.04]}>
          <meshStandardMaterial
            color={isOffline ? '#475569' : station.accentHex}
            emissive={isOffline ? '#000000' : station.accentHex}
            emissiveIntensity={isOffline ? 0 : 0.32}
            roughness={0.3}
          />
        </mesh>

        {[-0.58, 0.58].map((mx, i) => (
          <group key={i} position={[mx, 0.83, -0.22]} rotation={[0, i === 0 ? 0.12 : -0.12, 0]}>
            <mesh geometry={SHARED_BOX} position={[0, 0.12, 0]} scale={[0.14, 0.24, 0.14]} castShadow>
              <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.5} />
            </mesh>
            <mesh geometry={SHARED_BOX} position={[0, 0.46, 0]} scale={[0.96, 0.58, 0.1]} castShadow>
              <meshStandardMaterial color="#0f172a" roughness={0.32} metalness={0.45} />
            </mesh>
            <mesh geometry={SHARED_BOX} position={[0, 0.46, 0.056]} scale={[0.84, 0.46, 0.02]}>
              <meshStandardMaterial
                color={screenColor}
                emissive={screenColor}
                emissiveIntensity={screenEmissiveIntensity}
                roughness={0.22}
              />
            </mesh>
          </group>
        ))}

        <mesh geometry={SHARED_BOX} position={[0, 0.85, 0.24]} scale={[0.82, 0.04, 0.28]}>
          <meshStandardMaterial color="#334155" roughness={0.5} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0.62, 0.85, 0.24]} scale={[0.14, 0.04, 0.2]}>
          <meshStandardMaterial color="#475569" roughness={0.4} />
        </mesh>
      </group>

      {/* Station-Specific Architectural Hardware */}
      {station.id === 'intake' && (
        <group position={[-6.5, 0.04, 7.9]}>
          {/* Redis Queue & Rate-Limiter Orderly Buffer Corridor */}
          <mesh geometry={SHARED_BOX} position={[0, 0.03, 0]} scale={[4.9, 0.04, 0.78]} receiveShadow>
            <meshStandardMaterial
              color={redisQueueActive ? '#064e3b' : '#334155'}
              roughness={0.5}
            />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0.06, -0.36]} scale={[4.9, 0.05, 0.06]}>
            <meshStandardMaterial
              color={redisQueueActive ? '#10b981' : '#475569'}
              emissive={redisQueueActive ? '#10b981' : '#000000'}
              emissiveIntensity={redisQueueActive ? 1.05 : 0}
            />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0.06, 0.36]} scale={[4.9, 0.05, 0.06]}>
            <meshStandardMaterial
              color={redisQueueActive ? '#10b981' : '#475569'}
              emissive={redisQueueActive ? '#10b981' : '#000000'}
              emissiveIntensity={redisQueueActive ? 1.05 : 0}
            />
          </mesh>
          {redisQueueActive && (
            <group position={[2.35, 0, 0]}>
              <mesh geometry={SHARED_BOX} position={[0, 0.55, -0.38]} scale={[0.12, 1.1, 0.12]} castShadow>
                <meshStandardMaterial color="#065f46" roughness={0.35} />
              </mesh>
              <mesh geometry={SHARED_BOX} position={[0, 0.55, 0.38]} scale={[0.12, 1.1, 0.12]} castShadow>
                <meshStandardMaterial color="#065f46" roughness={0.35} />
              </mesh>
              <mesh geometry={SHARED_BOX} position={[0, 1.12, 0]} scale={[0.18, 0.16, 0.96]}>
                <meshStandardMaterial
                  color="#34d399"
                  emissive="#10b981"
                  emissiveIntensity={1.15}
                  roughness={0.2}
                />
              </mesh>
            </group>
          )}
        </group>
      )}

      {station.id === 'reasoning' && (
        <group position={[-6.2, 0.04, -8.35]}>
          <mesh geometry={SHARED_BOX} position={[0, 1.1, 0]} scale={[2.4, 2.2, 0.56]} castShadow receiveShadow>
            <meshStandardMaterial color="#1e293b" roughness={0.44} metalness={0.42} />
          </mesh>
          {[0.45, 1.0, 1.55].map((y, r) =>
            [-0.7, 0, 0.7].map((x, c) => (
              <mesh key={`${r}-${c}`} geometry={SHARED_BOX} position={[x, y, 0.28]} scale={[0.42, 0.3, 0.16]}>
                <meshStandardMaterial
                  color={(r + c) % 2 === 0 ? '#6366f1' : '#818cf8'}
                  emissive={(r + c) % 2 === 0 ? '#6366f1' : '#818cf8'}
                  emissiveIntensity={0.48}
                  roughness={0.25}
                />
              </mesh>
            )),
          )}
        </group>
      )}

      {station.id === 'tools' && (
        <group position={[6.2, 0.04, -8.35]}>
          {[-0.68, 0.68].map((xOff, idx) => (
            <group key={idx} position={[xOff, 0, 0]}>
              <mesh geometry={SHARED_BOX} position={[0, 1.15, 0]} scale={[1.08, 2.3, 0.64]} castShadow receiveShadow>
                <meshStandardMaterial color="#182030" roughness={0.44} metalness={0.5} />
              </mesh>
              {[0.5, 1.05, 1.6, 2.02].map((by, bi) => (
                <mesh key={bi} geometry={SHARED_BOX} position={[0, by, 0.34]} scale={[0.78, 0.14, 0.04]}>
                  <meshStandardMaterial
                    color={isOffline ? '#1e293b' : '#f59e0b'}
                    emissive={isOffline ? '#9f1239' : '#f59e0b'}
                    emissiveIntensity={isOffline ? (bi === 0 ? 0.55 : 0) : 0.68}
                    roughness={0.28}
                  />
                </mesh>
              ))}
            </group>
          ))}
        </group>
      )}

      {station.id === 'delivery' && (
        <group position={[7.7, 0.04, 4.3]} rotation={[0, 0.42, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, 1.0, 0]} scale={[1.6, 2.0, 0.24]} castShadow receiveShadow>
            <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.45} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 1.15, 0.13]} scale={[1.32, 1.32, 0.04]}>
            <meshStandardMaterial
              color="#065f46"
              emissive="#10b981"
              emissiveIntensity={0.38}
              roughness={0.3}
            />
          </mesh>
        </group>
      )}

      {/* Clean Localized Floating Station Label */}
      <Html
        position={station.labelAnchor}
        center
        portal={portalRef as React.MutableRefObject<HTMLElement>}
        zIndexRange={[14, 8]}
        style={{ pointerEvents: 'none' }}
      >
        <div
          className="px-2.5 py-1 rounded-lg whitespace-nowrap text-center"
          style={{
            background: isOffline
              ? 'rgba(30, 14, 20, 0.94)'
              : 'rgba(11, 18, 34, 0.92)',
            border: `1.5px solid ${isOffline ? '#f43f5e' : `${station.accentHex}99`}`,
            boxShadow: '0 8px 20px rgba(0,0,0,0.42)',
          }}
        >
          <div className="font-display text-[11px] font-bold text-white leading-none">
            {stationCopy.name}
          </div>
          <div
            className="text-[9.5px] font-medium mt-0.5 leading-none"
            style={{ color: isOffline ? '#fda4af' : '#94a3b8' }}
          >
            {isOffline ? stationCopy.offlineSubtitle : stationCopy.subtitle}
          </div>
        </div>
      </Html>
    </group>
  );
}

/**
 * Articulated Stylized Voxel Agent driven smoothly at 60 FPS inside useFrame.
 */
function VoxelAgent({
  station,
  simRef,
  hudSummary,
  portalRef,
}: {
  station: StationConfig;
  simRef: React.MutableRefObject<SimulationEngineState>;
  hudSummary: AgentHudSummary;
  portalRef: React.RefObject<HTMLDivElement | null>;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const carriedGroupRef = useRef<THREE.Group>(null);
  const carriedBodyMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const carriedBandMatRef = useRef<THREE.MeshStandardMaterial>(null);

  useFrame(() => {
    const agent = simRef.current.agents[station.id];
    if (!rootRef.current) return;

    rootRef.current.position.set(agent.x, 0.04, agent.z);
    rootRef.current.rotation.y = agent.yaw;

    const blend = agent.walkBlend;
    const stride = Math.sin(agent.walkCycle);
    const legSwing = stride * 0.72 * blend;
    const bounce = Math.abs(stride) * 0.085 * blend;
    const bodyLean = 0.08 * blend;
    const bodySway = Math.cos(agent.walkCycle) * 0.05 * blend;
    const typing = Math.sin(agent.typingPhase) * 0.18 * (1 - blend);

    if (bodyRef.current) {
      bodyRef.current.position.y = bounce;
      bodyRef.current.rotation.x = bodyLean;
      bodyRef.current.rotation.z = bodySway;
    }
    if (leftLegRef.current) leftLegRef.current.rotation.x = legSwing;
    if (rightLegRef.current) rightLegRef.current.rotation.x = -legSwing;

    if (agent.carryingKind) {
      const carryBob = Math.abs(stride) * 0.06 * blend;
      if (leftArmRef.current) leftArmRef.current.rotation.x = -0.95 + carryBob;
      if (rightArmRef.current) rightArmRef.current.rotation.x = -0.95 + carryBob;
    } else {
      const walkLeftArm = -legSwing * 0.85;
      const walkRightArm = legSwing * 0.85;
      const idleLeftArm = -0.42 + typing;
      const idleRightArm = -0.42 - typing;
      if (leftArmRef.current) {
        leftArmRef.current.rotation.x =
          idleLeftArm * (1 - blend) + walkLeftArm * blend;
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.x =
          idleRightArm * (1 - blend) + walkRightArm * blend;
      }
    }

    if (carriedGroupRef.current && carriedBodyMatRef.current && carriedBandMatRef.current) {
      if (agent.carryingKind) {
        carriedGroupRef.current.visible = true;
        const accentHex = PAYLOAD_COLORS[agent.carryingKind];
        const bodyHex = PAYLOAD_BODY_COLORS[agent.carryingKind];
        carriedBodyMatRef.current.color.set(bodyHex);
        carriedBandMatRef.current.color.set(accentHex);
        carriedBandMatRef.current.emissive.set(accentHex);
      } else {
        carriedGroupRef.current.visible = false;
      }
    }
  });

  const { avatar } = station;
  const bubbleBorder =
    hudSummary.bubbleTone === 'critical'
      ? '#f43f5e'
      : hudSummary.bubbleTone === 'warning'
        ? '#f59e0b'
        : hudSummary.bubbleTone === 'defense'
          ? '#10b981'
          : station.accentHex;

  return (
    <group
      ref={rootRef}
      position={[station.homeAgentPos[0], 0.04, station.homeAgentPos[1]]}
      rotation={[0, station.homeAgentYaw, 0]}
    >
      <mesh geometry={SHARED_BOX} position={[0, 0.01, 0]} scale={[0.72, 0.01, 0.72]}>
        <meshStandardMaterial color="#0f172a" transparent opacity={0.28} depthWrite={false} roughness={1} />
      </mesh>

      <group ref={bodyRef}>
        <group ref={leftLegRef} position={[-0.14, 0.56, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, -0.26, 0]} scale={[0.2, 0.52, 0.22]} castShadow>
            <meshStandardMaterial color={avatar.pantsColor} roughness={0.68} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.52, 0.04]} scale={[0.21, 0.1, 0.28]} castShadow>
            <meshStandardMaterial color="#0f172a" roughness={0.5} />
          </mesh>
        </group>

        <group ref={rightLegRef} position={[0.14, 0.56, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, -0.26, 0]} scale={[0.2, 0.52, 0.22]} castShadow>
            <meshStandardMaterial color={avatar.pantsColor} roughness={0.68} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.52, 0.04]} scale={[0.21, 0.1, 0.28]} castShadow>
            <meshStandardMaterial color="#0f172a" roughness={0.5} />
          </mesh>
        </group>

        <mesh geometry={SHARED_BOX} position={[0, 0.9, 0]} scale={[0.52, 0.62, 0.32]} castShadow>
          <meshStandardMaterial color={avatar.shirtColor} roughness={0.56} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0.13, 0.98, 0.17]} scale={[0.12, 0.08, 0.03]}>
          <meshStandardMaterial
            color={station.accentHex}
            emissive={station.accentHex}
            emissiveIntensity={0.55}
          />
        </mesh>

        <group ref={leftArmRef} position={[-0.36, 1.12, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, -0.22, 0]} scale={[0.16, 0.48, 0.18]} castShadow>
            <meshStandardMaterial color={avatar.shirtColor} roughness={0.56} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.48, 0]} scale={[0.14, 0.12, 0.14]} castShadow>
            <meshStandardMaterial color={avatar.skinColor} roughness={0.65} />
          </mesh>
        </group>

        <group ref={rightArmRef} position={[0.36, 1.12, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, -0.22, 0]} scale={[0.16, 0.48, 0.18]} castShadow>
            <meshStandardMaterial color={avatar.shirtColor} roughness={0.56} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.48, 0]} scale={[0.14, 0.12, 0.14]} castShadow>
            <meshStandardMaterial color={avatar.skinColor} roughness={0.65} />
          </mesh>
        </group>

        {/* Carried Beveled Technical Payload Container */}
        <group
          ref={carriedGroupRef}
          position={[0, 0.98, 0.45]}
          scale={[0.36, 0.36, 0.36]}
          visible={false}
        >
          <mesh geometry={SHARED_PAYLOAD_CHASSIS} castShadow>
            <meshStandardMaterial
              ref={carriedBodyMatRef}
              color={PAYLOAD_BODY_COLORS.normal}
              roughness={0.44}
              metalness={0.32}
            />
          </mesh>
          <mesh geometry={SHARED_PAYLOAD_BAND} position={[0, 0.18, 0]}>
            <meshStandardMaterial
              ref={carriedBandMatRef}
              color={PAYLOAD_COLORS.normal}
              emissive={PAYLOAD_COLORS.normal}
              emissiveIntensity={0.55}
              roughness={0.22}
            />
          </mesh>
        </group>

        <group position={[0, 1.24, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, 0.25, 0]} scale={[0.46, 0.46, 0.46]} castShadow>
            <meshStandardMaterial color={avatar.skinColor} roughness={0.62} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[-0.1, 0.27, 0.235]} scale={[0.06, 0.06, 0.02]}>
            <meshStandardMaterial color="#0f172a" roughness={0.2} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0.1, 0.27, 0.235]} scale={[0.06, 0.06, 0.02]}>
            <meshStandardMaterial color="#0f172a" roughness={0.2} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0.5, -0.02]} scale={[0.5, 0.14, 0.5]} castShadow>
            <meshStandardMaterial color={avatar.hairColor} roughness={0.72} />
          </mesh>
          {avatar.hasGlasses && (
            <group position={[0, 0.27, 0.24]}>
              <mesh geometry={SHARED_BOX} position={[-0.09, 0, 0]} scale={[0.13, 0.1, 0.03]}>
                <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.4} />
              </mesh>
              <mesh geometry={SHARED_BOX} position={[0.09, 0, 0]} scale={[0.13, 0.1, 0.03]}>
                <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.4} />
              </mesh>
            </group>
          )}
          {avatar.hasHeadset && (
            <mesh geometry={SHARED_BOX} position={[0.25, 0.27, 0.04]} scale={[0.06, 0.15, 0.18]}>
              <meshStandardMaterial color="#0f172a" emissive="#38bdf8" emissiveIntensity={0.45} />
            </mesh>
          )}
        </group>
      </group>

      {/* Live Localized Status Bubble above Agent */}
      <Html
        position={[0, 2.15, 0]}
        center
        portal={portalRef as React.MutableRefObject<HTMLElement>}
        zIndexRange={[28, 18]}
        style={{ pointerEvents: 'none' }}
      >
        <div className="relative flex flex-col items-center">
          <div
            className="px-2.5 py-1 rounded-md text-[10.5px] font-semibold text-white whitespace-nowrap"
            style={{
              background:
                hudSummary.bubbleTone === 'critical'
                  ? 'rgba(69, 10, 18, 0.95)'
                  : hudSummary.bubbleTone === 'defense'
                    ? 'rgba(6, 56, 46, 0.94)'
                    : 'rgba(11, 17, 30, 0.92)',
              border: `1.5px solid ${bubbleBorder}`,
              boxShadow: '0 6px 18px rgba(0,0,0,0.45)',
            }}
          >
            {hudSummary.bubbleText}
          </div>
          <div
            className="w-1.5 h-1.5 rotate-45 -mt-1"
            style={{
              background:
                hudSummary.bubbleTone === 'critical'
                  ? 'rgba(69, 10, 18, 0.95)'
                  : hudSummary.bubbleTone === 'defense'
                    ? 'rgba(6, 56, 46, 0.94)'
                    : 'rgba(11, 17, 30, 0.92)',
              borderRight: `1.5px solid ${bubbleBorder}`,
              borderBottom: `1.5px solid ${bubbleBorder}`,
            }}
          />
        </div>
      </Html>
    </group>
  );
}

/**
 * High-legibility InstancedMesh Pool for Technical Payload Containers:
 * - Layer 1: Beveled metallic container chassis
 * - Layer 2: Color-coded upper status collar (#38BDF8 / #F43F5E / #F59E0B / #10B981)
 * - Layer 3: Controlled luminous top indicator bar (gold accent on bypass fallback)
 * - Layer 4: Short fading amber wake trails behind bouncing loop payloads
 */
function TaskBoxesPool({
  simRef,
}: {
  simRef: React.MutableRefObject<SimulationEngineState>;
}) {
  const chassisRef = useRef<THREE.InstancedMesh>(null);
  const bandRef = useRef<THREE.InstancedMesh>(null);
  const stripeRef = useRef<THREE.InstancedMesh>(null);
  const loopTrailRef = useRef<THREE.InstancedMesh>(null);

  useFrame((state) => {
    const chassis = chassisRef.current;
    const band = bandRef.current;
    const stripe = stripeRef.current;
    const trail = loopTrailRef.current;
    if (!chassis || !band || !stripe) return;

    const boxes = simRef.current.taskBoxes;
    const t = state.clock.elapsedTime;
    let trailIdx = 0;

    for (let i = 0; i < MAX_TASK_BOXES; i++) {
      if (i < boxes.length) {
        const b = boxes[i];
        const isStationary =
          b.stage === 'intake_pile' || b.stage === 'stalled_at_tools';
        const bob = isStationary ? 0 : Math.sin(t * 4.4 + b.id) * 0.036;

        // Subtle trajectory instability & tilt glitch for corrupted crimson hallucinations
        let jitterX = 0;
        let jitterZ = 0;
        let tiltX = 0;
        let tiltZ = 0;
        let scaleBoost = 1;

        if (b.kind === 'hallucination' && !isStationary) {
          const jitter = Math.sin(t * 28 + b.id * 3.7) * 0.06;
          const perpX = Math.cos(b.rotY);
          const perpZ = -Math.sin(b.rotY);
          jitterX = perpX * jitter;
          jitterZ = perpZ * jitter;
          tiltX = Math.sin(t * 19 + b.id) * 0.14;
          tiltZ = Math.cos(t * 23 + b.id) * 0.14;
        } else if (b.kind === 'loop') {
          // Subtle amber pulse for bouncing infinite-loop packets
          scaleBoost = 1 + Math.sin(t * 9.5 + b.id * 1.9) * 0.09;
        }

        const px = b.x + jitterX;
        const py = b.y + bob;
        const pz = b.z + jitterZ;
        const sc = b.scale * scaleBoost;

        // Layer 1: Beveled chassis
        _dummy.position.set(px, py, pz);
        _dummy.rotation.set(tiltX, b.rotY, tiltZ);
        _dummy.scale.setScalar(sc);
        _dummy.updateMatrix();
        chassis.setMatrixAt(i, _dummy.matrix);
        _tempColor.set(PAYLOAD_BODY_COLORS[b.kind]);
        chassis.setColorAt(i, _tempColor);

        // Layer 2: Upper technical color band
        _dummy.position.set(px, py + sc * 0.2, pz);
        _dummy.rotation.set(tiltX, b.rotY, tiltZ);
        _dummy.scale.setScalar(sc);
        _dummy.updateMatrix();
        band.setMatrixAt(i, _dummy.matrix);
        _tempColor.set(PAYLOAD_COLORS[b.kind]);
        band.setColorAt(i, _tempColor);

        // Layer 3: Crisp luminous top status bar (warm gold accent for rescued bypass payloads)
        _dummy.position.set(px, py + sc * 0.38, pz);
        _dummy.rotation.set(tiltX, b.rotY, tiltZ);
        _dummy.scale.setScalar(sc);
        _dummy.updateMatrix();
        stripe.setMatrixAt(i, _dummy.matrix);
        if (b.stage === 'bypass_to_delivery') {
          _tempColor.set('#fbbf24');
        } else {
          _tempColor.set(PAYLOAD_COLORS[b.kind]);
        }
        stripe.setColorAt(i, _tempColor);

        // Layer 4: Short fading amber wake trail behind bouncing loop payloads
        if (trail && b.stage === 'loop_pingpong' && trailIdx + 3 <= MAX_LOOP_TRAIL_BEADS) {
          const dir = b.loopDir ?? 1;
          for (let step = 1; step <= 3; step++) {
            const trailProgress = Math.max(
              0,
              Math.min(1, b.progress - dir * step * 0.048),
            );
            const ts = sampleSmoothPath(LOOP_PINGPONG_POINTS, trailProgress, false);
            const trailScale = sc * (0.64 - step * 0.14);
            _dummy.position.set(
              ts.x,
              0.3 + Math.sin(trailProgress * Math.PI) * 0.15,
              ts.z,
            );
            _dummy.rotation.set(0, ts.yaw, 0);
            _dummy.scale.set(trailScale * 0.72, trailScale * 0.42, trailScale * 1.1);
            _dummy.updateMatrix();
            trail.setMatrixAt(trailIdx, _dummy.matrix);
            _tempColor.set(step === 1 ? '#fbbf24' : step === 2 ? '#f59e0b' : '#b45309');
            trail.setColorAt(trailIdx, _tempColor);
            trailIdx++;
          }
        }
      } else {
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        chassis.setMatrixAt(i, _dummy.matrix);
        band.setMatrixAt(i, _dummy.matrix);
        stripe.setMatrixAt(i, _dummy.matrix);
      }
    }

    if (trail) {
      for (let j = trailIdx; j < MAX_LOOP_TRAIL_BEADS; j++) {
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        trail.setMatrixAt(j, _dummy.matrix);
      }
      trail.instanceMatrix.needsUpdate = true;
      if (trail.instanceColor) trail.instanceColor.needsUpdate = true;
    }

    chassis.instanceMatrix.needsUpdate = true;
    if (chassis.instanceColor) chassis.instanceColor.needsUpdate = true;
    band.instanceMatrix.needsUpdate = true;
    if (band.instanceColor) band.instanceColor.needsUpdate = true;
    stripe.instanceMatrix.needsUpdate = true;
    if (stripe.instanceColor) stripe.instanceColor.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh
        ref={chassisRef}
        args={[SHARED_PAYLOAD_CHASSIS, undefined, MAX_TASK_BOXES]}
        frustumCulled={false}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#ffffff" roughness={0.44} metalness={0.32} />
      </instancedMesh>

      <instancedMesh
        ref={bandRef}
        args={[SHARED_PAYLOAD_BAND, undefined, MAX_TASK_BOXES]}
        frustumCulled={false}
        castShadow
      >
        <meshStandardMaterial color="#ffffff" roughness={0.22} metalness={0.14} />
      </instancedMesh>

      <instancedMesh
        ref={stripeRef}
        args={[SHARED_PAYLOAD_STRIPE, undefined, MAX_TASK_BOXES]}
        frustumCulled={false}
      >
        <meshBasicMaterial color="#ffffff" />
      </instancedMesh>

      <instancedMesh
        ref={loopTrailRef}
        args={[SHARED_BOX, undefined, MAX_LOOP_TRAIL_BEADS]}
        frustumCulled={false}
      >
        <meshBasicMaterial color="#ffffff" transparent opacity={0.78} />
      </instancedMesh>
    </group>
  );
}

/**
 * Capped InstancedMesh Pool for Rising Dark Grey Voxel Smoke Cubes from Central Core during Infinite Loop.
 */
function VoxelSmokePool({
  simRef,
}: {
  simRef: React.MutableRefObject<SimulationEngineState>;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const particles = simRef.current.smokeParticles;

    for (let i = 0; i < MAX_SMOKE_PARTICLES; i++) {
      const p = particles[i];
      if (p && p.active) {
        const lifeRatio = 1 - p.age / p.maxAge;
        const s = Math.max(0.04, p.scale * lifeRatio);
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.rotation.set(p.age * 0.9, p.age * 1.2, 0);
        _dummy.scale.setScalar(s);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);

        _tempColor.set(lifeRatio > 0.5 ? '#475569' : '#334155');
        mesh.setColorAt(i, _tempColor);
      } else {
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);
      }
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[SHARED_BOX, undefined, MAX_SMOKE_PARTICLES]}
      frustumCulled={false}
    >
      <meshStandardMaterial
        color="#ffffff"
        roughness={0.85}
        transparent
        opacity={0.78}
      />
    </instancedMesh>
  );
}

/**
 * Capped InstancedMesh Pool for Red/Amber Spark Cubes popping out of the dead Tool Engine station.
 */
function ToolSparksPool({
  simRef,
}: {
  simRef: React.MutableRefObject<SimulationEngineState>;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const sparks = simRef.current.sparkParticles;

    for (let i = 0; i < MAX_SPARK_PARTICLES; i++) {
      const sp = sparks[i];
      if (sp && sp.active) {
        const life = 1 - sp.age / sp.maxAge;
        _dummy.position.set(sp.x, sp.y, sp.z);
        _dummy.rotation.set(sp.age * 5, sp.age * 4, 0);
        _dummy.scale.setScalar(0.16 * life + 0.05);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);

        _tempColor.set(sp.colorIndex === 0 ? '#f43f5e' : '#fbbf24');
        mesh.setColorAt(i, _tempColor);
      } else {
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);
      }
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[SHARED_BOX, undefined, MAX_SPARK_PARTICLES]}
      frustumCulled={false}
    >
      <meshStandardMaterial
        color="#ffffff"
        emissive="#f43f5e"
        emissiveIntensity={1.25}
        roughness={0.2}
      />
    </instancedMesh>
  );
}

/**
 * Smoothly damped camera presets (THREE.MathUtils.damp), ground-constrained OrbitControls,
 * and software-WebGL afterDraw loop pacing.
 */
function SceneController({
  cameraPreset,
  cameraRequestNonce,
  onAdvanceSimulation,
  isSoftwareGl,
}: {
  cameraPreset: CameraPresetId;
  cameraRequestNonce: number;
  onAdvanceSimulation: (dtSeconds: number) => void;
  isSoftwareGl: boolean;
}) {
  const { camera, gl, invalidate } = useThree();
  const controlsRef = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const isTransitioningRef = useRef(false);
  const desiredPosRef = useRef<Vec3Tuple>(CAMERA_PRESETS.overview.position);
  const desiredTargetRef = useRef<Vec3Tuple>(CAMERA_PRESETS.overview.target);
  const lastSwTickRef = useRef<number>(performance.now());
  const onAdvanceRef = useRef(onAdvanceSimulation);
  onAdvanceRef.current = onAdvanceSimulation;

  useEffect(() => {
    const preset = CAMERA_PRESETS[cameraPreset];
    desiredPosRef.current = preset.position;
    desiredTargetRef.current = preset.target;
    isTransitioningRef.current = true;
    invalidate();
  }, [cameraPreset, cameraRequestNonce, invalidate]);

  // Software-WebGL continuous loop paced strictly via fenceSync + 85ms breathing room (afterDraw pattern)
  useEffect(() => {
    if (!isSoftwareGl) return;
    invalidate();

    let cancelled = false;
    let timerId = 0;

    const scheduleNext = () => {
      if (cancelled) return;
      const ctx = gl.getContext() as WebGL2RenderingContext;
      const sync =
        typeof ctx.fenceSync === 'function'
          ? ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0)
          : null;
      ctx.flush();

      const poll = () => {
        if (cancelled) {
          if (sync) ctx.deleteSync(sync);
          return;
        }
        const status = sync
          ? ctx.getSyncParameter(sync, ctx.SYNC_STATUS)
          : ctx.SIGNALED;
        if (status === ctx.UNSIGNALED) {
          timerId = window.setTimeout(poll, 8);
        } else {
          if (sync) ctx.deleteSync(sync);
          timerId = window.setTimeout(() => {
            if (cancelled) return;
            const now = performance.now();
            const dt = Math.min((now - lastSwTickRef.current) / 1000, 0.22);
            lastSwTickRef.current = now;
            onAdvanceRef.current(dt);
            invalidate();
            scheduleNext();
          }, 85);
        }
      };

      timerId = window.setTimeout(poll, 8);
    };

    lastSwTickRef.current = performance.now();
    scheduleNext();

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [isSoftwareGl, gl, invalidate]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.08);
    if (!isSoftwareGl) {
      onAdvanceRef.current(dt);
    }

    const controls = controlsRef.current;
    if (!controls) return;

    if (isTransitioningRef.current) {
      const [px, py, pz] = desiredPosRef.current;
      const [tx, ty, tz] = desiredTargetRef.current;

      const lambda = isSoftwareGl ? 9.0 : 4.8;
      const stepDt = isSoftwareGl ? 0.14 : dt;

      camera.position.x = THREE.MathUtils.damp(camera.position.x, px, lambda, stepDt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, py, lambda, stepDt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, pz, lambda, stepDt);

      controls.target.x = THREE.MathUtils.damp(controls.target.x, tx, lambda, stepDt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, ty, lambda, stepDt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, tz, lambda, stepDt);

      const posDist = Math.hypot(
        camera.position.x - px,
        camera.position.y - py,
        camera.position.z - pz,
      );
      const tgtDist = Math.hypot(
        controls.target.x - tx,
        controls.target.y - ty,
        controls.target.z - tz,
      );

      if (posDist < 0.05 && tgtDist < 0.05) {
        camera.position.set(px, py, pz);
        controls.target.set(tx, ty, tz);
        isTransitioningRef.current = false;
      }
      controls.update();
    }

    if (controls.target.y < 0.2) {
      controls.target.y = 0.2;
      controls.update();
    }
    if (camera.position.y < 1.3) {
      camera.position.y = 1.3;
      controls.update();
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping={!isSoftwareGl}
      dampingFactor={0.065}
      enablePan={true}
      minDistance={8}
      maxDistance={38}
      minPolarAngle={0.22}
      maxPolarAngle={Math.PI / 2 - 0.08}
      target={CAMERA_PRESETS.overview.target}
      onStart={() => {
        isTransitioningRef.current = false;
      }}
      onChange={() => {
        if (isSoftwareGl) invalidate();
      }}
    />
  );
}

/** Procedural voxel office plant (pure BoxGeometry). */
function VoxelPlant({ position }: { position: Vec3Tuple }) {
  return (
    <group position={position}>
      <mesh geometry={SHARED_BOX} position={[0, 0.26, 0]} scale={[0.62, 0.52, 0.62]} castShadow receiveShadow>
        <meshStandardMaterial color="#c97b59" roughness={0.78} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0, 0.78, 0]} scale={[0.16, 0.52, 0.16]} castShadow>
        <meshStandardMaterial color="#5c4033" roughness={0.85} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0, 1.15, 0]} scale={[0.66, 0.46, 0.66]} castShadow receiveShadow>
        <meshStandardMaterial color="#15803d" roughness={0.62} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0.18, 1.42, 0.12]} scale={[0.42, 0.36, 0.42]} castShadow>
        <meshStandardMaterial color="#22c55e" roughness={0.55} />
      </mesh>
    </group>
  );
}

const PLANT_POSITIONS: Vec3Tuple[] = [
  [-8.7, 0.04, -8.7],
  [8.7, 0.04, -8.7],
  [-8.7, 0.04, 8.7],
  [8.7, 0.04, 8.7],
];

export const ChaosOfficeScene: React.FC<ChaosOfficeSceneProps> = ({
  simRef,
  hud,
  cameraPreset,
  cameraRequestNonce,
  onAdvanceSimulation,
  t,
}) => {
  const [contextLost, setContextLost] = useState(false);
  const [portalReady, setPortalReady] = useState(false);
  const portalRef = useRef<HTMLDivElement | null>(null);
  const cleanupContextListenersRef = useRef<(() => void) | null>(null);
  const isSoftwareGl = useMemo(() => detectSoftwareWebGL(), []);

  useEffect(() => {
    if (portalRef.current) {
      setPortalReady(true);
    }
    return () => {
      cleanupContextListenersRef.current?.();
      cleanupContextListenersRef.current = null;
    };
  }, []);

  if (contextLost) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#0B101B] text-slate-200 p-8">
        <div className="glass-panel rounded-2xl p-6 max-w-md text-center">
          <h2 className="font-display text-lg font-bold text-white">
            {t.viewport.pausedTitle}
          </h2>
          <p className="text-sm text-slate-300 mt-2">{t.viewport.pausedBody}</p>
          <button
            type="button"
            onClick={() => setContextLost(false)}
            className="mt-4 px-4 py-2 rounded-lg bg-emerald-400 text-slate-950 font-semibold text-sm hover:bg-emerald-300 transition-colors cursor-pointer"
          >
            {t.viewport.restoreButton}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="w-full h-full relative"
      data-testid="chaos-3d-viewport"
      data-software-gl={isSoftwareGl ? 'true' : 'false'}
    >
      {/* Subtle crimson screen edge vignette when unguarded hallucination flashes */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-200"
        style={{
          opacity: hud.redFlashActive ? 1 : 0,
          boxShadow: 'inset 0 0 110px rgba(244, 63, 94, 0.5)',
        }}
      />

      {/* Stable portal target for React 19 <Html> floating labels & status bubbles */}
      <div
        ref={portalRef}
        className="pointer-events-none absolute inset-0 overflow-hidden z-10"
      />

      {portalReady && (
        <Canvas
          frameloop={isSoftwareGl ? 'demand' : 'always'}
          shadows={!isSoftwareGl}
          dpr={isSoftwareGl ? 1 : [1, 2]}
          camera={{
            position: CAMERA_PRESETS.overview.position,
            fov: 38,
            near: 0.2,
            far: 140,
          }}
          gl={{
            antialias: !isSoftwareGl,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.06,
          }}
          onCreated={({ gl }) => {
            gl.outputColorSpace = THREE.SRGBColorSpace;
            cleanupContextListenersRef.current?.();
            const dom = gl.domElement;
            const handleContextLost = (event: Event) => {
              event.preventDefault();
              setContextLost(true);
            };
            const handleContextRestored = () => {
              setContextLost(false);
            };
            dom.addEventListener('webglcontextlost', handleContextLost);
            dom.addEventListener('webglcontextrestored', handleContextRestored);
            cleanupContextListenersRef.current = () => {
              dom.removeEventListener('webglcontextlost', handleContextLost);
              dom.removeEventListener('webglcontextrestored', handleContextRestored);
            };
          }}
        >
          <color attach="background" args={['#0B101B']} />
          <fog attach="fog" args={['#0B101B', 44, 92]} />

          <StudioEnvironment />
          <DynamicOfficeLighting simRef={simRef} isSoftwareGl={isSoftwareGl} />

          {/* 20x20 Grid Floor & Corner Station Mats */}
          <OfficeFloorGrid simRef={simRef} toolsDead={hud.toolsDead} />

          {/* Low Cutaway Walls */}
          <OfficeLowWalls />

          {/* Curved Health-Reactive Conduits + Directional Pulses + Bypass Route */}
          <HealthReactiveConduits
            simRef={simRef}
            bypassActive={hud.bypassActive}
            toolsDead={hud.toolsDead}
          />

          {/* Center [0,0,0] Orchestrator Core + Schema Guardrail Ring */}
          <OrchestratorCore
            simRef={simRef}
            guardrailActive={hud.guardrailActive}
            coreAlertKind={hud.coreAlertKind}
            health={hud.health}
            portalRef={portalRef}
            t={t}
          />

          {/* 4 Corner Stations */}
          {STATIONS.map((station) => (
            <OfficeStation
              key={station.id}
              station={station}
              toolsDead={hud.toolsDead}
              redisQueueActive={hud.redisQueueActive}
              portalRef={portalRef}
              t={t}
            />
          ))}

          {/* 4 Stylized Articulated Voxel Agents */}
          {STATIONS.map((station) => (
            <VoxelAgent
              key={`agent-${station.id}`}
              station={station}
              simRef={simRef}
              hudSummary={hud.agents[station.id]}
              portalRef={portalRef}
            />
          ))}

          {/* InstancedMesh Pools for Beveled Technical Payloads, Loop Trails, Smoke & Sparks */}
          <TaskBoxesPool simRef={simRef} />
          <VoxelSmokePool simRef={simRef} />
          <ToolSparksPool simRef={simRef} />

          {/* Corner Voxel Plants */}
          {PLANT_POSITIONS.map((pos, idx) => (
            <VoxelPlant key={`plant-${idx}`} position={pos} />
          ))}

          {/* Constrained OrbitControls + Smooth MathUtils.damp Camera Presets + Loop Driver */}
          <SceneController
            cameraPreset={cameraPreset}
            cameraRequestNonce={cameraRequestNonce}
            onAdvanceSimulation={onAdvanceSimulation}
            isSoftwareGl={isSoftwareGl}
          />
        </Canvas>
      )}
    </div>
  );
};
