import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type {
  ActiveScenarioEvaluation,
  CameraPresetId,
  HubStationConfig,
  SelectableNodeId,
  StationId,
  Vec2Tuple,
  Vec3Tuple,
} from '../types/hub';
import {
  CAMERA_PRESETS,
  CENTRAL_CORE,
  HUB_GRID_SIZE,
  HUB_STATIONS,
  evaluateScenario,
  getIdleConduitPulseProgress,
  samplePolyline,
} from '../data/systems';

interface OperationsHubSceneProps {
  cameraPreset: CameraPresetId;
  cameraRequestNonce: number;
  customCameraTarget: { position: Vec3Tuple; target: Vec3Tuple } | null;
  selectedNode: SelectableNodeId;
  onSelectNode: (id: SelectableNodeId) => void;
  activeStationRef: React.MutableRefObject<StationId | null>;
  scenarioElapsedRef: React.MutableRefObject<number | null>;
  scenarioEval: ActiveScenarioEvaluation;
  isScenarioRunning: boolean;
  onAdvanceScenario: (deltaSeconds: number) => void;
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

const SHARED_BOX = new THREE.BoxGeometry(1, 1, 1);

const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _tempColor = new THREE.Color();

function shortestAngleLerp(current: number, target: number, alpha: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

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
 * 20x20 procedural LEGO-block floor platform built purely with InstancedMesh + BoxGeometry.
 */
function HubFloorPlatform({
  selectedNode,
  activeStationId,
}: {
  selectedNode: SelectableNodeId;
  activeStationId: StationId | null;
}) {
  const tilesRef = useRef<THREE.InstancedMesh>(null);
  const studsRef = useRef<THREE.InstancedMesh>(null);
  const tileCount = HUB_GRID_SIZE * HUB_GRID_SIZE;

  const studPositions = useMemo<Vec3Tuple[]>(() => {
    const pts: Vec3Tuple[] = [];
    for (let gx = 0; gx < HUB_GRID_SIZE; gx++) {
      for (let gz = 0; gz < HUB_GRID_SIZE; gz++) {
        const isFrontOrRightEdge =
          gx === HUB_GRID_SIZE - 1 || gz === HUB_GRID_SIZE - 1;
        if (!isFrontOrRightEdge) continue;
        if (gx === 0 || gz === 0) continue;
        const wx = gx - HUB_GRID_SIZE / 2 + 0.5;
        const wz = gz - HUB_GRID_SIZE / 2 + 0.5;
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
    for (let gx = 0; gx < HUB_GRID_SIZE; gx++) {
      for (let gz = 0; gz < HUB_GRID_SIZE; gz++) {
        const wx = gx - HUB_GRID_SIZE / 2 + 0.5;
        const wz = gz - HUB_GRID_SIZE / 2 + 0.5;

        _dummy.position.set(wx, -0.19, wz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(0.95, 0.38, 0.95);
        _dummy.updateMatrix();
        mesh.setMatrixAt(idx, _dummy.matrix);

        const isBorder =
          gx === 0 ||
          gx === HUB_GRID_SIZE - 1 ||
          gz === 0 ||
          gz === HUB_GRID_SIZE - 1;
        const isMainCorridor = Math.abs(wx) < 2.2 || Math.abs(wz) < 2.2;
        const checker = (gx + gz) % 2 === 0;

        if (isBorder) {
          _tempColor.set('#283548');
        } else if (isMainCorridor) {
          _tempColor.set(checker ? '#b8c5d6' : '#aebcd0');
        } else {
          _tempColor.set(checker ? '#cfd9e4' : '#c4cfdd');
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

  return (
    <group>
      {/* Architectural dark slate plinth beneath the 20x20 grid */}
      <mesh
        geometry={SHARED_BOX}
        position={[0, -0.62, 0]}
        scale={[20.44, 0.5, 20.44]}
        receiveShadow
      >
        <meshStandardMaterial color="#141c2c" roughness={0.64} metalness={0.22} />
      </mesh>
      <mesh
        geometry={SHARED_BOX}
        position={[0, -0.37, 0]}
        scale={[20.22, 0.055, 20.22]}
      >
        <meshStandardMaterial color="#38bdf8" roughness={0.38} emissive="#0284c7" emissiveIntensity={0.28} />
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

      {/* 4 Color-Coded Corner Station Mats */}
      {HUB_STATIONS.map((station) => {
        const isHighlighted =
          selectedNode === station.id || activeStationId === station.id;
        return (
          <group
            key={`zone-${station.id}`}
            position={[station.zoneCenter[0], 0, station.zoneCenter[1]]}
          >
            <mesh
              geometry={SHARED_BOX}
              position={[0, 0.02, 0]}
              scale={[station.zoneSize[0], 0.036, station.zoneSize[1]]}
              receiveShadow
            >
              <meshStandardMaterial
                color={station.accentHex}
                roughness={0.38}
                emissive={station.accentHex}
                emissiveIntensity={isHighlighted ? 0.34 : 0.06}
              />
            </mesh>
            <mesh
              geometry={SHARED_BOX}
              position={[0, 0.026, 0]}
              scale={[station.zoneSize[0] - 0.3, 0.036, station.zoneSize[1] - 0.3]}
              receiveShadow
            >
              <meshStandardMaterial
                color={station.floorTintHex}
                roughness={0.66}
                metalness={0.02}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/**
 * Glowing Hub & Spoke floor conduit tracks + animated data packets (active & autonomous idle).
 */
function ConduitNetwork({
  activeStationRef,
  scenarioElapsedRef,
  activeStationId,
}: {
  activeStationRef: React.MutableRefObject<StationId | null>;
  scenarioElapsedRef: React.MutableRefObject<number | null>;
  activeStationId: StationId | null;
}) {
  const idlePacketRefs = useRef<Array<THREE.Mesh | null>>([]);
  const activePacketRefs = useRef<Array<THREE.Mesh | null>>([]);

  // Precompute static conduit segment boxes from each station's polyline
  const conduitSegments = useMemo(() => {
    const segments: Array<{
      key: string;
      stationId: StationId;
      accentHex: string;
      midX: number;
      midZ: number;
      length: number;
      angle: number;
    }> = [];

    for (const station of HUB_STATIONS) {
      const pts = station.conduitPoints;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const length = Math.hypot(dx, dz);
        const angle = Math.atan2(dx, dz);
        segments.push({
          key: `${station.id}-seg-${i}`,
          stationId: station.id,
          accentHex: station.accentHex,
          midX: (a[0] + b[0]) / 2,
          midZ: (a[1] + b[1]) / 2,
          length,
          angle,
        });
      }
    }
    return segments;
  }, []);

  useFrame((state) => {
    const elapsed = state.clock.elapsedTime;
    const evalState = evaluateScenario(
      activeStationRef.current,
      scenarioElapsedRef.current,
    );

    // Update subtle ambient data pulses in autonomous idle mode (or on non-active conduits)
    HUB_STATIONS.forEach((station, idx) => {
      const mesh = idlePacketRefs.current[idx];
      if (!mesh) return;
      const isThisActive =
        evalState.stationId === station.id && evalState.isRunning;

      if (isThisActive) {
        mesh.visible = false;
        return;
      }

      mesh.visible = true;
      // Add subtle deterministic phase offset so initial demand render shows packets mid-conduit
      const progress = getIdleConduitPulseProgress(idx, elapsed + 1.4);
      const sample = samplePolyline(station.conduitPoints, progress, false);
      mesh.position.set(sample.position[0], 0.14, sample.position[1]);
      mesh.rotation.y = sample.yaw;
      const pulseScale = 0.85 + Math.sin(elapsed * 4 + idx) * 0.15;
      mesh.scale.set(0.22 * pulseScale, 0.14, 0.34 * pulseScale);
    });

    // Update high-energy dual data packets along the active scenario conduit
    for (let p = 0; p < 2; p++) {
      const mesh = activePacketRefs.current[p];
      if (!mesh) continue;

      if (!evalState.stationId || evalState.packetProgress === null) {
        mesh.visible = false;
        continue;
      }

      const station = HUB_STATIONS.find((s) => s.id === evalState.stationId);
      if (!station) {
        mesh.visible = false;
        continue;
      }

      const rawT =
        evalState.packetDirection === 'to_core'
          ? Math.max(0, Math.min(1, evalState.packetProgress - p * 0.14))
          : Math.max(0, Math.min(1, evalState.packetProgress + p * 0.14));

      const sample = samplePolyline(station.conduitPoints, rawT, false);
      mesh.visible = true;
      mesh.position.set(sample.position[0], 0.2, sample.position[1]);
      mesh.rotation.y = sample.yaw;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.color.set(p === 0 ? station.glowHex : '#38bdf8');
      mat.emissive.set(p === 0 ? station.accentHex : '#38bdf8');
    }
  });

  return (
    <group>
      {/* Recessed conduit channels + glowing energy rails */}
      {conduitSegments.map((seg) => {
        const isActive = activeStationId === seg.stationId;
        return (
          <group
            key={seg.key}
            position={[seg.midX, 0, seg.midZ]}
            rotation={[0, seg.angle, 0]}
          >
            {/* Dark outer conduit casing */}
            <mesh
              geometry={SHARED_BOX}
              position={[0, 0.025, 0]}
              scale={[0.42, 0.032, seg.length + 0.14]}
              receiveShadow
            >
              <meshStandardMaterial color="#1e293b" roughness={0.48} metalness={0.35} />
            </mesh>
            {/* Inner glowing energy rail */}
            <mesh
              geometry={SHARED_BOX}
              position={[0, 0.044, 0]}
              scale={[0.16, 0.022, seg.length + 0.04]}
            >
              <meshStandardMaterial
                color={seg.accentHex}
                emissive={seg.accentHex}
                emissiveIntensity={isActive ? 1.45 : 0.45}
                roughness={0.22}
              />
            </mesh>
          </group>
        );
      })}

      {/* Corner junction nodes along conduits */}
      {HUB_STATIONS.map((station) =>
        station.conduitPoints.slice(1, -1).map((pt, j) => (
          <mesh
            key={`${station.id}-junc-${j}`}
            geometry={SHARED_BOX}
            position={[pt[0], 0.048, pt[1]]}
            scale={[0.48, 0.045, 0.48]}
          >
            <meshStandardMaterial
              color="#0f172a"
              roughness={0.35}
              metalness={0.5}
            />
          </mesh>
        )),
      )}

      {/* Autonomous Idle Ambient Conduit Packets (one per station) */}
      {HUB_STATIONS.map((station, idx) => (
        <mesh
          key={`idle-pkt-${station.id}`}
          ref={(el) => {
            idlePacketRefs.current[idx] = el;
          }}
          geometry={SHARED_BOX}
          position={[station.conduitPoints[1][0], 0.14, station.conduitPoints[1][1]]}
          scale={[0.22, 0.14, 0.34]}
          castShadow
        >
          <meshStandardMaterial
            color={station.glowHex}
            emissive={station.accentHex}
            emissiveIntensity={0.95}
            roughness={0.2}
          />
        </mesh>
      ))}

      {/* High-Energy Active Scenario Conduit Packets */}
      {[0, 1].map((p) => (
        <mesh
          key={`active-pkt-${p}`}
          ref={(el) => {
            activePacketRefs.current[p] = el;
          }}
          geometry={SHARED_BOX}
          scale={[0.3, 0.22, 0.44]}
          visible={false}
          castShadow
        >
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#38bdf8"
            emissiveIntensity={1.6}
            roughness={0.18}
          />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Elevated Central Command Core: "n8n & AI Orchestrator" with pulsing voxel crystal core & shockwave ring.
 */
function CentralOrchestratorCore({
  isSelected,
  onSelect,
  activeStationRef,
  scenarioElapsedRef,
  coreBubble,
  portalRef,
}: {
  isSelected: boolean;
  onSelect: (id: SelectableNodeId) => void;
  activeStationRef: React.MutableRefObject<StationId | null>;
  scenarioElapsedRef: React.MutableRefObject<number | null>;
  coreBubble?: string;
  portalRef: React.RefObject<HTMLDivElement | null>;
}) {
  const innerCrystalRef = useRef<THREE.Mesh>(null);
  const outerFrameRef = useRef<THREE.Group>(null);
  const pulseRingRef = useRef<THREE.Group>(null);
  const ringMatRef = useRef<THREE.MeshStandardMaterial>(null);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const evalState = evaluateScenario(
      activeStationRef.current,
      scenarioElapsedRef.current,
    );
    const pulse = evalState.corePulseIntensity;

    if (innerCrystalRef.current) {
      innerCrystalRef.current.rotation.y = t * (0.85 + pulse * 2.2);
      innerCrystalRef.current.rotation.x = Math.sin(t * 0.9) * 0.28 + pulse * 0.35;
      const scale = 0.72 + Math.sin(t * 3.0) * 0.05 + pulse * 0.3;
      innerCrystalRef.current.scale.setScalar(scale);
      innerCrystalRef.current.position.y = 1.68 + Math.sin(t * 2.4) * 0.08;
      const mat = innerCrystalRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.85 + Math.sin(t * 3.2) * 0.2 + pulse * 1.45;
    }

    if (outerFrameRef.current) {
      outerFrameRef.current.rotation.y = -t * (0.55 + pulse * 1.5);
      outerFrameRef.current.rotation.z = Math.cos(t * 0.8) * 0.2;
      const s = 1 + pulse * 0.22;
      outerFrameRef.current.scale.setScalar(s);
    }

    if (pulseRingRef.current && ringMatRef.current) {
      if (pulse > 0.05) {
        pulseRingRef.current.visible = true;
        const wave = (t * 1.6) % 1;
        const scale = 1.0 + wave * 1.55;
        pulseRingRef.current.scale.set(scale, 1, scale);
        ringMatRef.current.opacity = Math.max(0, (1 - wave) * 0.85 * Math.min(1, pulse * 1.3));
      } else {
        pulseRingRef.current.visible = false;
      }
    }
  });

  return (
    <group
      position={[0, 0, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect('core');
      }}
    >
      {/* Lower Elevated Command Platform Tier */}
      <mesh geometry={SHARED_BOX} position={[0, 0.14, 0]} scale={[4.6, 0.28, 4.6]} castShadow receiveShadow>
        <meshStandardMaterial color="#1e293b" roughness={0.46} metalness={0.38} />
      </mesh>
      {/* Glowing Lower Edge Trim */}
      <mesh geometry={SHARED_BOX} position={[0, 0.285, 0]} scale={[4.66, 0.045, 4.66]}>
        <meshStandardMaterial
          color="#38bdf8"
          emissive="#0284c7"
          emissiveIntensity={isSelected ? 1.0 : 0.48}
          roughness={0.25}
        />
      </mesh>

      {/* Upper Command Deck Tier */}
      <mesh geometry={SHARED_BOX} position={[0, 0.4, 0]} scale={[3.5, 0.24, 3.5]} castShadow receiveShadow>
        <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.48} />
      </mesh>

      {/* Central Pedestal Base */}
      <mesh geometry={SHARED_BOX} position={[0, 0.68, 0]} scale={[1.4, 0.34, 1.4]} castShadow receiveShadow>
        <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.52} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0, 0.87, 0]} scale={[1.05, 0.06, 1.05]}>
        <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={0.8} roughness={0.2} />
      </mesh>

      {/* 4 Architectural Corner Server Pillars */}
      {[
        [-1.35, -1.35],
        [1.35, -1.35],
        [-1.35, 1.35],
        [1.35, 1.35],
      ].map(([px, pz], idx) => (
        <group key={`pillar-${idx}`} position={[px, 0.52, pz]}>
          <mesh geometry={SHARED_BOX} position={[0, 1.15, 0]} scale={[0.42, 2.3, 0.42]} castShadow receiveShadow>
            <meshStandardMaterial color="#1e293b" roughness={0.38} metalness={0.5} />
          </mesh>
          {/* Glowing vertical telemetry LED strips on each pillar */}
          {[0.48, 0.96, 1.44, 1.92].map((ly, li) => (
            <mesh key={li} geometry={SHARED_BOX} position={[0, ly, 0]} scale={[0.46, 0.1, 0.46]}>
              <meshStandardMaterial
                color={li % 2 === 0 ? '#38bdf8' : '#818cf8'}
                emissive={li % 2 === 0 ? '#38bdf8' : '#818cf8'}
                emissiveIntensity={0.75}
                roughness={0.22}
              />
            </mesh>
          ))}
        </group>
      ))}

      {/* Overhead Architectural Bridge Frame uniting the 4 Core Pillars */}
      <mesh geometry={SHARED_BOX} position={[0, 2.9, -1.35]} scale={[3.14, 0.16, 0.24]} castShadow>
        <meshStandardMaterial color="#334155" roughness={0.38} metalness={0.48} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0, 2.9, 1.35]} scale={[3.14, 0.16, 0.24]} castShadow>
        <meshStandardMaterial color="#334155" roughness={0.38} metalness={0.48} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[-1.35, 2.9, 0]} scale={[0.24, 0.16, 2.7]} castShadow>
        <meshStandardMaterial color="#334155" roughness={0.38} metalness={0.48} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[1.35, 2.9, 0]} scale={[0.24, 0.16, 2.7]} castShadow>
        <meshStandardMaterial color="#334155" roughness={0.38} metalness={0.48} />
      </mesh>

      {/* Pulsing Levitating Voxel Energy Core */}
      <mesh
        ref={innerCrystalRef}
        geometry={SHARED_BOX}
        position={[0, 1.68, 0]}
        scale={[0.72, 0.72, 0.72]}
        castShadow
      >
        <meshStandardMaterial
          color="#7dd3fc"
          emissive="#38bdf8"
          emissiveIntensity={0.95}
          roughness={0.18}
          metalness={0.15}
        />
      </mesh>

      {/* Counter-Rotating Voxel Containment Frame around Energy Core */}
      <group ref={outerFrameRef} position={[0, 1.68, 0]}>
        {[
          [0, 0.56, 0, 1.18, 0.08, 0.08],
          [0, -0.56, 0, 1.18, 0.08, 0.08],
          [0.56, 0, 0, 0.08, 1.18, 0.08],
          [-0.56, 0, 0, 0.08, 1.18, 0.08],
          [0, 0, 0.56, 0.08, 0.08, 1.18],
          [0, 0, -0.56, 0.08, 0.08, 1.18],
        ].map(([x, y, z, sx, sy, sz], i) => (
          <mesh key={i} geometry={SHARED_BOX} position={[x, y, z]} scale={[sx, sy, sz]}>
            <meshStandardMaterial
              color="#a5b4fc"
              emissive="#6366f1"
              emissiveIntensity={0.72}
              roughness={0.25}
            />
          </mesh>
        ))}
      </group>

      {/* Expanding Square Energy Shockwave Ring (pure BoxGeometry) */}
      <group ref={pulseRingRef} position={[0, 0.55, 0]} visible={false}>
        <meshStandardMaterial
          ref={ringMatRef}
          color="#38bdf8"
          emissive="#38bdf8"
          emissiveIntensity={1.5}
          transparent
          opacity={0.7}
          depthWrite={false}
        />
        {[
          [0, 0, -1.7, 3.52, 0.07, 0.12],
          [0, 0, 1.7, 3.52, 0.07, 0.12],
          [-1.7, 0, 0, 0.12, 0.07, 3.52],
          [1.7, 0, 0, 0.12, 0.07, 3.52],
        ].map(([x, y, z, sx, sy, sz], i) => (
          <mesh key={i} geometry={SHARED_BOX} position={[x, y, z]} scale={[sx, sy, sz]}>
            <meshStandardMaterial
              color="#38bdf8"
              emissive="#38bdf8"
              emissiveIntensity={1.6}
              transparent
              opacity={0.72}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>

      {/* Clickable 3D Floating Label for Central Orchestrator Core */}
      <Html
        position={CENTRAL_CORE.labelAnchor}
        center
        portal={portalRef as React.MutableRefObject<HTMLElement>}
        zIndexRange={[16, 10]}
        style={{ pointerEvents: 'auto' }}
      >
        <button
          type="button"
          onClick={() => onSelect('core')}
          className="px-3 py-1.5 rounded-lg whitespace-nowrap text-left cursor-pointer transition-transform duration-150 hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-sky-400"
          style={{
            background: isSelected
              ? 'rgba(8, 18, 36, 0.96)'
              : 'rgba(11, 18, 34, 0.9)',
            border: `1.5px solid ${isSelected ? '#38bdf8' : 'rgba(56, 189, 248, 0.45)'}`,
            boxShadow: '0 10px 28px rgba(0,0,0,0.52)',
          }}
        >
          <div className="flex items-center gap-1.5">
            <span className="inline-block w-2 h-2 rounded-[2px] bg-sky-400 shrink-0" />
            <span className="font-display text-[11px] font-bold tracking-tight text-white leading-none">
              {CENTRAL_CORE.name}
            </span>
          </div>
          <div className="text-[10px] font-medium text-sky-300 mt-1 pl-3.5 leading-none">
            Central Command Core
          </div>
        </button>
      </Html>

      {/* Live Core Orchestration Floating Status Bubble */}
      {coreBubble && (
        <Html
          position={[0, 4.55, 0]}
          center
          portal={portalRef as React.MutableRefObject<HTMLElement>}
          zIndexRange={[35, 25]}
          style={{ pointerEvents: 'none' }}
        >
          <div className="relative flex flex-col items-center">
            <div
              className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-white whitespace-nowrap"
              style={{
                background: 'rgba(8, 16, 34, 0.96)',
                border: '1.5px solid #38bdf8',
                boxShadow: '0 10px 28px rgba(0,0,0,0.55)',
              }}
            >
              {coreBubble}
            </div>
            <div
              className="w-2 h-2 rotate-45 -mt-1"
              style={{
                background: 'rgba(8, 16, 34, 0.96)',
                borderRight: '1.5px solid #38bdf8',
                borderBottom: '1.5px solid #38bdf8',
              }}
            />
          </div>
        </Html>
      )}
    </group>
  );
}

/**
 * Low cutaway architectural walls framing North (-Z) and West (-X) edges of the 20x20 grid.
 */
function HubLowWalls() {
  const capStudsRef = useRef<THREE.InstancedMesh>(null);

  const capStudPositions = useMemo<Vec3Tuple[]>(() => {
    const pts: Vec3Tuple[] = [];
    for (let i = -9; i <= 9; i += 1) {
      pts.push([i, 2.82, -9.65]);
      if (i > -9) {
        pts.push([-9.65, 2.82, i]);
      }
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
      {/* NORTH WALL (-Z = -9.65) */}
      <mesh geometry={SHARED_BOX} position={[0, 0.45, -9.65]} scale={[19.8, 0.9, 0.48]} castShadow receiveShadow>
        <meshStandardMaterial color="#e5ecf4" roughness={0.76} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0, 0.1, -9.39]} scale={[19.4, 0.2, 0.06]}>
        <meshStandardMaterial color="#1e293b" roughness={0.45} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0, 2.52, -9.65]} scale={[19.8, 0.36, 0.48]} castShadow receiveShadow>
        <meshStandardMaterial color="#e5ecf4" roughness={0.76} />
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
          <meshStandardMaterial color="#e5ecf4" roughness={0.76} />
        </mesh>
      ))}
      <mesh geometry={SHARED_BOX} position={[0, 1.62, -9.65]} scale={[3.4, 1.48, 0.48]} castShadow receiveShadow>
        <meshStandardMaterial color="#dce4ee" roughness={0.74} />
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
              roughness={0.14}
              transparent
              opacity={0.34}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* North Wall Hub Topology Display Board */}
      <group position={[0, 1.64, -9.35]}>
        <mesh geometry={SHARED_BOX} scale={[2.8, 1.24, 0.1]} castShadow>
          <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.42} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0, 0, 0.055]} scale={[2.6, 1.06, 0.04]}>
          <meshStandardMaterial color="#0f172a" roughness={0.4} />
        </mesh>
        {/* 4 color-coded node bars + center core cyan bar */}
        {[
          { x: -0.92, color: '#10b981', h: 0.56 },
          { x: -0.46, color: '#6366f1', h: 0.72 },
          { x: 0, color: '#38bdf8', h: 0.84 },
          { x: 0.46, color: '#f59e0b', h: 0.66 },
          { x: 0.92, color: '#a855f7', h: 0.58 },
        ].map((bar, i) => (
          <mesh
            key={`tb-${i}`}
            geometry={SHARED_BOX}
            position={[bar.x, -0.42 + bar.h / 2 + 0.04, 0.09]}
            scale={[0.28, bar.h, 0.04]}
          >
            <meshStandardMaterial
              color={bar.color}
              emissive={bar.color}
              emissiveIntensity={0.42}
              roughness={0.28}
            />
          </mesh>
        ))}
      </group>

      {/* WEST WALL (-X = -9.65) */}
      <mesh geometry={SHARED_BOX} position={[-9.65, 0.45, 0]} scale={[0.48, 0.9, 19.8]} castShadow receiveShadow>
        <meshStandardMaterial color="#e5ecf4" roughness={0.76} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[-9.39, 0.1, 0]} scale={[0.06, 0.2, 19.4]}>
        <meshStandardMaterial color="#1e293b" roughness={0.45} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[-9.65, 2.52, 0]} scale={[0.48, 0.36, 19.8]} castShadow receiveShadow>
        <meshStandardMaterial color="#e5ecf4" roughness={0.76} />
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
          <meshStandardMaterial color="#e5ecf4" roughness={0.76} />
        </mesh>
      ))}
      <mesh geometry={SHARED_BOX} position={[-9.65, 1.62, 0]} scale={[0.48, 1.48, 2.8]} castShadow receiveShadow>
        <meshStandardMaterial color="#dce4ee" roughness={0.74} />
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
              roughness={0.14}
              transparent
              opacity={0.34}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* West Wall Architectural Shelf */}
      <group position={[-9.22, 1.56, 0]}>
        <mesh geometry={SHARED_BOX} position={[0, -0.22, 0]} scale={[0.42, 0.08, 2.1]} castShadow>
          <meshStandardMaterial color="#c6986b" roughness={0.54} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0, 0.28, 0]} scale={[0.42, 0.08, 2.1]} castShadow>
          <meshStandardMaterial color="#c6986b" roughness={0.54} />
        </mesh>
        {[
          { z: -0.68, h: 0.36, color: '#6366f1' },
          { z: -0.52, h: 0.38, color: '#10b981' },
          { z: -0.36, h: 0.32, color: '#f59e0b' },
          { z: 0.38, h: 0.36, color: '#a855f7' },
          { z: 0.54, h: 0.32, color: '#38bdf8' },
        ].map((book, i) => (
          <mesh
            key={`bk-${i}`}
            geometry={SHARED_BOX}
            position={[0.02, -0.18 + book.h / 2, book.z]}
            scale={[0.26, book.h, 0.12]}
            castShadow
          >
            <meshStandardMaterial color={book.color} roughness={0.42} />
          </mesh>
        ))}
      </group>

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
 * Procedural composite voxel office plant (all BoxGeometry).
 */
