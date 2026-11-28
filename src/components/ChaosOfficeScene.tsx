import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  BYPASS_CONDUIT_POINTS,
  CAMERA_PRESETS,
  GRID_SIZE,
  HEALTH_COLORS,
  MAX_SMOKE_PARTICLES,
  MAX_SPARK_PARTICLES,
  MAX_TASK_BOXES,
  STATIONS,
  type AgentHudSummary,
  type CameraPresetId,
  type SimulationEngineState,
  type SimulationHudSnapshot,
  type StationConfig,
  type Vec3Tuple,
} from '../types/simulation';

interface ChaosOfficeSceneProps {
  simRef: React.MutableRefObject<SimulationEngineState>;
  hud: SimulationHudSnapshot;
  cameraPreset: CameraPresetId;
  cameraRequestNonce: number;
  onAdvanceSimulation: (dtSeconds: number) => void;
}

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

// Shared procedural primitive geometries (100% procedural, zero external assets)
const SHARED_BOX = new THREE.BoxGeometry(1, 1, 1);
const SHARED_CYLINDER = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
const SHARED_SHIELD_RING = new THREE.CylinderGeometry(2.55, 2.55, 2.35, 24, 1, true);
const SHARED_CRYSTAL = new THREE.CylinderGeometry(0.46, 0.46, 0.92, 6);

// Pre-allocated scratch helpers (zero GC inside useFrame)
const _dummy = new THREE.Object3D();
const _tempColor = new THREE.Color();
const _targetHealthColor = new THREE.Color();
const _currentHealthColor = new THREE.Color('#10b981');
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _hemiSkyNormal = new THREE.Color('#dbeafe');
const _hemiSkyAlert = new THREE.Color('#fca5a5');
const _hemiGroundNormal = new THREE.Color('#334155');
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
 * Dynamic lighting rig: warm key + cool hemisphere fill + reactive red-alert flash during unguarded hallucinations.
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
        .lerp(_hemiSkyAlert, Math.min(1, flash * 0.92));
      hemiRef.current.groundColor
        .copy(_hemiGroundNormal)
        .lerp(_hemiGroundAlert, Math.min(1, flash * 0.85));
    }

    if (alertLightRef.current) {
      alertLightRef.current.intensity = flash * 16;
    }

    if (coreLightRef.current) {
      coreLightRef.current.color.copy(_currentHealthColor);
      coreLightRef.current.intensity = 2.6 + sim.corePulseIntensity * 2.4;
    }
  });

  return (
    <>
      <hemisphereLight ref={hemiRef} args={['#dbeafe', '#334155', 0.82]} />
      <directionalLight
        position={[18, 26, 16]}
        intensity={1.38}
        color="#fff7ed"
        castShadow={!isSoftwareGl}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={4}
        shadow-camera-far={68}
        shadow-camera-left={-15}
        shadow-camera-right={15}
        shadow-camera-top={15}
        shadow-camera-bottom={-15}
        shadow-bias={-0.0005}
        shadow-normalBias={0.025}
      />
      <directionalLight
        position={[-16, 13, -14]}
        intensity={0.52}
        color="#93c5fd"
      />
      <pointLight
        ref={coreLightRef}
        position={[0, 3.2, 0]}
        intensity={3.0}
        distance={16}
        decay={2}
        color="#10b981"
      />
      <pointLight
        ref={alertLightRef}
        position={[4, 7.5, 2]}
        intensity={0}
        distance={28}
        decay={1.4}
        color="#ef4444"
      />
    </>
  );
}