function VoxelPlant({
  position,
  scale = 1,
}: {
  position: Vec3Tuple;
  scale?: number;
}) {
  return (
    <group position={position} scale={scale}>
      <mesh geometry={SHARED_BOX} position={[0, 0.014, 0]} scale={[0.9, 0.012, 0.9]}>
        <meshStandardMaterial color="#0f172a" transparent opacity={0.22} depthWrite={false} roughness={1} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0, 0.28, 0]} scale={[0.68, 0.56, 0.68]} castShadow receiveShadow>
        <meshStandardMaterial color="#c97b59" roughness={0.78} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0, 0.58, 0]} scale={[0.78, 0.12, 0.78]} castShadow receiveShadow>
        <meshStandardMaterial color="#d78c6a" roughness={0.72} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0, 0.61, 0]} scale={[0.64, 0.08, 0.64]}>
        <meshStandardMaterial color="#4a3728" roughness={0.92} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0, 0.88, 0]} scale={[0.16, 0.52, 0.16]} castShadow>
        <meshStandardMaterial color="#5c4033" roughness={0.85} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0, 1.18, 0]} scale={[0.64, 0.44, 0.64]} castShadow receiveShadow>
        <meshStandardMaterial color="#15803d" roughness={0.62} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0.24, 1.38, 0.16]} scale={[0.42, 0.36, 0.42]} castShadow receiveShadow>
        <meshStandardMaterial color="#16a34a" roughness={0.58} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[-0.22, 1.44, -0.14]} scale={[0.44, 0.38, 0.44]} castShadow receiveShadow>
        <meshStandardMaterial color="#22c55e" roughness={0.55} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0.04, 1.66, 0.02]} scale={[0.36, 0.32, 0.36]} castShadow receiveShadow>
        <meshStandardMaterial color="#4ade80" roughness={0.52} />
      </mesh>
    </group>
  );
}

/**
 * Station-specific procedural voxel hardware representing each real AI product's stack.
 */
function StationArchitectureProps({
  station,
  isActive,
}: {
  station: HubStationConfig;
  isActive: boolean;
}) {
  if (station.id === 'nunca-cierro') {
    // 24/7 Comms Pylon + Redis Cache Tower
    return (
      <group position={[-8.25, 0.04, 6.8]}>
        <mesh geometry={SHARED_BOX} position={[0, 0.72, 0]} scale={[0.56, 1.44, 0.56]} castShadow receiveShadow>
          <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.42} />
        </mesh>
        {/* Redis cache red/emerald stacked memory bands */}
        {[0.36, 0.72, 1.08].map((y, i) => (
          <mesh key={i} geometry={SHARED_BOX} position={[0, y, 0.3]} scale={[0.38, 0.14, 0.06]}>
            <meshStandardMaterial
              color={i === 1 ? '#f43f5e' : '#10b981'}
              emissive={i === 1 ? '#f43f5e' : '#10b981'}
              emissiveIntensity={isActive ? 1.15 : 0.45}
              roughness={0.25}
            />
          </mesh>
        ))}
        {/* Top 24/7 Always-On Beacon */}
        <mesh geometry={SHARED_BOX} position={[0, 1.56, 0]} scale={[0.62, 0.24, 0.62]} castShadow>
          <meshStandardMaterial
            color="#10b981"
            emissive="#10b981"
            emissiveIntensity={isActive ? 1.2 : 0.52}
            roughness={0.22}
          />
        </mesh>
      </group>
    );
  }

  if (station.id === 'matcher') {
    // Qdrant Vector Matrix & PostgreSQL Partition Tower behind Matcher desk
    const colors = ['#6366f1', '#818cf8', '#38bdf8', '#a5b4fc'];
    return (
      <group position={[-6.2, 0.04, -8.45]}>
        <mesh geometry={SHARED_BOX} position={[0, 1.15, 0]} scale={[2.5, 2.3, 0.6]} castShadow receiveShadow>
          <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.4} />
        </mesh>
        {[0.42, 0.94, 1.46, 1.94].map((y, row) =>
          [-0.82, -0.28, 0.28, 0.82].map((x, col) => {
            const c = colors[(row + col) % colors.length];
            return (
              <mesh
                key={`${row}-${col}`}
                geometry={SHARED_BOX}
                position={[x, y, 0.28]}
                scale={[0.36, 0.3, 0.22]}
                castShadow
              >
                <meshStandardMaterial
                  color={c}
                  emissive={c}
                  emissiveIntensity={isActive ? 1.0 : 0.28}
                  roughness={0.28}
                />
              </mesh>
            );
          }),
        )}
      </group>
    );
  }

  if (station.id === 'sia') {
    // FAISS Document Archive & Commercial RAG Server Twin Towers
    return (
      <group position={[6.2, 0.04, -8.45]}>
        {[-0.7, 0.7].map((xOff, idx) => (
          <group key={idx} position={[xOff, 0, 0]}>
            <mesh geometry={SHARED_BOX} position={[0, 1.2, 0]} scale={[1.12, 2.4, 0.68]} castShadow receiveShadow>
              <meshStandardMaterial color="#182030" roughness={0.42} metalness={0.5} />
            </mesh>
            <mesh geometry={SHARED_BOX} position={[0, 2.44, 0]} scale={[1.16, 0.09, 0.72]}>
              <meshStandardMaterial color="#f59e0b" roughness={0.3} />
            </mesh>
            {[0.44, 0.88, 1.32, 1.76, 2.14].map((by, bi) => (
              <group key={bi} position={[0, by, 0.35]}>
                <mesh geometry={SHARED_BOX} scale={[0.9, 0.24, 0.04]}>
                  <meshStandardMaterial color="#273247" roughness={0.5} />
                </mesh>
                <mesh geometry={SHARED_BOX} position={[-0.28, 0, 0.03]} scale={[0.16, 0.09, 0.04]}>
                  <meshStandardMaterial
                    color={bi % 2 === 0 ? '#f59e0b' : '#38bdf8'}
                    emissive={bi % 2 === 0 ? '#f59e0b' : '#38bdf8'}
                    emissiveIntensity={isActive ? 1.3 : 0.45}
                    roughness={0.2}
                  />
                </mesh>
                <mesh geometry={SHARED_BOX} position={[0.16, 0, 0.03]} scale={[0.42, 0.07, 0.03]}>
                  <meshStandardMaterial
                    color="#fbbf24"
                    emissive="#f59e0b"
                    emissiveIntensity={isActive ? 0.9 : 0.24}
                    roughness={0.25}
                  />
                </mesh>
              </group>
            ))}
          </group>
        ))}
      </group>
    );
  }

  // AI Engineering Lab: Interactive R&D Kiosk with Attention-Head Matrix Monolith facing camera
  const matrixColors = ['#a855f7', '#c084fc', '#38bdf8', '#f472b6'];
  return (
    <group position={[7.45, 0.04, 4.15]} rotation={[0, 0.36, 0]}>
      <mesh geometry={SHARED_BOX} position={[0, 0.01, 0]} scale={[2.1, 0.012, 0.48]}>
        <meshStandardMaterial color="#0f172a" transparent opacity={0.24} depthWrite={false} roughness={1} />
      </mesh>
      {/* Twin Portal Kiosk Pillars */}
      <mesh geometry={SHARED_BOX} position={[-0.86, 0.96, 0]} scale={[0.14, 1.92, 0.16]} castShadow>
        <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.5} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0.86, 0.96, 0]} scale={[0.14, 1.92, 0.16]} castShadow>
        <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.5} />
      </mesh>
      {/* Glowing Top Arch Header */}
      <mesh geometry={SHARED_BOX} position={[0, 1.98, 0]} scale={[1.96, 0.14, 0.22]} castShadow>
        <meshStandardMaterial
          color="#a855f7"
          emissive="#a855f7"
          emissiveIntensity={isActive ? 1.1 : 0.45}
          roughness={0.26}
        />
      </mesh>
      {/* Interactive Attention-Matrix Screen Panel */}
      <mesh geometry={SHARED_BOX} position={[0, 1.24, 0]} scale={[1.64, 1.18, 0.12]} castShadow receiveShadow>
        <meshStandardMaterial color="#0f172a" roughness={0.32} metalness={0.45} />
      </mesh>
      {/* 4x3 Token Attention Heatmap Voxel Cells */}
      {[-0.51, -0.17, 0.17, 0.51].map((cx, ci) =>
        [1.54, 1.24, 0.94].map((cy, ri) => {
          const intense = (ci + ri) % 3 === 0;
          const color = matrixColors[(ci + ri) % matrixColors.length];
          return (
            <mesh
              key={`${ci}-${ri}`}
              geometry={SHARED_BOX}
              position={[cx, cy, 0.085]}
              scale={[0.26, 0.2, 0.04]}
            >
              <meshStandardMaterial
                color={color}
                emissive={color}
                emissiveIntensity={intense ? (isActive ? 1.3 : 0.72) : 0.22}
                roughness={0.25}
              />
            </mesh>
          );
        }),
      )}
    </group>
  );
}