/**
 * 20x20 procedural LEGO-block floor grid with perimeter studs & 4 color-coded corner station pads.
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
          _tempColor.set('#273449');
        } else if (isAxis) {
          _tempColor.set(checker ? '#b7c4d6' : '#adbbcf');
        } else {
          _tempColor.set(checker ? '#ced8e4' : '#c3cedc');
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
      _tempColor.set('#3d4e66');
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
        scale={[20.44, 0.5, 20.44]}
        receiveShadow
      >
        <meshStandardMaterial color="#121a29" roughness={0.64} metalness={0.22} />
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
          emissiveIntensity={0.45}
          roughness={0.32}
        />
      </mesh>

      {/* 20x20 Instanced Voxel Floor Tiles */}
      <instancedMesh
        ref={tilesRef}
        args={[SHARED_BOX, undefined, tileCount]}
        receiveShadow
      >
        <meshStandardMaterial color="#ffffff" roughness={0.56} metalness={0.04} />
      </instancedMesh>

      {/* Perimeter LEGO Studs */}
      <instancedMesh
        ref={studsRef}
        args={[SHARED_BOX, undefined, studPositions.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#ffffff" roughness={0.38} metalness={0.12} />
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
                emissiveIntensity={isOffline ? 0.25 : 0.14}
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
              opacity={0.3}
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
              opacity={0.3}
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
 * Health-reactive floor conduit tracks + Golden Self-Healing Bypass Conduit from Core to Delivery.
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
  const railMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const bypassRailMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const bypassPulseRef = useRef<THREE.Mesh>(null);

  const conduitSegments = useMemo(() => {
    const segs: Array<{
      key: string;
      stationId: StationConfig['id'];
      midX: number;
      midZ: number;
      length: number;
      angle: number;
    }> = [];
    for (const st of STATIONS) {
      const pts = st.conduitPoints;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        segs.push({
          key: `${st.id}-${i}`,
          stationId: st.id,
          midX: (a[0] + b[0]) / 2,
          midZ: (a[1] + b[1]) / 2,
          length: Math.hypot(dx, dz),
          angle: Math.atan2(dx, dz),
        });
      }
    }
    return segs;
  }, []);

  const bypassSegment = useMemo(() => {
    const a = BYPASS_CONDUIT_POINTS[0];
    const b = BYPASS_CONDUIT_POINTS[BYPASS_CONDUIT_POINTS.length - 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    return {
      midX: (a[0] + b[0]) / 2,
      midZ: (a[1] + b[1]) / 2,
      length: Math.hypot(dx, dz),
      angle: Math.atan2(dx, dz),
    };
  }, []);

  useFrame((state) => {
    const sim = simRef.current;
    const t = state.clock.elapsedTime;
    const healthHex = HEALTH_COLORS[sim.health];

    if (railMatRef.current) {
      railMatRef.current.color.set(healthHex);
      railMatRef.current.emissive.set(healthHex);
      railMatRef.current.emissiveIntensity =
        0.62 + Math.sin(t * 3.5) * 0.18 + sim.corePulseIntensity * 0.45;
    }

    if (bypassRailMatRef.current) {
      bypassRailMatRef.current.emissiveIntensity = bypassActive
        ? 1.25 + Math.sin(t * 6.5) * 0.35
        : 0.04;
    }

    if (bypassPulseRef.current) {
      if (bypassActive) {
        bypassPulseRef.current.visible = true;
        const p = (t * 0.9) % 1;
        const a = BYPASS_CONDUIT_POINTS[0];
        const b = BYPASS_CONDUIT_POINTS[BYPASS_CONDUIT_POINTS.length - 1];
        bypassPulseRef.current.position.set(
          a[0] + (b[0] - a[0]) * p,
          0.14,
          a[1] + (b[1] - a[1]) * p,
        );
      } else {
        bypassPulseRef.current.visible = false;
      }
    }
  });

  return (
    <group>
      {/* Shared reactive emissive rail material */}
      <meshStandardMaterial
        ref={railMatRef}
        color="#10b981"
        emissive="#10b981"
        emissiveIntensity={0.75}
        roughness={0.25}
      />

      {conduitSegments.map((seg) => {
        const isDeadToolsRail = seg.stationId === 'tools' && toolsDead;
        return (
          <group
            key={seg.key}
            position={[seg.midX, 0, seg.midZ]}
            rotation={[0, seg.angle, 0]}
          >
            <mesh
              geometry={SHARED_BOX}
              position={[0, 0.025, 0]}
              scale={[0.42, 0.032, seg.length + 0.14]}
              receiveShadow
            >
              <meshStandardMaterial color="#1e293b" roughness={0.48} metalness={0.35} />
            </mesh>
            <mesh
              geometry={SHARED_BOX}
              position={[0, 0.044, 0]}
              scale={[0.16, 0.022, seg.length + 0.04]}
            >
              {isDeadToolsRail ? (
                <meshStandardMaterial
                  color="#334155"
                  emissive="#991b1b"
                  emissiveIntensity={0.22}
                  roughness={0.5}
                />
              ) : (
                <meshStandardMaterial
                  color={HEALTH_COLORS[simRef.current.health]}
                  emissive={HEALTH_COLORS[simRef.current.health]}
                  emissiveIntensity={0.82}
                  roughness={0.22}
                />
              )}
            </mesh>
          </group>
        );
      })}

      {/* Golden Self-Healing Bypass Conduit: Core [0,0,0] -> Delivery [6,0,6] */}
      <group
        position={[bypassSegment.midX, 0, bypassSegment.midZ]}
        rotation={[0, bypassSegment.angle, 0]}
      >
        <mesh
          geometry={SHARED_BOX}
          position={[0, 0.03, 0]}
          scale={[0.48, 0.035, bypassSegment.length + 0.12]}
          receiveShadow
        >
          <meshStandardMaterial
            color={bypassActive ? '#451a03' : '#1e293b'}
            roughness={0.45}
            metalness={0.4}
          />
        </mesh>
        <mesh
          geometry={SHARED_BOX}
          position={[0, 0.056, 0]}
          scale={[0.24, 0.03, bypassSegment.length + 0.04]}
        >
          <meshStandardMaterial
            ref={bypassRailMatRef}
            color={bypassActive ? '#fbbf24' : '#334155'}
            emissive="#f59e0b"
            emissiveIntensity={bypassActive ? 1.4 : 0.03}
            roughness={0.2}
          />
        </mesh>
      </group>

      {/* Moving golden fallback packet beacon */}
      <mesh
        ref={bypassPulseRef}
        geometry={SHARED_BOX}
        rotation={[0, bypassSegment.angle, 0]}
        scale={[0.32, 0.18, 0.56]}
        visible={bypassActive}
      >
        <meshStandardMaterial
          color="#fde68a"
          emissive="#f59e0b"
          emissiveIntensity={1.65}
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
  coreAlertBubble,
  health,
  portalRef,
}: {
  simRef: React.MutableRefObject<SimulationEngineState>;
  guardrailActive: boolean;
  coreAlertBubble: string | null;
  health: SimulationHudSnapshot['health'];
  portalRef: React.RefObject<HTMLDivElement | null>;
}) {
  const crystalRef = useRef<THREE.Mesh>(null);
  const cageRef = useRef<THREE.Group>(null);
  const shieldGroupRef = useRef<THREE.Group>(null);
  const shieldMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const trimMatRef = useRef<THREE.MeshStandardMaterial>(null);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const sim = simRef.current;
    const hex = HEALTH_COLORS[sim.health];
    const pulse = sim.corePulseIntensity;

    if (crystalRef.current) {
      crystalRef.current.rotation.y = t * (0.9 + pulse * 1.8);
      crystalRef.current.position.y = 1.72 + Math.sin(t * 2.6) * 0.09;
      const s = 0.92 + Math.sin(t * 3.4) * 0.06 + pulse * 0.22;
      crystalRef.current.scale.setScalar(s);
      const mat = crystalRef.current.material as THREE.MeshStandardMaterial;
      mat.color.set(hex);
      mat.emissive.set(hex);
      mat.emissiveIntensity = 0.88 + pulse * 1.1;
    }

    if (cageRef.current) {
      cageRef.current.rotation.y = -t * (0.6 + pulse * 1.2);
      cageRef.current.rotation.z = Math.sin(t * 0.85) * 0.16;
    }

    if (trimMatRef.current) {
      trimMatRef.current.color.set(hex);
      trimMatRef.current.emissive.set(hex);
      trimMatRef.current.emissiveIntensity = 0.55 + pulse * 0.7;
    }

    if (shieldGroupRef.current && shieldMatRef.current) {
      shieldGroupRef.current.visible = guardrailActive;
      if (guardrailActive) {
        shieldGroupRef.current.rotation.y = t * 1.4;
        const gFlash = sim.guardrailFlashIntensity;
        shieldMatRef.current.opacity = 0.22 + Math.sin(t * 4) * 0.04 + gFlash * 0.28;
        shieldMatRef.current.emissiveIntensity = 0.85 + gFlash * 1.4;
      }
    }
  });

  const healthHex = HEALTH_COLORS[health];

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
          emissiveIntensity={0.65}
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
                emissiveIntensity={0.78}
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
          emissiveIntensity={1.0}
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
              emissiveIntensity={0.42}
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
            color="#22d3ee"
            emissive="#10b981"
            emissiveIntensity={0.95}
            transparent
            opacity={0.24}
            side={THREE.DoubleSide}
            depthWrite={false}
            roughness={0.15}
          />
        </mesh>
        {/* Top & Bottom glowing scanner collar ribs */}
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
              emissive="#22d3ee"
              emissiveIntensity={1.35}
              transparent
              opacity={0.55}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>

      {/* Orchestrator Core Label */}
      <Html
        position={[0, 3.6, 0]}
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
            Orchestrator Core
          </div>
          <div
            className="font-mono-num text-[9.5px] font-semibold mt-0.5 leading-none uppercase"
            style={{ color: healthHex }}
          >
            {health}
          </div>
        </div>
      </Html>

      {/* Dynamic Core Alert Bubble (BAD PAYLOAD EXECUTED! / Blocked invalid JSON / Loop broken) */}
      {coreAlertBubble && (
        <Html
          position={[0, 4.55, 0]}
          center
          portal={portalRef as React.MutableRefObject<HTMLElement>}
          zIndexRange={[35, 25]}
          style={{ pointerEvents: 'none' }}
        >
          <div
            className="px-3 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap"
            style={{
              background: coreAlertBubble.includes('BAD PAYLOAD')
                ? 'rgba(127, 29, 29, 0.96)'
                : 'rgba(6, 78, 59, 0.96)',
              border: `1.5px solid ${
                coreAlertBubble.includes('BAD PAYLOAD') ? '#ef4444' : '#34d399'
              }`,
              color: '#ffffff',
              boxShadow: '0 10px 26px rgba(0,0,0,0.55)',
            }}
          >
            {coreAlertBubble}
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
}: {
  station: StationConfig;
  toolsDead: boolean;
  redisQueueActive: boolean;
  portalRef: React.RefObject<HTMLDivElement | null>;
}) {
  const isOffline = station.id === 'tools' && toolsDead;
  const screenColor = isOffline ? '#0f172a' : station.accentHex;
  const screenEmissiveIntensity = isOffline ? 0 : 0.72;

  return (
    <group>
      {/* Workstation Desk */}
      <group
        position={[station.deskPosition[0], 0.04, station.deskPosition[2]]}
        rotation={[0, station.deskRotationY, 0]}
      >
        {/* Grounding contact shadow */}
        <mesh geometry={SHARED_BOX} position={[0, 0.008, 0]} scale={[2.76, 0.01, 1.26]}>
          <meshStandardMaterial color="#0f172a" transparent opacity={0.22} depthWrite={false} roughness={1} />
        </mesh>

        {/* 4 Metallic Desk Legs */}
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

        {/* Desk Top */}
        <mesh geometry={SHARED_BOX} position={[0, 0.78, 0]} scale={[2.68, 0.1, 1.18]} castShadow receiveShadow>
          <meshStandardMaterial color="#f1f5f9" roughness={0.48} />
        </mesh>
        {/* Accent Edge Strip */}
        <mesh geometry={SHARED_BOX} position={[0, 0.78, 0.595]} scale={[2.68, 0.09, 0.04]}>
          <meshStandardMaterial
            color={isOffline ? '#475569' : station.accentHex}
            emissive={isOffline ? '#000000' : station.accentHex}
            emissiveIntensity={isOffline ? 0 : 0.35}
            roughness={0.3}
          />
        </mesh>

        {/* Dual Voxel Monitors (go dark when Tool Engine API is killed) */}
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

        {/* Keyboard + Mouse */}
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
          {/* Redis Queue & Rate-Limiter Green Buffer Rails + Indicator Arch */}
          <mesh geometry={SHARED_BOX} position={[0, 0.03, 0]} scale={[4.4, 0.04, 0.72]} receiveShadow>
            <meshStandardMaterial
              color={redisQueueActive ? '#064e3b' : '#334155'}
              roughness={0.5}
            />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0.06, -0.34]} scale={[4.4, 0.05, 0.06]}>
            <meshStandardMaterial
              color={redisQueueActive ? '#10b981' : '#475569'}
              emissive={redisQueueActive ? '#10b981' : '#000000'}
              emissiveIntensity={redisQueueActive ? 1.15 : 0}
            />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0.06, 0.34]} scale={[4.4, 0.05, 0.06]}>
            <meshStandardMaterial
              color={redisQueueActive ? '#10b981' : '#475569'}
              emissive={redisQueueActive ? '#10b981' : '#000000'}
              emissiveIntensity={redisQueueActive ? 1.15 : 0}
            />
          </mesh>
          {redisQueueActive && (
            <group position={[2.1, 0, 0]}>
              <mesh geometry={SHARED_BOX} position={[0, 0.55, -0.36]} scale={[0.12, 1.1, 0.12]} castShadow>
                <meshStandardMaterial color="#065f46" roughness={0.35} />
              </mesh>
              <mesh geometry={SHARED_BOX} position={[0, 0.55, 0.36]} scale={[0.12, 1.1, 0.12]} castShadow>
                <meshStandardMaterial color="#065f46" roughness={0.35} />
              </mesh>
              <mesh geometry={SHARED_BOX} position={[0, 1.12, 0]} scale={[0.18, 0.16, 0.92]}>
                <meshStandardMaterial
                  color="#34d399"
                  emissive="#10b981"
                  emissiveIntensity={1.25}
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
                  emissiveIntensity={0.52}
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
                    emissive={isOffline ? '#7f1d1d' : '#f59e0b'}
                    emissiveIntensity={isOffline ? (bi === 0 ? 0.5 : 0) : 0.72}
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
              emissiveIntensity={0.42}
              roughness={0.3}
            />
          </mesh>
        </group>
      )}

      {/* Clean Floating Station Label */}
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
              : 'rgba(11, 18, 34, 0.9)',
            border: `1.5px solid ${isOffline ? '#ef4444' : `${station.accentHex}99`}`,
            boxShadow: '0 8px 20px rgba(0,0,0,0.42)',
          }}
        >
          <div className="font-display text-[11px] font-bold text-white leading-none">
            {station.name}
          </div>
          <div
            className="text-[9.5px] font-medium mt-0.5 leading-none"
            style={{ color: isOffline ? '#fca5a5' : '#94a3b8' }}
          >
            {isOffline ? 'OFFLINE (503)' : station.subtitle}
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
  const carriedBoxRef = useRef<THREE.Mesh>(null);
  const carriedMatRef = useRef<THREE.MeshStandardMaterial>(null);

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
      // Arms raised forward holding carried task box with slight walking bob
      const carryBob = Math.abs(stride) * 0.06 * blend;
      if (leftArmRef.current) leftArmRef.current.rotation.x = -0.95 + carryBob;
      if (rightArmRef.current) rightArmRef.current.rotation.x = -0.95 + carryBob;
    } else {
      // Smooth blend between opposite-phase walking arm swing and desk typing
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

    if (carriedBoxRef.current && carriedMatRef.current) {
      if (agent.carryingKind) {
        carriedBoxRef.current.visible = true;
        const boxHex =
          agent.carryingKind === 'hallucination'
            ? '#ef4444'
            : agent.carryingKind === 'sanitized'
              ? '#34d399'
              : '#22d3ee';
        carriedMatRef.current.color.set(boxHex);
        carriedMatRef.current.emissive.set(boxHex);
      } else {
        carriedBoxRef.current.visible = false;
      }
    }
  });

  const { avatar } = station;
  const bubbleBorder =
    hudSummary.bubbleTone === 'critical'
      ? '#ef4444'
      : hudSummary.bubbleTone === 'warning'
        ? '#f59e0b'
        : hudSummary.bubbleTone === 'defense'
          ? '#34d399'
          : station.accentHex;

  return (
    <group
      ref={rootRef}
      position={[station.homeAgentPos[0], 0.04, station.homeAgentPos[1]]}
      rotation={[0, station.homeAgentYaw, 0]}
    >
      {/* Contact shadow */}
      <mesh geometry={SHARED_BOX} position={[0, 0.01, 0]} scale={[0.72, 0.01, 0.72]}>
        <meshStandardMaterial color="#0f172a" transparent opacity={0.28} depthWrite={false} roughness={1} />
      </mesh>

      <group ref={bodyRef}>
        {/* Left Leg */}
        <group ref={leftLegRef} position={[-0.14, 0.56, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, -0.26, 0]} scale={[0.2, 0.52, 0.22]} castShadow>
            <meshStandardMaterial color={avatar.pantsColor} roughness={0.68} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.52, 0.04]} scale={[0.21, 0.1, 0.28]} castShadow>
            <meshStandardMaterial color="#0f172a" roughness={0.5} />
          </mesh>
        </group>

        {/* Right Leg */}
        <group ref={rightLegRef} position={[0.14, 0.56, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, -0.26, 0]} scale={[0.2, 0.52, 0.22]} castShadow>
            <meshStandardMaterial color={avatar.pantsColor} roughness={0.68} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.52, 0.04]} scale={[0.21, 0.1, 0.28]} castShadow>
            <meshStandardMaterial color="#0f172a" roughness={0.5} />
          </mesh>
        </group>

        {/* Torso */}
        <mesh geometry={SHARED_BOX} position={[0, 0.9, 0]} scale={[0.52, 0.62, 0.32]} castShadow>
          <meshStandardMaterial color={avatar.shirtColor} roughness={0.56} />
        </mesh>
        {/* Role Accent Badge */}
        <mesh geometry={SHARED_BOX} position={[0.13, 0.98, 0.17]} scale={[0.12, 0.08, 0.03]}>
          <meshStandardMaterial
            color={station.accentHex}
            emissive={station.accentHex}
            emissiveIntensity={0.65}
          />
        </mesh>

        {/* Left Arm */}
        <group ref={leftArmRef} position={[-0.36, 1.12, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, -0.22, 0]} scale={[0.16, 0.48, 0.18]} castShadow>
            <meshStandardMaterial color={avatar.shirtColor} roughness={0.56} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.48, 0]} scale={[0.14, 0.12, 0.14]} castShadow>
            <meshStandardMaterial color={avatar.skinColor} roughness={0.65} />
          </mesh>
        </group>

        {/* Right Arm */}
        <group ref={rightArmRef} position={[0.36, 1.12, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, -0.22, 0]} scale={[0.16, 0.48, 0.18]} castShadow>
            <meshStandardMaterial color={avatar.shirtColor} roughness={0.56} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.48, 0]} scale={[0.14, 0.12, 0.14]} castShadow>
            <meshStandardMaterial color={avatar.skinColor} roughness={0.65} />
          </mesh>
        </group>

        {/* Carried Voxel Task Box */}
        <mesh
          ref={carriedBoxRef}
          geometry={SHARED_BOX}
          position={[0, 0.98, 0.44]}
          scale={[0.34, 0.34, 0.34]}
          visible={false}
          castShadow
        >
          <meshStandardMaterial
            ref={carriedMatRef}
            color="#22d3ee"
            emissive="#22d3ee"
            emissiveIntensity={0.7}
            roughness={0.25}
          />
        </mesh>

        {/* Head */}
        <group position={[0, 1.24, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, 0.25, 0]} scale={[0.46, 0.46, 0.46]} castShadow>
            <meshStandardMaterial color={avatar.skinColor} roughness={0.62} />
          </mesh>
          {/* Eyes */}
          <mesh geometry={SHARED_BOX} position={[-0.1, 0.27, 0.235]} scale={[0.06, 0.06, 0.02]}>
            <meshStandardMaterial color="#0f172a" roughness={0.2} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0.1, 0.27, 0.235]} scale={[0.06, 0.06, 0.02]}>
            <meshStandardMaterial color="#0f172a" roughness={0.2} />
          </mesh>
          {/* Hair Block */}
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
              <meshStandardMaterial color="#0f172a" emissive="#06b6d4" emissiveIntensity={0.45} />
            </mesh>
          )}
        </group>
      </group>

      {/* Live Concise Status Bubble above Agent */}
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
                  ? 'rgba(69, 10, 10, 0.95)'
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
                  ? 'rgba(69, 10, 10, 0.95)'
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
 * Capped InstancedMesh Pool for Task Boxes (Cyan normal, Crimson hallucination, Emerald sanitized).
 */