/**
 * Corner Hub Station (desk + chair + dual monitors + specialty stack hardware + clickable <Html> label).
 */
function HubStation({
  station,
  isSelected,
  isActive,
  onSelect,
  portalRef,
}: {
  station: HubStationConfig;
  isSelected: boolean;
  isActive: boolean;
  onSelect: (id: SelectableNodeId) => void;
  portalRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <group>
      {/* Interactive Workstation Desk */}
      <group
        position={[station.deskPosition[0], 0.04, station.deskPosition[2]]}
        rotation={[0, station.deskRotationY, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(station.id);
        }}
      >
        {/* Grounding shadow plate */}
        <mesh geometry={SHARED_BOX} position={[0, 0.008, 0]} scale={[2.76, 0.01, 1.26]}>
          <meshStandardMaterial color="#0f172a" transparent opacity={0.2} depthWrite={false} roughness={1} />
        </mesh>

        {/* Desk Legs */}
        {[
          [-1.2, 0.38, -0.45],
          [1.2, 0.38, -0.45],
          [-1.2, 0.38, 0.45],
          [1.2, 0.38, 0.45],
        ].map((legPos, i) => (
          <mesh
            key={i}
            geometry={SHARED_BOX}
            position={legPos as Vec3Tuple}
            scale={[0.12, 0.76, 0.12]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#1e293b" roughness={0.38} metalness={0.52} />
          </mesh>
        ))}

        {/* Modesty Panel & Accent Trim */}
        <mesh geometry={SHARED_BOX} position={[0, 0.48, -0.45]} scale={[2.32, 0.42, 0.08]} castShadow receiveShadow>
          <meshStandardMaterial color="#334155" roughness={0.54} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0, 0.68, 0.55]} scale={[2.6, 0.08, 0.06]} castShadow>
          <meshStandardMaterial
            color={station.accentHex}
            emissive={station.accentHex}
            emissiveIntensity={isActive || isSelected ? 0.75 : 0.16}
            roughness={0.3}
          />
        </mesh>

        {/* Oak Desktop Slab */}
        <mesh geometry={SHARED_BOX} position={[0, 0.8, 0]} scale={[2.66, 0.12, 1.14]} castShadow receiveShadow>
          <meshStandardMaterial color="#e5c8a3" roughness={0.56} metalness={0.04} />
        </mesh>

        {/* Dual Voxel Monitors */}
        {[-0.48, 0.48].map((mx, idx) => (
          <group key={idx} position={[mx, 0.86, -0.24]} rotation={[0, idx === 0 ? 0.14 : -0.14, 0]}>
            <mesh geometry={SHARED_BOX} position={[0, 0.03, 0]} scale={[0.34, 0.05, 0.24]} castShadow>
              <meshStandardMaterial color="#0f172a" roughness={0.3} metalness={0.5} />
            </mesh>
            <mesh geometry={SHARED_BOX} position={[0, 0.18, -0.04]} scale={[0.09, 0.28, 0.08]} castShadow>
              <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.5} />
            </mesh>
            <mesh geometry={SHARED_BOX} position={[0, 0.44, 0.01]} scale={[0.8, 0.5, 0.08]} castShadow>
              <meshStandardMaterial color="#0f172a" roughness={0.26} metalness={0.45} />
            </mesh>
            <mesh geometry={SHARED_BOX} position={[0, 0.44, 0.055]} scale={[0.7, 0.4, 0.02]}>
              <meshStandardMaterial
                color={station.accentHex}
                emissive={station.accentHex}
                emissiveIntensity={isActive ? 1.05 : 0.45}
                roughness={0.18}
              />
            </mesh>
            <mesh geometry={SHARED_BOX} position={[-0.12, 0.48, 0.07]} scale={[0.32, 0.06, 0.015]}>
              <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.45} roughness={0.2} />
            </mesh>
            <mesh geometry={SHARED_BOX} position={[0.05, 0.38, 0.07]} scale={[0.42, 0.05, 0.015]}>
              <meshStandardMaterial color="#e2e8f0" emissive="#e2e8f0" emissiveIntensity={0.35} roughness={0.2} />
            </mesh>
          </group>
        ))}

        {/* Keyboard, Mouse & Accent Mug */}
        <mesh geometry={SHARED_BOX} position={[-0.08, 0.88, 0.22]} scale={[0.78, 0.04, 0.26]} castShadow>
          <meshStandardMaterial color="#1e293b" roughness={0.42} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0.54, 0.88, 0.22]} scale={[0.14, 0.04, 0.2]} castShadow>
          <meshStandardMaterial color="#334155" roughness={0.35} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[1.0, 0.95, 0.24]} scale={[0.16, 0.18, 0.16]} castShadow>
          <meshStandardMaterial color={station.accentHex} roughness={0.28} />
        </mesh>

        {/* Drawer Pedestal */}
        <mesh geometry={SHARED_BOX} position={[0.94, 0.36, 0]} scale={[0.58, 0.68, 0.86]} castShadow receiveShadow>
          <meshStandardMaterial color="#f1f5f9" roughness={0.62} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0.94, 0.52, 0.44]} scale={[0.24, 0.05, 0.04]}>
          <meshStandardMaterial color={station.accentHex} roughness={0.3} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0.94, 0.24, 0.44]} scale={[0.24, 0.05, 0.04]}>
          <meshStandardMaterial color={station.accentHex} roughness={0.3} />
        </mesh>

        {/* Ergonomic Voxel Office Chair */}
        <group position={[-0.12, 0, 0.82]}>
          <mesh geometry={SHARED_BOX} position={[0, 0.01, 0]} scale={[0.62, 0.01, 0.62]}>
            <meshStandardMaterial color="#0f172a" transparent opacity={0.22} depthWrite={false} roughness={1} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0.06, 0]} scale={[0.52, 0.06, 0.1]} castShadow>
            <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.5} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0.06, 0]} scale={[0.1, 0.06, 0.52]} castShadow>
            <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.5} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0.24, 0]} scale={[0.1, 0.32, 0.1]} castShadow>
            <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.5} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0.43, 0]} scale={[0.54, 0.1, 0.52]} castShadow receiveShadow>
            <meshStandardMaterial color="#1e293b" roughness={0.62} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0.74, 0.22]} scale={[0.52, 0.54, 0.1]} castShadow receiveShadow>
            <meshStandardMaterial color={station.accentHex} roughness={0.42} />
          </mesh>
        </group>
      </group>

      {/* Station-Specific Real Stack Architecture */}
      <StationArchitectureProps station={station} isActive={isActive} />

      {/* Clickable Floating Station Label (<Html> from drei via stable portal) */}
      <Html
        position={station.labelAnchor}
        center
        portal={portalRef as React.MutableRefObject<HTMLElement>}
        zIndexRange={[14, 4]}
        style={{ pointerEvents: 'auto' }}
      >
        <button
          type="button"
          onClick={() => onSelect(station.id)}
          className="px-2.5 py-1.5 rounded-lg whitespace-nowrap text-left cursor-pointer transition-transform duration-150 hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-emerald-400"
          style={{
            background:
              isActive || isSelected
                ? 'rgba(10, 16, 30, 0.96)'
                : 'rgba(13, 20, 36, 0.89)',
            border: `1.5px solid ${isActive || isSelected ? station.accentHex : 'rgba(255,255,255,0.16)'}`,
            boxShadow: '0 8px 24px rgba(0,0,0,0.48)',
          }}
        >
          <div className="flex items-center gap-1.5">
            <span
              className="inline-block w-2 h-2 rounded-[2px] shrink-0"
              style={{ backgroundColor: station.accentHex }}
            />
            <span className="font-display text-[11px] font-bold tracking-tight text-white leading-none">
              {station.name}
            </span>
          </div>
          <div className="text-[10px] font-medium text-slate-300 mt-1 pl-3.5 leading-none">
            {station.stackBadgeText}
          </div>
        </button>
      </Html>
    </group>
  );
}

/**
 * Articulated Voxel Agent Avatar (BoxGeometry only).
 * Autonomously types at desk during idle mode, and walks to Central Core when its scenario triggers.
 */
function HubVoxelAgent({
  station,
  activeStationRef,
  scenarioElapsedRef,
  bubbleText,
  isActive,
  onSelect,
  portalRef,
}: {
  station: HubStationConfig;
  activeStationRef: React.MutableRefObject<StationId | null>;
  scenarioElapsedRef: React.MutableRefObject<number | null>;
  bubbleText?: string;
  isActive: boolean;
  onSelect: (id: SelectableNodeId) => void;
  portalRef: React.RefObject<HTMLDivElement | null>;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const bounceRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const packetRef = useRef<THREE.Mesh>(null);

  const yawRef = useRef(station.avatarHomeYaw);
  const walkCycleRef = useRef(0);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.08);
    const t = state.clock.elapsedTime;
    const root = rootRef.current;
    if (!root) return;

    const evalState = evaluateScenario(
      activeStationRef.current,
      scenarioElapsedRef.current,
    );
    const isThisAgentActive = evalState.stationId === station.id;

    let targetPos: Vec2Tuple = station.avatarHome;
    let targetYaw = station.avatarHomeYaw;
    let walking = false;
    let carrying = false;

    if (isThisAgentActive && evalState.agentPos) {
      targetPos = evalState.agentPos;
      targetYaw = evalState.agentYaw;
      walking = evalState.agentIsWalking;
      carrying = evalState.carryingPacket;
    }

    root.position.x = targetPos[0];
    root.position.z = targetPos[1];
    yawRef.current = shortestAngleLerp(
      yawRef.current,
      targetYaw,
      1 - Math.exp(-10 * dt),
    );
    root.rotation.y = yawRef.current;

    if (packetRef.current) {
      packetRef.current.visible = carrying;
      if (carrying) {
        packetRef.current.rotation.y = t * 2.6;
        packetRef.current.position.y = 0.96 + Math.sin(t * 5.2) * 0.04;
      }
    }

    if (walking) {
      walkCycleRef.current += dt * 11.5;
      const swing = Math.sin(walkCycleRef.current) * 0.62;
      if (leftLegRef.current) leftLegRef.current.rotation.x = swing;
      if (rightLegRef.current) rightLegRef.current.rotation.x = -swing;

      if (carrying) {
        if (leftArmRef.current) leftArmRef.current.rotation.x = -0.84 + swing * 0.14;
        if (rightArmRef.current) rightArmRef.current.rotation.x = -0.84 - swing * 0.14;
      } else {
        if (leftArmRef.current) leftArmRef.current.rotation.x = -swing * 0.7;
        if (rightArmRef.current) rightArmRef.current.rotation.x = swing * 0.7;
      }
      if (bounceRef.current) {
        bounceRef.current.position.y = Math.abs(Math.sin(walkCycleRef.current)) * 0.075;
      }
      if (headRef.current) {
        headRef.current.rotation.y = Math.sin(walkCycleRef.current * 0.5) * 0.08;
      }
    } else {
      const relax = 1 - Math.exp(-10 * dt);
      if (leftLegRef.current) leftLegRef.current.rotation.x *= 1 - relax;
      if (rightLegRef.current) rightLegRef.current.rotation.x *= 1 - relax;

      // Autonomous Idle Mode: subtle rhythmic typing / console interaction
      const phaseOffset = station.avatarHome[0] * 0.7 + station.avatarHome[1] * 0.4;
      const typingLeft = -0.45 + Math.sin(t * 7.2 + phaseOffset) * 0.12;
      const typingRight = -0.45 + Math.cos(t * 7.8 + phaseOffset) * 0.12;

      const leftGoal = carrying ? -0.8 : typingLeft;
      const rightGoal = carrying ? -0.8 : typingRight;

      if (leftArmRef.current) {
        leftArmRef.current.rotation.x += (leftGoal - leftArmRef.current.rotation.x) * relax;
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.x += (rightGoal - rightArmRef.current.rotation.x) * relax;
      }
      if (bounceRef.current) {
        bounceRef.current.position.y = isActive
          ? Math.abs(Math.sin(t * 4.4)) * 0.04
          : Math.max(0, Math.sin(t * 2.2 + phaseOffset) * 0.015);
      }
      if (headRef.current) {
        headRef.current.rotation.y = Math.sin(t * 1.4 + phaseOffset) * 0.16;
      }
    }
  });

  const { avatar } = station;

  return (
    <group
      ref={rootRef}
      position={[station.avatarHome[0], 0.04, station.avatarHome[1]]}
      rotation={[0, station.avatarHomeYaw, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(station.id);
      }}
    >
      {/* Grounding Shadow Plate */}
      <mesh geometry={SHARED_BOX} position={[0, 0.012, 0]} scale={[0.72, 0.012, 0.56]}>
        <meshStandardMaterial color="#0f172a" transparent opacity={0.28} depthWrite={false} roughness={1} />
      </mesh>

      {/* Active Ring Pad under Feet */}
      {isActive && (
        <mesh geometry={SHARED_BOX} position={[0, 0.018, 0]} scale={[0.94, 0.016, 0.94]}>
          <meshStandardMaterial
            color={station.accentHex}
            emissive={station.accentHex}
            emissiveIntensity={0.7}
            transparent
            opacity={0.48}
            depthWrite={false}
          />
        </mesh>
      )}

      <group ref={bounceRef}>
        {/* Left Leg */}
        <group ref={leftLegRef} position={[-0.13, 0.52, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, -0.22, 0]} scale={[0.2, 0.42, 0.22]} castShadow>
            <meshStandardMaterial color={avatar.pantsColor} roughness={0.65} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.46, 0.03]} scale={[0.21, 0.12, 0.28]} castShadow>
            <meshStandardMaterial color={avatar.shoeColor} roughness={0.45} />
          </mesh>
        </group>

        {/* Right Leg */}
        <group ref={rightLegRef} position={[0.13, 0.52, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, -0.22, 0]} scale={[0.2, 0.42, 0.22]} castShadow>
            <meshStandardMaterial color={avatar.pantsColor} roughness={0.65} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.46, 0.03]} scale={[0.21, 0.12, 0.28]} castShadow>
            <meshStandardMaterial color={avatar.shoeColor} roughness={0.45} />
          </mesh>
        </group>

        {/* Torso */}
        <mesh geometry={SHARED_BOX} position={[0, 0.82, 0]} scale={[0.52, 0.56, 0.28]} castShadow receiveShadow>
          <meshStandardMaterial color={avatar.jacketColor} roughness={0.44} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0, 0.92, 0.145]} scale={[0.14, 0.3, 0.03]}>
          <meshStandardMaterial color={avatar.accentColor} roughness={0.4} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0.15, 0.88, 0.15]} scale={[0.1, 0.12, 0.02]}>
          <meshStandardMaterial color="#f8fafc" roughness={0.3} />
        </mesh>

        {/* Left Arm */}
        <group ref={leftArmRef} position={[-0.35, 1.02, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, -0.18, 0]} scale={[0.16, 0.4, 0.18]} castShadow>
            <meshStandardMaterial color={avatar.jacketColor} roughness={0.46} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.42, 0]} scale={[0.14, 0.12, 0.14]} castShadow>
            <meshStandardMaterial color={avatar.skinColor} roughness={0.62} />
          </mesh>
        </group>

        {/* Right Arm */}
        <group ref={rightArmRef} position={[0.35, 1.02, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, -0.18, 0]} scale={[0.16, 0.4, 0.18]} castShadow>
            <meshStandardMaterial color={avatar.jacketColor} roughness={0.46} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.42, 0]} scale={[0.14, 0.12, 0.14]} castShadow>
            <meshStandardMaterial color={avatar.skinColor} roughness={0.62} />
          </mesh>
        </group>

        {/* Glowing Voxel Data Payload Carried to Core */}
        <mesh
          ref={packetRef}
          geometry={SHARED_BOX}
          position={[0, 0.96, 0.44]}
          scale={[0.26, 0.26, 0.26]}
          visible={false}
          castShadow
        >
          <meshStandardMaterial
            color={station.glowHex}
            emissive={station.accentHex}
            emissiveIntensity={1.15}
            roughness={0.2}
          />
        </mesh>

        {/* Head */}
        <group ref={headRef} position={[0, 1.14, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, 0.02, 0]} scale={[0.16, 0.1, 0.16]}>
            <meshStandardMaterial color={avatar.skinColor} roughness={0.62} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0.25, 0]} scale={[0.42, 0.42, 0.42]} castShadow receiveShadow>
            <meshStandardMaterial color={avatar.skinColor} roughness={0.6} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[-0.09, 0.27, 0.215]} scale={[0.06, 0.07, 0.02]}>
            <meshStandardMaterial color="#0f172a" roughness={0.25} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0.09, 0.27, 0.215]} scale={[0.06, 0.07, 0.02]}>
            <meshStandardMaterial color="#0f172a" roughness={0.25} />
          </mesh>

          <mesh geometry={SHARED_BOX} position={[0, 0.48, -0.01]} scale={[0.46, 0.14, 0.46]} castShadow>
            <meshStandardMaterial color={avatar.hairColor} roughness={0.72} />
          </mesh>
          {avatar.hairStyle === 'bob' && (
            <>
              <mesh geometry={SHARED_BOX} position={[-0.22, 0.28, -0.04]} scale={[0.08, 0.34, 0.36]} castShadow>
                <meshStandardMaterial color={avatar.hairColor} roughness={0.72} />
              </mesh>
              <mesh geometry={SHARED_BOX} position={[0.22, 0.28, -0.04]} scale={[0.08, 0.34, 0.36]} castShadow>
                <meshStandardMaterial color={avatar.hairColor} roughness={0.72} />
              </mesh>
              <mesh geometry={SHARED_BOX} position={[0, 0.28, -0.22]} scale={[0.46, 0.34, 0.08]} castShadow>
                <meshStandardMaterial color={avatar.hairColor} roughness={0.72} />
              </mesh>
            </>
          )}
          {avatar.hairStyle === 'parted' && (
            <mesh geometry={SHARED_BOX} position={[0.08, 0.54, 0.04]} scale={[0.3, 0.08, 0.36]} castShadow>
              <meshStandardMaterial color={avatar.hairColor} roughness={0.72} />
            </mesh>
          )}
          {avatar.hairStyle === 'tall' && (
            <mesh geometry={SHARED_BOX} position={[0, 0.57, 0.02]} scale={[0.36, 0.12, 0.36]} castShadow>
              <meshStandardMaterial color={avatar.hairColor} roughness={0.72} />
            </mesh>
          )}

          {avatar.hasGlasses && (
            <group position={[0, 0.27, 0.225]}>
              <mesh geometry={SHARED_BOX} position={[-0.09, 0, 0]} scale={[0.13, 0.1, 0.03]}>
                <meshStandardMaterial color="#1e293b" roughness={0.28} metalness={0.4} />
              </mesh>
              <mesh geometry={SHARED_BOX} position={[0.09, 0, 0]} scale={[0.13, 0.1, 0.03]}>
                <meshStandardMaterial color="#1e293b" roughness={0.28} metalness={0.4} />
              </mesh>
              <mesh geometry={SHARED_BOX} position={[0, 0.01, 0]} scale={[0.07, 0.03, 0.03]}>
                <meshStandardMaterial color="#1e293b" roughness={0.28} metalness={0.4} />
              </mesh>
            </group>
          )}

          {avatar.hasHeadset && (
            <group>
              <mesh geometry={SHARED_BOX} position={[0.24, 0.28, 0]} scale={[0.06, 0.16, 0.14]}>
                <meshStandardMaterial color="#0f172a" roughness={0.3} metalness={0.5} />
              </mesh>
              <mesh geometry={SHARED_BOX} position={[0.2, 0.2, 0.14]} scale={[0.04, 0.04, 0.22]}>
                <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={0.65} />
              </mesh>
            </group>
          )}
        </group>
      </group>

      {/* Live Scenario Status Bubble above Agent */}
      {bubbleText && (
        <Html
          position={[0, 2.2, 0]}
          center
          portal={portalRef as React.MutableRefObject<HTMLElement>}
          zIndexRange={[32, 22]}
          style={{ pointerEvents: 'none' }}
        >
          <div className="relative flex flex-col items-center">
            <div
              className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-white whitespace-nowrap"
              style={{
                background: 'rgba(10, 15, 28, 0.96)',
                border: `1.5px solid ${station.accentHex}`,
                boxShadow: '0 10px 26px rgba(0,0,0,0.52)',
              }}
            >
              {bubbleText}
            </div>
            <div
              className="w-2 h-2 rotate-45 -mt-1"
              style={{
                background: 'rgba(10, 15, 28, 0.96)',
                borderRight: `1.5px solid ${station.accentHex}`,
                borderBottom: `1.5px solid ${station.accentHex}`,
              }}
            />
          </div>
        </Html>
      )}
    </group>
  );
}