function TaskBoxesPool({
  simRef,
}: {
  simRef: React.MutableRefObject<SimulationEngineState>;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useFrame((state) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const boxes = simRef.current.taskBoxes;
    const t = state.clock.elapsedTime;

    for (let i = 0; i < MAX_TASK_BOXES; i++) {
      if (i < boxes.length) {
        const b = boxes[i];
        const bob =
          b.stage === 'intake_pile' || b.stage === 'stalled_at_tools'
            ? 0
            : Math.sin(t * 4.2 + b.id) * 0.04;
        _dummy.position.set(b.x, b.y + bob, b.z);
        _dummy.rotation.set(0, b.rotY, 0);
        _dummy.scale.setScalar(b.scale);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);

        if (b.kind === 'hallucination') {
          _tempColor.set('#ef4444');
        } else if (b.kind === 'sanitized') {
          _tempColor.set('#34d399');
        } else {
          _tempColor.set('#22d3ee');
        }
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
      args={[SHARED_BOX, undefined, MAX_TASK_BOXES]}
      frustumCulled={false}
      castShadow
      receiveShadow
    >
      <meshStandardMaterial
        color="#ffffff"
        roughness={0.28}
        metalness={0.12}
      />
    </instancedMesh>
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

        _tempColor.set(sp.colorIndex === 0 ? '#ef4444' : '#fbbf24');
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
        emissive="#ef4444"
        emissiveIntensity={1.4}
        roughness={0.2}
      />
    </instancedMesh>
  );
}

/**
 * Camera preset damping, ground-constrained OrbitControls, and real-time simulation / software-WebGL pacing.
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
  const controlsRef = useRef<OrbitControlsImpl>(null);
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
      _camTargetPos.set(px, py, pz);
      _camTargetLook.set(tx, ty, tz);

      const lambda = isSoftwareGl ? 9.5 : 5.4;
      const stepDt = isSoftwareGl ? 0.14 : dt;
      const alpha = 1 - Math.exp(-lambda * stepDt);

      camera.position.lerp(_camTargetPos, alpha);
      controls.target.lerp(_camTargetLook, alpha);

      if (
        camera.position.distanceTo(_camTargetPos) < 0.08 &&
        controls.target.distanceTo(_camTargetLook) < 0.08
      ) {
        camera.position.copy(_camTargetPos);
        controls.target.copy(_camTargetLook);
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
      dampingFactor={0.07}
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
}) => {
  const [contextLost, setContextLost] = useState(false);
  const [portalReady, setPortalReady] = useState(false);
  const portalRef = useRef<HTMLDivElement | null>(null);
  const isSoftwareGl = useMemo(() => detectSoftwareWebGL(), []);

  useEffect(() => {
    if (portalRef.current) {
      setPortalReady(true);
    }
  }, []);

  if (contextLost) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#0b101d] text-slate-200 p-8">
        <div className="glass-panel rounded-2xl p-6 max-w-md text-center">
          <h2 className="font-display text-lg font-bold text-white">
            3D Chaos Viewport Paused
          </h2>
          <p className="text-sm text-slate-300 mt-2">
            WebGL context was interrupted. Restore to continue the office resilience simulation.
          </p>
          <button
            type="button"
            onClick={() => setContextLost(false)}
            className="mt-4 px-4 py-2 rounded-lg bg-emerald-400 text-slate-950 font-semibold text-sm hover:bg-emerald-300 transition-colors cursor-pointer"
          >
            Restore 3D Viewport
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
      {/* Subtle red screen edge vignette when unguarded hallucination flashes */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-200"
        style={{
          opacity: hud.redFlashActive ? 1 : 0,
          boxShadow: 'inset 0 0 110px rgba(239, 68, 68, 0.55)',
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
            toneMappingExposure: 1.04,
          }}
          onCreated={({ gl }) => {
            gl.outputColorSpace = THREE.SRGBColorSpace;
            const dom = gl.domElement;
            dom.addEventListener('webglcontextlost', (event) => {
              event.preventDefault();
              setContextLost(true);
            });
            dom.addEventListener('webglcontextrestored', () => {
              setContextLost(false);
            });
          }}
        >
          <color attach="background" args={['#0b111f']} />
          <fog attach="fog" args={['#0b111f', 42, 88]} />

          <StudioEnvironment />
          <DynamicOfficeLighting simRef={simRef} isSoftwareGl={isSoftwareGl} />

          {/* 20x20 Grid Floor & Corner Station Mats */}
          <OfficeFloorGrid simRef={simRef} toolsDead={hud.toolsDead} />

          {/* Low Cutaway Walls */}
          <OfficeLowWalls />

          {/* Health-Reactive Conduits + Golden Bypass Route */}
          <HealthReactiveConduits
            simRef={simRef}
            bypassActive={hud.bypassActive}
            toolsDead={hud.toolsDead}
          />

          {/* Center [0,0,0] Orchestrator Core + Schema Guardrail Ring */}
          <OrchestratorCore
            simRef={simRef}
            guardrailActive={hud.guardrailActive}
            coreAlertBubble={hud.coreAlertBubble}
            health={hud.health}
            portalRef={portalRef}
          />

          {/* 4 Corner Stations */}
          {STATIONS.map((station) => (
            <OfficeStation
              key={station.id}
              station={station}
              toolsDead={hud.toolsDead}
              redisQueueActive={hud.redisQueueActive}
              portalRef={portalRef}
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

          {/* InstancedMesh Pools for Task Boxes, Core Smoke & Dead-API Sparks */}
          <TaskBoxesPool simRef={simRef} />
          <VoxelSmokePool simRef={simRef} />
          <ToolSparksPool simRef={simRef} />

          {/* Corner Voxel Plants */}
          {PLANT_POSITIONS.map((pos, idx) => (
            <VoxelPlant key={`plant-${idx}`} position={pos} />
          ))}

          {/* Constrained OrbitControls + Smooth Camera Presets + Loop Driver */}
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