/**
 * Constrained OrbitControls, smooth camera focus gliding, scenario clock, and software-WebGL pacing.
 */
function HubSceneController({
  cameraPreset,
  cameraRequestNonce,
  customCameraTarget,
  isScenarioRunning,
  onAdvanceScenario,
  isSoftwareGl,
}: {
  cameraPreset: CameraPresetId;
  cameraRequestNonce: number;
  customCameraTarget: { position: Vec3Tuple; target: Vec3Tuple } | null;
  isScenarioRunning: boolean;
  onAdvanceScenario: (deltaSeconds: number) => void;
  isSoftwareGl: boolean;
}) {
  const { camera, gl, invalidate } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const isTransitioningRef = useRef(false);
  const desiredPosRef = useRef<Vec3Tuple>(CAMERA_PRESETS.overview.position);
  const desiredTargetRef = useRef<Vec3Tuple>(CAMERA_PRESETS.overview.target);
  const lastSwTickRef = useRef<number>(performance.now());
  const onAdvanceRef = useRef(onAdvanceScenario);
  onAdvanceRef.current = onAdvanceScenario;

  useEffect(() => {
    if (customCameraTarget) {
      desiredPosRef.current = customCameraTarget.position;
      desiredTargetRef.current = customCameraTarget.target;
    } else {
      const preset = CAMERA_PRESETS[cameraPreset];
      desiredPosRef.current = preset.position;
      desiredTargetRef.current = preset.target;
    }
    isTransitioningRef.current = true;
    lastSwTickRef.current = performance.now();
    invalidate();
  }, [cameraPreset, cameraRequestNonce, customCameraTarget, invalidate]);

  // Software-WebGL afterDraw-paced loop only when transitioning camera or running a live scenario
  useEffect(() => {
    if (!isSoftwareGl) return;
    invalidate();

    let cancelled = false;
    let timerId = 0;

    const scheduleNext = () => {
      if (cancelled) return;
      if (!isScenarioRunning && !isTransitioningRef.current) return;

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
            const dt = Math.min((now - lastSwTickRef.current) / 1000, 0.65);
            lastSwTickRef.current = now;
            if (isScenarioRunning) {
              onAdvanceRef.current(dt);
            }
            invalidate();
            scheduleNext();
          }, 80);
        }
      };

      timerId = window.setTimeout(poll, 8);
    };

    if (isScenarioRunning || isTransitioningRef.current) {
      lastSwTickRef.current = performance.now();
      scheduleNext();
    }

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [
    isSoftwareGl,
    isScenarioRunning,
    cameraPreset,
    cameraRequestNonce,
    customCameraTarget,
    gl,
    invalidate,
  ]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);

    if (!isSoftwareGl && isScenarioRunning) {
      onAdvanceRef.current(dt);
    }

    const controls = controlsRef.current;
    if (!controls) return;

    if (isTransitioningRef.current) {
      const [px, py, pz] = desiredPosRef.current;
      const [tx, ty, tz] = desiredTargetRef.current;
      _camTargetPos.set(px, py, pz);
      _camTargetLook.set(tx, ty, tz);

      const lambda = isSoftwareGl ? 10 : 5.2;
      const stepDt = isSoftwareGl ? 0.12 : dt;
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
    if (camera.position.y < 1.2) {
      camera.position.y = 1.2;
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
      minDistance={8.5}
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

const HUB_PLANTS: Array<{ pos: Vec3Tuple; scale: number }> = [
  { pos: [-8.7, 0.04, -8.7], scale: 1.08 },
  { pos: [0.0, 0.04, -8.75], scale: 0.96 },
  { pos: [8.75, 0.04, -8.7], scale: 1.04 },
  { pos: [-8.75, 0.04, 0.0], scale: 0.98 },
  { pos: [-8.75, 0.04, 8.75], scale: 1.0 },
  { pos: [8.75, 0.04, 8.75], scale: 1.04 },
];

export const OperationsHubScene: React.FC<OperationsHubSceneProps> = ({
  cameraPreset,
  cameraRequestNonce,
  customCameraTarget,
  selectedNode,
  onSelectNode,
  activeStationRef,
  scenarioElapsedRef,
  scenarioEval,
  isScenarioRunning,
  onAdvanceScenario,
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
      <div className="w-full h-full flex items-center justify-center bg-[#0d1220] text-slate-200 p-8">
        <div className="glass-panel rounded-2xl p-6 max-w-md text-center">
          <h2 className="font-display text-lg font-bold text-white">
            3D Command Hub Paused
          </h2>
          <p className="text-sm text-slate-300 mt-2">
            WebGL context was interrupted. Restore to continue inspecting NIVAL // AI Operations Hub.
          </p>
          <button
            type="button"
            onClick={() => setContextLost(false)}
            className="mt-4 px-4 py-2 rounded-lg bg-sky-400 text-slate-950 font-semibold text-sm hover:bg-sky-300 transition-colors"
          >
            Restore 3D Hub
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="w-full h-full relative"
      data-testid="hub-3d-viewport"
      data-software-gl={isSoftwareGl ? 'true' : 'false'}
    >
      {/* Dedicated stable portal container for clickable 3D <Html> labels & bubbles */}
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
            toneMappingExposure: 1.0,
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
          <color attach="background" args={['#0d1322']} />
          <fog attach="fog" args={['#0d1322', 42, 88]} />

          <StudioEnvironment />

          {/* Balanced studio lighting with soft ambient fill + warm key + cool rim */}
          <hemisphereLight args={['#dbeafe', '#334155', 0.78]} />
          <directionalLight
            position={[18, 26, 16]}
            intensity={1.42}
            color="#fff7ed"
            castShadow={!isSoftwareGl}
            shadow-mapSize-width={2048}
            shadow-mapSize-height={2048}
            shadow-camera-near={4}
            shadow-camera-far={68}
            shadow-camera-left={-15}
            shadow-camera-right={15}
            shadow-camera-top={15}
            shadow-camera-bottom={-15}
            shadow-bias={-0.0004}
            shadow-normalBias={0.025}
          />
          <directionalLight
            position={[-16, 13, -14]}
            intensity={0.55}
            color="#93c5fd"
          />

          {/* 20x20 Hub Floor Baseplate & Color-Coded Corner Mats */}
          <HubFloorPlatform
            selectedNode={selectedNode}
            activeStationId={scenarioEval.stationId}
          />

          {/* Glowing Hub & Spoke Floor Conduits + Ambient & Active Packets */}
          <ConduitNetwork
            activeStationRef={activeStationRef}
            scenarioElapsedRef={scenarioElapsedRef}
            activeStationId={scenarioEval.stationId}
          />

          {/* Central Elevated Orchestrator Core */}
          <CentralOrchestratorCore
            isSelected={selectedNode === 'core'}
            onSelect={onSelectNode}
            activeStationRef={activeStationRef}
            scenarioElapsedRef={scenarioElapsedRef}
            coreBubble={scenarioEval.coreBubble}
            portalRef={portalRef}
          />

          {/* Low Cutaway Architectural Perimeter Walls */}
          <HubLowWalls />

          {/* 4 Corner AI Ecosystem Stations */}
          {HUB_STATIONS.map((station) => (
            <HubStation
              key={station.id}
              station={station}
              isSelected={selectedNode === station.id}
              isActive={scenarioEval.stationId === station.id && (isScenarioRunning || scenarioEval.isComplete)}
              onSelect={onSelectNode}
              portalRef={portalRef}
            />
          ))}

          {/* 4 Articulated Voxel Character Agents */}
          {HUB_STATIONS.map((station) => (
            <HubVoxelAgent
              key={`agent-${station.id}`}
              station={station}
              activeStationRef={activeStationRef}
              scenarioElapsedRef={scenarioElapsedRef}
              bubbleText={
                scenarioEval.stationId === station.id
                  ? scenarioEval.stationBubble
                  : undefined
              }
              isActive={scenarioEval.stationId === station.id && (isScenarioRunning || scenarioEval.isComplete)}
              onSelect={onSelectNode}
              portalRef={portalRef}
            />
          ))}

          {/* Procedural Voxel Plants */}
          {HUB_PLANTS.map((plant, idx) => (
            <VoxelPlant key={`plant-${idx}`} position={plant.pos} scale={plant.scale} />
          ))}

          {/* Constrained OrbitControls & Smooth Camera Gliding */}
          <HubSceneController
            cameraPreset={cameraPreset}
            cameraRequestNonce={cameraRequestNonce}
            customCameraTarget={customCameraTarget}
            isScenarioRunning={isScenarioRunning}
            onAdvanceScenario={onAdvanceScenario}
            isSoftwareGl={isSoftwareGl}
          />
        </Canvas>
      )}
    </div>
  );
};
