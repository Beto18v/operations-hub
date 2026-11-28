import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type {
  AgentId,
  CameraPresetId,
  FlowEvaluation,
  Vec3Tuple,
  WorkstationConfig,
} from '../types/agents';
import {
  CAMERA_PRESETS,
  OFFICE_GRID_SIZE,
  WORKSTATIONS,
  evaluateFlow,
} from '../utils/flowMachine';

interface OfficeSceneProps {
  cameraPreset: CameraPresetId;
  cameraRequestNonce: number;
  customFocusTarget: { position: Vec3Tuple; target: Vec3Tuple } | null;
  selectedStation: AgentId | null;
  onSelectStation: (id: AgentId) => void;
  flowElapsedRef: React.MutableRefObject<number | null>;
  flowEvaluation: FlowEvaluation;
  isFlowRunning: boolean;
  onAdvanceFlow: (deltaSeconds: number) => void;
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
 * 16x16 procedural LEGO-block floor platform constructed purely with InstancedMesh + BoxGeometry.
 */
function VoxelFloorPlatform({
  activeAgentIds,
}: {
  activeAgentIds: AgentId[];
}) {
  const tilesRef = useRef<THREE.InstancedMesh>(null);
  const studsRef = useRef<THREE.InstancedMesh>(null);
  const trailRef = useRef<THREE.InstancedMesh>(null);

  const tileCount = OFFICE_GRID_SIZE * OFFICE_GRID_SIZE;

  // Perimeter LEGO studs (outer ring of tiles)
  const studPositions = useMemo<Vec3Tuple[]>(() => {
    const list: Vec3Tuple[] = [];
    for (let gx = 0; gx < OFFICE_GRID_SIZE; gx++) {
      for (let gz = 0; gz < OFFICE_GRID_SIZE; gz++) {
        const isOuter =
          gx === 0 ||
          gx === OFFICE_GRID_SIZE - 1 ||
          gz === 0 ||
          gz === OFFICE_GRID_SIZE - 1;
        if (!isOuter) continue;
        // Skip back-wall footprint so studs don't clip into walls
        if (gx === 0 || gz === 0) continue;
        const wx = gx - OFFICE_GRID_SIZE / 2 + 0.5;
        const wz = gz - OFFICE_GRID_SIZE / 2 + 0.5;
        list.push([wx - 0.22, 0.035, wz - 0.22]);
        list.push([wx + 0.22, 0.035, wz + 0.22]);
      }
    }
    return list;
  }, []);

  // Wayfinding corridor dots connecting the 4 stations along the open central plaza
  const trailPositions = useMemo<Array<{ pos: Vec3Tuple; segment: 'rag' | 'auto' | 'return' }>>(
    () => [
      { pos: [-2.6, 0.022, 2.7], segment: 'rag' },
      { pos: [-1.7, 0.022, 1.8], segment: 'rag' },
      { pos: [-1.4, 0.022, 0.5], segment: 'rag' },
      { pos: [-1.4, 0.022, -0.8], segment: 'rag' },
      { pos: [-2.2, 0.022, -1.9], segment: 'rag' },
      { pos: [-1.4, 0.022, -2.4], segment: 'auto' },
      { pos: [0.0, 0.022, -2.3], segment: 'auto' },
      { pos: [1.5, 0.022, -2.4], segment: 'auto' },
      { pos: [1.6, 0.022, -1.1], segment: 'return' },
      { pos: [0.4, 0.022, 0.2], segment: 'return' },
      { pos: [-0.8, 0.022, 1.3], segment: 'return' },
    ],
    [],
  );

  useEffect(() => {
    const mesh = tilesRef.current;
    if (!mesh) return;

    let idx = 0;
    for (let gx = 0; gx < OFFICE_GRID_SIZE; gx++) {
      for (let gz = 0; gz < OFFICE_GRID_SIZE; gz++) {
        const wx = gx - OFFICE_GRID_SIZE / 2 + 0.5;
        const wz = gz - OFFICE_GRID_SIZE / 2 + 0.5;

        _dummy.position.set(wx, -0.18, wz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(0.95, 0.36, 0.95);
        _dummy.updateMatrix();
        mesh.setMatrixAt(idx, _dummy.matrix);

        const isBorder =
          gx === 0 ||
          gx === OFFICE_GRID_SIZE - 1 ||
          gz === 0 ||
          gz === OFFICE_GRID_SIZE - 1;
        const isCentralAisle =
          Math.abs(wx) < 1.8 || Math.abs(wz) < 1.8;
        const checker = (gx + gz) % 2 === 0;

        if (isBorder) {
          _tempColor.set('#334155');
        } else if (isCentralAisle) {
          _tempColor.set(checker ? '#b8c5d6' : '#aebcd0');
        } else {
          _tempColor.set(checker ? '#ced8e3' : '#c3cfdd');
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

    studPositions.forEach((pos, idx) => {
      _dummy.position.set(pos[0], pos[1], pos[2]);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(0.24, 0.07, 0.24);
      _dummy.updateMatrix();
      mesh.setMatrixAt(idx, _dummy.matrix);
      _tempColor.set('#475569');
      mesh.setColorAt(idx, _tempColor);
    });

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [studPositions]);

  useEffect(() => {
    const mesh = trailRef.current;
    if (!mesh) return;

    const ragActive = activeAgentIds.includes('rag');
    const autoActive = activeAgentIds.includes('automation');
    const closingActive = activeAgentIds.includes('closing');

    trailPositions.forEach((item, idx) => {
      _dummy.position.set(item.pos[0], item.pos[1], item.pos[2]);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(0.32, 0.025, 0.32);
      _dummy.updateMatrix();
      mesh.setMatrixAt(idx, _dummy.matrix);

      if (item.segment === 'rag' && ragActive) {
        _tempColor.set('#6366f1');
      } else if (item.segment === 'auto' && autoActive) {
        _tempColor.set('#f59e0b');
      } else if (item.segment === 'return' && closingActive) {
        _tempColor.set('#10b981');
      } else {
        _tempColor.set('#94a3b8');
      }
      mesh.setColorAt(idx, _tempColor);
    });

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [activeAgentIds, trailPositions]);

  return (
    <group>
      {/* Architectural dark plinth beneath the 16x16 grid */}
      <mesh
        geometry={SHARED_BOX}
        position={[0, -0.56, 0]}
        scale={[16.36, 0.44, 16.36]}
        receiveShadow
      >
        <meshStandardMaterial color="#182132" roughness={0.65} metalness={0.18} />
      </mesh>
      <mesh
        geometry={SHARED_BOX}
        position={[0, -0.34, 0]}
        scale={[16.16, 0.05, 16.16]}
      >
        <meshStandardMaterial color="#3b4c68" roughness={0.45} metalness={0.25} />
      </mesh>

      {/* 16x16 instanced floor tiles */}
      <instancedMesh
        ref={tilesRef}
        args={[SHARED_BOX, undefined, tileCount]}
        receiveShadow
      >
        <meshStandardMaterial color="#ffffff" roughness={0.58} metalness={0.04} />
      </instancedMesh>

      {/* Perimeter LEGO studs */}
      <instancedMesh
        ref={studsRef}
        args={[SHARED_BOX, undefined, studPositions.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#ffffff" roughness={0.38} metalness={0.1} />
      </instancedMesh>

      {/* Corridor wayfinding markers */}
      <instancedMesh
        ref={trailRef}
        args={[SHARED_BOX, undefined, trailPositions.length]}
        receiveShadow
      >
        <meshStandardMaterial color="#ffffff" roughness={0.45} metalness={0.05} />
      </instancedMesh>

      {/* Central plaza architectural medallion (flat voxel inlay, offset Y >= 0.02) */}
      <mesh
        geometry={SHARED_BOX}
        position={[0, 0.018, 0]}
        scale={[1.8, 0.02, 1.8]}
        receiveShadow
      >
        <meshStandardMaterial color="#cbd5e1" roughness={0.55} />
      </mesh>
      <mesh
        geometry={SHARED_BOX}
        position={[0, 0.028, 0]}
        scale={[1.1, 0.02, 1.1]}
        receiveShadow
      >
        <meshStandardMaterial color="#1e293b" roughness={0.45} />
      </mesh>
      <mesh
        geometry={SHARED_BOX}
        position={[0, 0.036, 0]}
        scale={[0.42, 0.018, 0.42]}
      >
        <meshStandardMaterial color="#38bdf8" roughness={0.3} emissive="#0284c7" emissiveIntensity={0.35} />
      </mesh>

      {/* 4 color-coded workstation zone floor mats */}
      {WORKSTATIONS.map((station) => {
        const isActive = activeAgentIds.includes(station.id);
        return (
          <group
            key={station.id}
            position={[station.zoneCenter[0], 0, station.zoneCenter[1]]}
          >
            {/* Outer accent frame */}
            <mesh
              geometry={SHARED_BOX}
              position={[0, 0.02, 0]}
              scale={[station.zoneSize[0], 0.036, station.zoneSize[1]]}
              receiveShadow
            >
              <meshStandardMaterial
                color={station.accentHex}
                roughness={0.4}
                emissive={station.accentHex}
                emissiveIntensity={isActive ? 0.25 : 0.04}
              />
            </mesh>
            {/* Inner soft pastel mat inset */}
            <mesh
              geometry={SHARED_BOX}
              position={[0, 0.026, 0]}
              scale={[station.zoneSize[0] - 0.28, 0.036, station.zoneSize[1] - 0.28]}
              receiveShadow
            >
              <meshStandardMaterial
                color={station.floorTintHex}
                roughness={0.68}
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
 * Low cutaway architectural walls along North (-Z) and West (-X) edges with recessed windows,
 * oak coping caps with LEGO studs, and mounted voxel studio props.
 */
function VoxelLowWalls() {
  const capStudsRef = useRef<THREE.InstancedMesh>(null);

  const capStudPositions = useMemo<Vec3Tuple[]>(() => {
    const pts: Vec3Tuple[] = [];
    for (let i = -7; i <= 7; i += 1) {
      pts.push([i, 2.77, -7.65]);
      if (i > -7) {
        pts.push([-7.65, 2.77, i]);
      }
    }
    return pts;
  }, []);

  useEffect(() => {
    const mesh = capStudsRef.current;
    if (!mesh) return;
    capStudPositions.forEach((p, i) => {
      _dummy.position.set(p[0], p[1], p[2]);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(0.26, 0.08, 0.26);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [capStudPositions]);

  return (
    <group>
      {/* NORTH WALL (-Z) LOWER DADO & PILLARS */}
      <mesh geometry={SHARED_BOX} position={[0, 0.45, -7.65]} scale={[15.8, 0.9, 0.48]} castShadow receiveShadow>
        <meshStandardMaterial color="#e8eef5" roughness={0.76} />
      </mesh>
      {/* Baseboard trim */}
      <mesh geometry={SHARED_BOX} position={[0, 0.1, -7.39]} scale={[15.4, 0.2, 0.06]} receiveShadow>
        <meshStandardMaterial color="#1e293b" roughness={0.45} />
      </mesh>
      {/* Upper transom beam */}
      <mesh geometry={SHARED_BOX} position={[0, 2.48, -7.65]} scale={[15.8, 0.36, 0.48]} castShadow receiveShadow>
        <meshStandardMaterial color="#e8eef5" roughness={0.76} />
      </mesh>
      {/* Vertical wall piers separating North window bays */}
      {[-7.65, -2.2, 2.2, 7.65].map((px, i) => (
        <mesh
          key={`np-${i}`}
          geometry={SHARED_BOX}
          position={[px, 1.6, -7.65]}
          scale={[i === 0 || i === 3 ? 0.56 : 1.5, 1.45, 0.48]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#e8eef5" roughness={0.76} />
        </mesh>
      ))}
      {/* Center solid feature wall behind whiteboard */}
      <mesh geometry={SHARED_BOX} position={[0, 1.6, -7.65]} scale={[3.0, 1.45, 0.48]} castShadow receiveShadow>
        <meshStandardMaterial color="#dfe7f0" roughness={0.74} />
      </mesh>

      {/* Recessed North Glass Window Bays (left & right) */}
      {[-4.9, 4.9].map((wx, i) => (
        <group key={`nw-${i}`} position={[wx, 1.6, -7.65]}>
          {/* Dark aluminum frame */}
          <mesh geometry={SHARED_BOX} position={[0, 0.68, 0]} scale={[3.8, 0.09, 0.34]}>
            <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.55} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.68, 0]} scale={[3.8, 0.09, 0.34]}>
            <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.55} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0, 0]} scale={[0.1, 1.38, 0.34]}>
            <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.55} />
          </mesh>
          {/* Translucent voxel glass pane */}
          <mesh geometry={SHARED_BOX} position={[0, 0, 0]} scale={[3.68, 1.28, 0.08]}>
            <meshStandardMaterial
              color="#93c5fd"
              roughness={0.14}
              metalness={0.1}
              transparent
              opacity={0.34}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* North Wall Center Architectural Kanban / Studio Board */}
      <group position={[0, 1.62, -7.36]}>
        <mesh geometry={SHARED_BOX} scale={[2.45, 1.22, 0.1]} castShadow>
          <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.4} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0, 0, 0.055]} scale={[2.26, 1.04, 0.04]}>
          <meshStandardMaterial color="#f8fafc" roughness={0.45} />
        </mesh>
        {/* 4 color-coded workflow bar blocks on the board */}
        {[
          { x: -0.78, color: '#10b981', h: 0.56 },
          { x: -0.26, color: '#6366f1', h: 0.72 },
          { x: 0.26, color: '#f59e0b', h: 0.64 },
          { x: 0.78, color: '#f43f5e', h: 0.5 },
        ].map((bar, i) => (
          <mesh
            key={`kb-${i}`}
            geometry={SHARED_BOX}
            position={[bar.x, -0.4 + bar.h / 2 + 0.04, 0.085]}
            scale={[0.34, bar.h, 0.05]}
          >
            <meshStandardMaterial color={bar.color} roughness={0.32} />
          </mesh>
        ))}
      </group>

      {/* WEST WALL (-X) LOWER DADO, TRANSOM, PIERS & WINDOWS */}
      <mesh geometry={SHARED_BOX} position={[-7.65, 0.45, 0]} scale={[0.48, 0.9, 15.8]} castShadow receiveShadow>
        <meshStandardMaterial color="#e8eef5" roughness={0.76} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[-7.39, 0.1, 0]} scale={[0.06, 0.2, 15.4]} receiveShadow>
        <meshStandardMaterial color="#1e293b" roughness={0.45} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[-7.65, 2.48, 0]} scale={[0.48, 0.36, 15.8]} castShadow receiveShadow>
        <meshStandardMaterial color="#e8eef5" roughness={0.76} />
      </mesh>
      {[-7.65, -1.6, 1.6, 7.65].map((pz, i) => (
        <mesh
          key={`wp-${i}`}
          geometry={SHARED_BOX}
          position={[-7.65, 1.6, pz]}
          scale={[0.48, 1.45, i === 0 || i === 3 ? 0.56 : 1.4]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#e8eef5" roughness={0.76} />
        </mesh>
      ))}
      {/* Center West solid section */}
      <mesh geometry={SHARED_BOX} position={[-7.65, 1.6, 0]} scale={[0.48, 1.45, 2.2]} castShadow receiveShadow>
        <meshStandardMaterial color="#dfe7f0" roughness={0.74} />
      </mesh>

      {/* Recessed West Glass Windows */}
      {[-4.6, 4.6].map((wz, i) => (
        <group key={`ww-${i}`} position={[-7.65, 1.6, wz]}>
          <mesh geometry={SHARED_BOX} position={[0, 0.68, 0]} scale={[0.34, 0.09, 4.5]}>
            <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.55} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.68, 0]} scale={[0.34, 0.09, 4.5]}>
            <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.55} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0, 0]} scale={[0.34, 1.38, 0.1]}>
            <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.55} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0, 0]} scale={[0.08, 1.28, 4.38]}>
            <meshStandardMaterial
              color="#93c5fd"
              roughness={0.14}
              metalness={0.1}
              transparent
              opacity={0.34}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* West Wall Floating Voxel Bookshelf */}
      <group position={[-7.22, 1.55, 0]}>
        <mesh geometry={SHARED_BOX} position={[0, -0.22, 0]} scale={[0.42, 0.08, 1.8]} castShadow>
          <meshStandardMaterial color="#c6986b" roughness={0.55} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0, 0.28, 0]} scale={[0.42, 0.08, 1.8]} castShadow>
          <meshStandardMaterial color="#c6986b" roughness={0.55} />
        </mesh>
        {/* Voxel books on lower shelf */}
        {[
          { z: -0.58, h: 0.34, color: '#6366f1' },
          { z: -0.44, h: 0.38, color: '#10b981' },
          { z: -0.3, h: 0.32, color: '#f59e0b' },
          { z: 0.34, h: 0.36, color: '#f43f5e' },
          { z: 0.48, h: 0.3, color: '#38bdf8' },
        ].map((book, i) => (
          <mesh
            key={`bk-${i}`}
            geometry={SHARED_BOX}
            position={[0.02, -0.18 + book.h / 2, book.z]}
            scale={[0.26, book.h, 0.11]}
            castShadow
          >
            <meshStandardMaterial color={book.color} roughness={0.45} />
          </mesh>
        ))}
        {/* Tiny voxel cube trophy & mini succulent on top shelf */}
        <mesh geometry={SHARED_BOX} position={[0.02, 0.44, -0.35]} scale={[0.22, 0.22, 0.22]} castShadow>
          <meshStandardMaterial color="#f59e0b" roughness={0.28} metalness={0.4} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0.02, 0.4, 0.42]} scale={[0.22, 0.16, 0.22]} castShadow>
          <meshStandardMaterial color="#c27856" roughness={0.75} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0.02, 0.55, 0.42]} scale={[0.18, 0.16, 0.18]} castShadow>
          <meshStandardMaterial color="#22c55e" roughness={0.62} />
        </mesh>
      </group>

      {/* Warm Oak Top Coping Caps along both low walls */}
      <mesh geometry={SHARED_BOX} position={[0, 2.7, -7.65]} scale={[15.9, 0.1, 0.56]} castShadow receiveShadow>
        <meshStandardMaterial color="#c6986b" roughness={0.54} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[-7.65, 2.7, 0]} scale={[0.56, 0.1, 15.9]} castShadow receiveShadow>
        <meshStandardMaterial color="#c6986b" roughness={0.54} />
      </mesh>

      {/* LEGO Studs on Wall Coping Cap */}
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
 * Procedural composite LEGO/voxel office plant (pot + soil + stem + tiered voxel leaf cubes).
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
      {/* Grounding shadow plate */}
      <mesh geometry={SHARED_BOX} position={[0, 0.015, 0]} scale={[0.88, 0.012, 0.88]}>
        <meshStandardMaterial color="#0f172a" transparent opacity={0.22} depthWrite={false} roughness={1} />
      </mesh>
      {/* Terracotta voxel planter */}
      <mesh geometry={SHARED_BOX} position={[0, 0.28, 0]} scale={[0.68, 0.56, 0.68]} castShadow receiveShadow>
        <meshStandardMaterial color="#c97b59" roughness={0.78} />
      </mesh>
      {/* Planter rim */}
      <mesh geometry={SHARED_BOX} position={[0, 0.58, 0]} scale={[0.78, 0.12, 0.78]} castShadow receiveShadow>
        <meshStandardMaterial color="#d78c6a" roughness={0.72} />
      </mesh>
      {/* Soil block */}
      <mesh geometry={SHARED_BOX} position={[0, 0.61, 0]} scale={[0.64, 0.08, 0.64]}>
        <meshStandardMaterial color="#4a3728" roughness={0.92} />
      </mesh>
      {/* Stem */}
      <mesh geometry={SHARED_BOX} position={[0, 0.88, 0]} scale={[0.16, 0.52, 0.16]} castShadow>
        <meshStandardMaterial color="#5c4033" roughness={0.85} />
      </mesh>
      {/* Tiered voxel foliage cluster */}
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
 * Station-specific procedural voxel hardware / props (all BoxGeometry).
 */
function StationSpecialtyProps({
  stationId,
  accentHex,
  isActive,
}: {
  stationId: AgentId;
  accentHex: string;
  isActive: boolean;
}) {
  if (stationId === 'rag') {
    // Tall 4-tier Voxel Knowledge Cube Rack behind RAG desk
    const cubeColors = ['#6366f1', '#818cf8', '#38bdf8', '#a5b4fc'];
    return (
      <group position={[-4.5, 0.04, -6.55]}>
        <mesh geometry={SHARED_BOX} position={[0, 1.05, 0]} scale={[2.3, 2.1, 0.56]} castShadow receiveShadow>
          <meshStandardMaterial color="#1e293b" roughness={0.48} metalness={0.35} />
        </mesh>
        {[0.38, 0.88, 1.38, 1.82].map((y, row) => (
          <group key={row}>
            {[-0.72, -0.24, 0.24, 0.72].map((x, col) => {
              const color = cubeColors[(row + col) % cubeColors.length];
              return (
                <mesh
                  key={col}
                  geometry={SHARED_BOX}
                  position={[x, y, 0.24]}
                  scale={[0.32, 0.28, 0.22]}
                  castShadow
                >
                  <meshStandardMaterial
                    color={color}
                    roughness={0.3}
                    emissive={color}
                    emissiveIntensity={isActive ? 0.85 : 0.22}
                  />
                </mesh>
              );
            })}
          </group>
        ))}
      </group>
    );
  }

  if (stationId === 'automation') {
    // Dual-column n8n / API Voxel Server Rack Tower behind Automation desk
    return (
      <group position={[4.4, 0.04, -6.55]}>
        {[-0.64, 0.64].map((xOffset, rackIdx) => (
          <group key={rackIdx} position={[xOffset, 0, 0]}>
            <mesh geometry={SHARED_BOX} position={[0, 1.15, 0]} scale={[1.05, 2.3, 0.68]} castShadow receiveShadow>
              <meshStandardMaterial color="#181f2e" roughness={0.42} metalness={0.5} />
            </mesh>
            {/* Top accent trim */}
            <mesh geometry={SHARED_BOX} position={[0, 2.33, 0]} scale={[1.08, 0.08, 0.72]}>
              <meshStandardMaterial color={accentHex} roughness={0.32} />
            </mesh>
            {/* Server blade slots + glowing LED voxel strips */}
            {[0.42, 0.84, 1.26, 1.68, 2.04].map((by, bi) => (
              <group key={bi} position={[0, by, 0.35]}>
                <mesh geometry={SHARED_BOX} scale={[0.84, 0.22, 0.04]}>
                  <meshStandardMaterial color="#273247" roughness={0.5} metalness={0.4} />
                </mesh>
                <mesh geometry={SHARED_BOX} position={[-0.28, 0, 0.03]} scale={[0.14, 0.08, 0.04]}>
                  <meshStandardMaterial
                    color={bi % 2 === 0 ? '#f59e0b' : '#22c55e'}
                    emissive={bi % 2 === 0 ? '#f59e0b' : '#22c55e'}
                    emissiveIntensity={isActive ? 1.25 : 0.45}
                    roughness={0.2}
                  />
                </mesh>
                <mesh geometry={SHARED_BOX} position={[0.14, 0, 0.03]} scale={[0.42, 0.06, 0.03]}>
                  <meshStandardMaterial
                    color="#38bdf8"
                    emissive="#38bdf8"
                    emissiveIntensity={isActive ? 0.9 : 0.2}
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

  if (stationId === 'closing') {
    // Sleek CRM & Calendar freestanding voxel display easel angled cleanly toward camera
    return (
      <group position={[5.65, 0.04, 2.35]} rotation={[0, 0.35, 0]}>
        <mesh geometry={SHARED_BOX} position={[0, 0.01, 0]} scale={[1.86, 0.012, 0.42]}>
          <meshStandardMaterial color="#0f172a" transparent opacity={0.22} depthWrite={false} roughness={1} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[-0.72, 0.52, 0]} scale={[0.1, 1.04, 0.1]} castShadow>
          <meshStandardMaterial color="#1e293b" roughness={0.38} metalness={0.5} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0.72, 0.52, 0]} scale={[0.1, 1.04, 0.1]} castShadow>
          <meshStandardMaterial color="#1e293b" roughness={0.38} metalness={0.5} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0, 1.42, 0]} scale={[1.76, 1.1, 0.12]} castShadow receiveShadow>
          <meshStandardMaterial color="#1e293b" roughness={0.36} metalness={0.4} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0, 1.42, 0.06]} scale={[1.58, 0.92, 0.04]}>
          <meshStandardMaterial color="#f8fafc" roughness={0.5} />
        </mesh>
        {/* Calendar week grid voxel blocks */}
        {[-0.48, 0, 0.48].map((cx, i) =>
          [1.64, 1.4, 1.16].map((cy, j) => {
            const booked = (i + j) % 2 === 0;
            return (
              <mesh
                key={`${i}-${j}`}
                geometry={SHARED_BOX}
                position={[cx, cy, 0.095]}
                scale={[0.34, 0.17, 0.04]}
              >
                <meshStandardMaterial
                  color={booked ? (j === 0 ? '#10b981' : '#f43f5e') : '#cbd5e1'}
                  emissive={booked && isActive ? '#f43f5e' : '#000000'}
                  emissiveIntensity={booked && isActive ? 0.65 : 0}
                  roughness={0.35}
                />
              </mesh>
            );
          }),
        )}
      </group>
    );
  }

  // Reception: sleek welcome counter riser & WhatsApp/Web notification pylon
  return (
    <group position={[-6.45, 0.04, 5.1]}>
      <mesh geometry={SHARED_BOX} position={[0, 0.65, 0]} scale={[0.46, 1.3, 0.46]} castShadow receiveShadow>
        <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.38} />
      </mesh>
      <mesh geometry={SHARED_BOX} position={[0, 1.36, 0]} scale={[0.52, 0.18, 0.52]} castShadow>
        <meshStandardMaterial
          color={accentHex}
          emissive={accentHex}
          emissiveIntensity={isActive ? 0.9 : 0.35}
          roughness={0.25}
        />
      </mesh>
    </group>
  );
}

/**
 * Modular voxel workstation (desk + ergonomic voxel chair + dual monitors + keyboard + mug + floating label).
 */
function VoxelWorkstation({
  station,
  isSelected,
  isActive,
  onSelect,
  portalRef,
}: {
  station: WorkstationConfig;
  isSelected: boolean;
  isActive: boolean;
  onSelect: (id: AgentId) => void;
  portalRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <group>
      {/* Interactive Desk Group */}
      <group
        position={[station.deskPosition[0], 0.04, station.deskPosition[2]]}
        rotation={[0, station.deskRotationY, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(station.id);
        }}
      >
        {/* Grounding shadow plate beneath desk */}
        <mesh geometry={SHARED_BOX} position={[0, 0.008, 0]} scale={[2.7, 0.01, 1.22]}>
          <meshStandardMaterial color="#0f172a" transparent opacity={0.18} depthWrite={false} roughness={1} />
        </mesh>

        {/* Desk Legs (matte charcoal steel) */}
        {[
          [-1.18, 0.38, -0.45],
          [1.18, 0.38, -0.45],
          [-1.18, 0.38, 0.45],
          [1.18, 0.38, 0.45],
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

        {/* Modesty panel & color-coded LEGO accent trim */}
        <mesh geometry={SHARED_BOX} position={[0, 0.48, -0.45]} scale={[2.28, 0.42, 0.08]} castShadow receiveShadow>
          <meshStandardMaterial color="#334155" roughness={0.55} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0, 0.68, 0.54]} scale={[2.56, 0.08, 0.06]} castShadow>
          <meshStandardMaterial
            color={station.accentHex}
            roughness={0.32}
            emissive={station.accentHex}
            emissiveIntensity={isActive || isSelected ? 0.55 : 0.12}
          />
        </mesh>

        {/* Birch / Oak Desktop Slab */}
        <mesh geometry={SHARED_BOX} position={[0, 0.8, 0]} scale={[2.62, 0.12, 1.12]} castShadow receiveShadow>
          <meshStandardMaterial color="#e5c8a3" roughness={0.58} metalness={0.04} />
        </mesh>

        {/* Dual Voxel Monitors (Primary + Secondary) */}
        {[-0.46, 0.46].map((mx, idx) => (
          <group key={idx} position={[mx, 0.86, -0.24]} rotation={[0, idx === 0 ? 0.12 : -0.12, 0]}>
            {/* Base */}
            <mesh geometry={SHARED_BOX} position={[0, 0.03, 0]} scale={[0.34, 0.05, 0.24]} castShadow>
              <meshStandardMaterial color="#0f172a" roughness={0.32} metalness={0.5} />
            </mesh>
            {/* Stand neck */}
            <mesh geometry={SHARED_BOX} position={[0, 0.18, -0.04]} scale={[0.09, 0.28, 0.08]} castShadow>
              <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.5} />
            </mesh>
            {/* Outer monitor bezel */}
            <mesh geometry={SHARED_BOX} position={[0, 0.44, 0.01]} scale={[0.78, 0.48, 0.08]} castShadow>
              <meshStandardMaterial color="#0f172a" roughness={0.26} metalness={0.45} />
            </mesh>
            {/* Glowing screen voxel face */}
            <mesh geometry={SHARED_BOX} position={[0, 0.44, 0.055]} scale={[0.68, 0.38, 0.02]}>
              <meshStandardMaterial
                color={station.accentHex}
                emissive={station.accentHex}
                emissiveIntensity={isActive ? 0.95 : 0.42}
                roughness={0.18}
              />
            </mesh>
            {/* Tiny UI code/chat bars on screen */}
            <mesh geometry={SHARED_BOX} position={[-0.12, 0.48, 0.07]} scale={[0.3, 0.06, 0.015]}>
              <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.45} roughness={0.2} />
            </mesh>
            <mesh geometry={SHARED_BOX} position={[0.04, 0.38, 0.07]} scale={[0.42, 0.05, 0.015]}>
              <meshStandardMaterial color="#e2e8f0" emissive="#e2e8f0" emissiveIntensity={0.35} roughness={0.2} />
            </mesh>
          </group>
        ))}

        {/* Keyboard & Mouse */}
        <mesh geometry={SHARED_BOX} position={[-0.08, 0.88, 0.22]} scale={[0.76, 0.04, 0.26]} castShadow>
          <meshStandardMaterial color="#1e293b" roughness={0.42} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0.52, 0.88, 0.22]} scale={[0.14, 0.04, 0.2]} castShadow>
          <meshStandardMaterial color="#334155" roughness={0.35} />
        </mesh>

        {/* Accent Coffee Mug */}
        <mesh geometry={SHARED_BOX} position={[0.98, 0.95, 0.24]} scale={[0.16, 0.18, 0.16]} castShadow>
          <meshStandardMaterial color={station.accentHex} roughness={0.3} />
        </mesh>

        {/* Desk Lamp */}
        <group position={[-1.02, 0.86, 0.18]}>
          <mesh geometry={SHARED_BOX} position={[0, 0.04, 0]} scale={[0.2, 0.06, 0.2]} castShadow>
            <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.45} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0.28, -0.04]} scale={[0.06, 0.46, 0.06]} castShadow>
            <meshStandardMaterial color="#475569" roughness={0.35} metalness={0.45} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0.08, 0.5, 0.02]} scale={[0.24, 0.12, 0.18]} castShadow>
            <meshStandardMaterial color="#f8fafc" emissive="#fef3c7" emissiveIntensity={0.5} roughness={0.3} />
          </mesh>
        </group>

        {/* Side Drawer Pedestal */}
        <mesh geometry={SHARED_BOX} position={[0.92, 0.36, 0]} scale={[0.58, 0.68, 0.86]} castShadow receiveShadow>
          <meshStandardMaterial color="#f1f5f9" roughness={0.62} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0.92, 0.52, 0.44]} scale={[0.24, 0.05, 0.04]}>
          <meshStandardMaterial color={station.accentHex} roughness={0.3} />
        </mesh>
        <mesh geometry={SHARED_BOX} position={[0.92, 0.24, 0.44]} scale={[0.24, 0.05, 0.04]}>
          <meshStandardMaterial color={station.accentHex} roughness={0.3} />
        </mesh>
        {/* Ergonomic Voxel Office Chair tucked cleanly beside desk */}
        <group position={[-0.12, 0, 0.78]}>
          <mesh geometry={SHARED_BOX} position={[0, 0.01, 0]} scale={[0.62, 0.01, 0.62]}>
            <meshStandardMaterial color="#0f172a" transparent opacity={0.22} depthWrite={false} roughness={1} />
          </mesh>
          {/* Base cross */}
          <mesh geometry={SHARED_BOX} position={[0, 0.06, 0]} scale={[0.52, 0.06, 0.1]} castShadow>
            <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.5} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, 0.06, 0]} scale={[0.1, 0.06, 0.52]} castShadow>
            <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.5} />
          </mesh>
          {/* Lift stem */}
          <mesh geometry={SHARED_BOX} position={[0, 0.24, 0]} scale={[0.1, 0.32, 0.1]} castShadow>
            <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.5} />
          </mesh>
          {/* Seat cushion */}
          <mesh geometry={SHARED_BOX} position={[0, 0.43, 0]} scale={[0.54, 0.1, 0.52]} castShadow receiveShadow>
            <meshStandardMaterial color="#1e293b" roughness={0.62} />
          </mesh>
          {/* Color-coded backrest */}
          <mesh geometry={SHARED_BOX} position={[0, 0.74, 0.22]} scale={[0.52, 0.54, 0.1]} castShadow receiveShadow>
            <meshStandardMaterial color={station.accentHex} roughness={0.44} />
          </mesh>
        </group>
      </group>

      {/* Specialty station hardware behind/beside desk */}
      <StationSpecialtyProps
        stationId={station.id}
        accentHex={station.accentHex}
        isActive={isActive}
      />

      {/* Clean Floating Workstation Label (<Html> from drei) using stable portal */}
      <Html
        position={station.labelAnchor}
        center
        portal={portalRef as React.MutableRefObject<HTMLElement>}
        zIndexRange={[10, 0]}
        style={{ pointerEvents: 'none' }}
      >
        <div
          className="px-2.5 py-1.5 rounded-lg whitespace-nowrap text-left"
          style={{
            background: isActive || isSelected
              ? 'rgba(10, 16, 30, 0.94)'
              : 'rgba(13, 20, 36, 0.88)',
            border: `1px solid ${isActive || isSelected ? station.accentHex : 'rgba(255,255,255,0.16)'}`,
            boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
          }}
        >
          <div className="flex items-center gap-1.5">
            <span
              className="inline-block w-2 h-2 rounded-[2px] shrink-0"
              style={{ backgroundColor: station.accentHex }}
            />
            <span className="font-display text-[11px] font-bold tracking-tight text-slate-50 leading-none">
              {station.name}
            </span>
          </div>
          <div className="text-[10px] font-medium text-slate-300 mt-1 pl-3.5 leading-none">
            {station.subtitle}
          </div>
        </div>
      </Html>
    </group>
  );
}

/**
 * Articulated LEGO/Voxel character avatar built purely from BoxGeometry parts.
 */
function VoxelAvatar({
  station,
  isReception,
  flowElapsedRef,
  bubbleText,
  isActive,
  onSelect,
  portalRef,
}: {
  station: WorkstationConfig;
  isReception: boolean;
  flowElapsedRef: React.MutableRefObject<number | null>;
  bubbleText?: string;
  isActive: boolean;
  onSelect: (id: AgentId) => void;
  portalRef: React.RefObject<HTMLDivElement | null>;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const bodyBounceRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const packetRef = useRef<THREE.Mesh>(null);

  const currentYawRef = useRef(station.avatarHomeYaw);
  const walkCycleRef = useRef(0);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.08);
    const t = state.clock.elapsedTime;
    const root = rootRef.current;
    if (!root) return;

    const evalState = evaluateFlow(flowElapsedRef.current);

    let targetX = station.avatarHome[0];
    let targetZ = station.avatarHome[1];
    let targetYaw = station.avatarHomeYaw;
    let walking = false;
    let carrying = false;

    if (isReception) {
      targetX = evalState.receptionPos[0];
      targetZ = evalState.receptionPos[1];
      targetYaw = evalState.receptionYaw;
      walking = evalState.receptionIsWalking;
      carrying = evalState.carryingPacket;

      root.position.x = targetX;
      root.position.z = targetZ;
      currentYawRef.current = shortestAngleLerp(
        currentYawRef.current,
        targetYaw,
        1 - Math.exp(-10 * dt),
      );
      root.rotation.y = currentYawRef.current;

      if (packetRef.current) {
        packetRef.current.visible = carrying;
        if (carrying) {
          const mat = packetRef.current.material as THREE.MeshStandardMaterial;
          mat.color.set(evalState.packetColor);
          mat.emissive.set(evalState.packetColor);
          packetRef.current.rotation.y = t * 2.4;
          packetRef.current.position.y = 0.96 + Math.sin(t * 5) * 0.04;
        }
      }
    } else {
      root.position.x = targetX;
      root.position.z = targetZ;
      // Gently turn toward Reception when being consulted
      if (
        (station.id === 'rag' && evalState.phase === 'consult_rag') ||
        (station.id === 'automation' && evalState.phase === 'consult_automation')
      ) {
        const dx = evalState.receptionPos[0] - targetX;
        const dz = evalState.receptionPos[1] - targetZ;
        targetYaw = Math.atan2(dx, dz);
      }
      currentYawRef.current = shortestAngleLerp(
        currentYawRef.current,
        targetYaw,
        1 - Math.exp(-7 * dt),
      );
      root.rotation.y = currentYawRef.current;
    }

    // Limb & head kinematics
    if (walking) {
      walkCycleRef.current += dt * 11.5;
      const swing = Math.sin(walkCycleRef.current) * 0.62;
      if (leftLegRef.current) leftLegRef.current.rotation.x = swing;
      if (rightLegRef.current) rightLegRef.current.rotation.x = -swing;

      if (carrying) {
        if (leftArmRef.current) leftArmRef.current.rotation.x = -0.85 + swing * 0.14;
        if (rightArmRef.current) rightArmRef.current.rotation.x = -0.85 - swing * 0.14;
      } else {
        if (leftArmRef.current) leftArmRef.current.rotation.x = -swing * 0.72;
        if (rightArmRef.current) rightArmRef.current.rotation.x = swing * 0.72;
      }

      if (bodyBounceRef.current) {
        bodyBounceRef.current.position.y = Math.abs(Math.sin(walkCycleRef.current)) * 0.075;
      }
      if (headRef.current) {
        headRef.current.rotation.y = Math.sin(walkCycleRef.current * 0.5) * 0.08;
      }
    } else {
      // Smoothly relax limbs to idle pose
      const relax = 1 - Math.exp(-10 * dt);
      if (leftLegRef.current) leftLegRef.current.rotation.x *= 1 - relax;
      if (rightLegRef.current) rightLegRef.current.rotation.x *= 1 - relax;

      const armGoal = carrying ? -0.78 : Math.sin(t * 2.0 + station.avatarHome[0]) * 0.06;
      if (leftArmRef.current) {
        leftArmRef.current.rotation.x += (armGoal - leftArmRef.current.rotation.x) * relax;
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.x += (armGoal - rightArmRef.current.rotation.x) * relax;
      }

      if (bodyBounceRef.current) {
        const idleBreath = isActive ? Math.abs(Math.sin(t * 4.5)) * 0.045 : Math.sin(t * 2.2) * 0.015;
        bodyBounceRef.current.position.y = Math.max(0, idleBreath);
      }
      if (headRef.current) {
        headRef.current.rotation.y = isActive
          ? Math.sin(t * 3.8) * 0.16
          : Math.sin(t * 1.1 + station.avatarHome[1]) * 0.12;
      }
    }
  });

  const { appearance } = station;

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
      {/* Grounding contact shadow block */}
      <mesh geometry={SHARED_BOX} position={[0, 0.012, 0]} scale={[0.72, 0.012, 0.56]}>
        <meshStandardMaterial color="#0f172a" transparent opacity={0.28} depthWrite={false} roughness={1} />
      </mesh>

      {/* Active highlight floor ring under feet when active */}
      {isActive && (
        <mesh geometry={SHARED_BOX} position={[0, 0.018, 0]} scale={[0.92, 0.016, 0.92]}>
          <meshStandardMaterial
            color={station.accentHex}
            emissive={station.accentHex}
            emissiveIntensity={0.65}
            transparent
            opacity={0.45}
            depthWrite={false}
          />
        </mesh>
      )}

      <group ref={bodyBounceRef}>
        {/* LEFT LEG (pivoted at hip y = 0.52) */}
        <group ref={leftLegRef} position={[-0.13, 0.52, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, -0.22, 0]} scale={[0.2, 0.42, 0.22]} castShadow>
            <meshStandardMaterial color={appearance.pantsColor} roughness={0.65} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.46, 0.03]} scale={[0.21, 0.12, 0.28]} castShadow>
            <meshStandardMaterial color={appearance.shoeColor} roughness={0.45} />
          </mesh>
        </group>

        {/* RIGHT LEG (pivoted at hip y = 0.52) */}
        <group ref={rightLegRef} position={[0.13, 0.52, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, -0.22, 0]} scale={[0.2, 0.42, 0.22]} castShadow>
            <meshStandardMaterial color={appearance.pantsColor} roughness={0.65} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.46, 0.03]} scale={[0.21, 0.12, 0.28]} castShadow>
            <meshStandardMaterial color={appearance.shoeColor} roughness={0.45} />
          </mesh>
        </group>

        {/* TORSO (LEGO brick chest + shirt placket + badge) */}
        <mesh geometry={SHARED_BOX} position={[0, 0.82, 0]} scale={[0.52, 0.56, 0.28]} castShadow receiveShadow>
          <meshStandardMaterial color={appearance.shirtColor} roughness={0.46} />
        </mesh>
        {/* Collar / Placket */}
        <mesh geometry={SHARED_BOX} position={[0, 0.92, 0.145]} scale={[0.14, 0.3, 0.03]}>
          <meshStandardMaterial color={appearance.accentColor} roughness={0.4} />
        </mesh>
        {/* ID Badge voxel */}
        <mesh geometry={SHARED_BOX} position={[0.15, 0.88, 0.15]} scale={[0.1, 0.12, 0.02]}>
          <meshStandardMaterial color="#f8fafc" roughness={0.3} />
        </mesh>

        {/* LEFT ARM (pivoted at shoulder y = 1.02) */}
        <group ref={leftArmRef} position={[-0.35, 1.02, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, -0.18, 0]} scale={[0.16, 0.4, 0.18]} castShadow>
            <meshStandardMaterial color={appearance.shirtColor} roughness={0.48} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.42, 0]} scale={[0.14, 0.12, 0.14]} castShadow>
            <meshStandardMaterial color={appearance.skinColor} roughness={0.62} />
          </mesh>
        </group>

        {/* RIGHT ARM (pivoted at shoulder y = 1.02) */}
        <group ref={rightArmRef} position={[0.35, 1.02, 0]}>
          <mesh geometry={SHARED_BOX} position={[0, -0.18, 0]} scale={[0.16, 0.4, 0.18]} castShadow>
            <meshStandardMaterial color={appearance.shirtColor} roughness={0.48} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0, -0.42, 0]} scale={[0.14, 0.12, 0.14]} castShadow>
            <meshStandardMaterial color={appearance.skinColor} roughness={0.62} />
          </mesh>
        </group>

        {/* Carried Glowing Voxel Data Packet (Reception only) */}
        {isReception && (
          <mesh
            ref={packetRef}
            geometry={SHARED_BOX}
            position={[0, 0.96, 0.44]}
            scale={[0.24, 0.24, 0.24]}
            visible={false}
            castShadow
          >
            <meshStandardMaterial
              color={station.accentHex}
              emissive={station.accentHex}
              emissiveIntensity={0.8}
              roughness={0.22}
            />
          </mesh>
        )}

        {/* HEAD GROUP */}
        <group ref={headRef} position={[0, 1.14, 0]}>
          {/* Neck stud */}
          <mesh geometry={SHARED_BOX} position={[0, 0.02, 0]} scale={[0.16, 0.1, 0.16]}>
            <meshStandardMaterial color={appearance.skinColor} roughness={0.62} />
          </mesh>
          {/* Head cube */}
          <mesh geometry={SHARED_BOX} position={[0, 0.25, 0]} scale={[0.42, 0.42, 0.42]} castShadow receiveShadow>
            <meshStandardMaterial color={appearance.skinColor} roughness={0.6} />
          </mesh>
          {/* Eyes */}
          <mesh geometry={SHARED_BOX} position={[-0.09, 0.27, 0.215]} scale={[0.06, 0.07, 0.02]}>
            <meshStandardMaterial color="#0f172a" roughness={0.25} />
          </mesh>
          <mesh geometry={SHARED_BOX} position={[0.09, 0.27, 0.215]} scale={[0.06, 0.07, 0.02]}>
            <meshStandardMaterial color="#0f172a" roughness={0.25} />
          </mesh>

          {/* Voxel Hair Silhouette */}
          <mesh geometry={SHARED_BOX} position={[0, 0.48, -0.01]} scale={[0.46, 0.14, 0.46]} castShadow>
            <meshStandardMaterial color={appearance.hairColor} roughness={0.72} />
          </mesh>
          {appearance.hairStyle === 'bob' && (
            <>
              <mesh geometry={SHARED_BOX} position={[-0.22, 0.28, -0.04]} scale={[0.08, 0.34, 0.36]} castShadow>
                <meshStandardMaterial color={appearance.hairColor} roughness={0.72} />
              </mesh>
              <mesh geometry={SHARED_BOX} position={[0.22, 0.28, -0.04]} scale={[0.08, 0.34, 0.36]} castShadow>
                <meshStandardMaterial color={appearance.hairColor} roughness={0.72} />
              </mesh>
              <mesh geometry={SHARED_BOX} position={[0, 0.28, -0.22]} scale={[0.46, 0.34, 0.08]} castShadow>
                <meshStandardMaterial color={appearance.hairColor} roughness={0.72} />
              </mesh>
            </>
          )}
          {appearance.hairStyle === 'parted' && (
            <mesh geometry={SHARED_BOX} position={[0.08, 0.54, 0.04]} scale={[0.3, 0.08, 0.36]} castShadow>
              <meshStandardMaterial color={appearance.hairColor} roughness={0.72} />
            </mesh>
          )}
          {appearance.hairStyle === 'tall' && (
            <mesh geometry={SHARED_BOX} position={[0, 0.57, 0.02]} scale={[0.36, 0.12, 0.36]} castShadow>
              <meshStandardMaterial color={appearance.hairColor} roughness={0.72} />
            </mesh>
          )}

          {/* Optional Voxel Glasses */}
          {appearance.hasGlasses && (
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

          {/* Optional Voxel Headset (Reception) */}
          {appearance.hasHeadset && (
            <group>
              <mesh geometry={SHARED_BOX} position={[0.24, 0.28, 0]} scale={[0.06, 0.16, 0.14]}>
                <meshStandardMaterial color="#0f172a" roughness={0.3} metalness={0.5} />
              </mesh>
              <mesh geometry={SHARED_BOX} position={[0.2, 0.2, 0.14]} scale={[0.04, 0.04, 0.22]}>
                <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={0.6} />
              </mesh>
            </group>
          )}
        </group>
      </group>

      {/* Floating Status Bubble above Avatar's Head during Client Flow */}
      {bubbleText && (
        <Html
          position={[0, 2.15, 0]}
          center
          portal={portalRef as React.MutableRefObject<HTMLElement>}
          zIndexRange={[30, 20]}
          style={{ pointerEvents: 'none' }}
        >
          <div className="relative flex flex-col items-center">
            <div
              className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-slate-50 whitespace-nowrap"
              style={{
                background: 'rgba(10, 15, 28, 0.96)',
                border: `1.5px solid ${station.accentHex}`,
                boxShadow: '0 10px 26px rgba(0, 0, 0, 0.5)',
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
 * Manages OrbitControls, damped camera preset transitions, flow clock, and software-WebGL pacing.
 */
function SceneController({
  cameraPreset,
  cameraRequestNonce,
  customFocusTarget,
  isFlowRunning,
  onAdvanceFlow,
  isSoftwareGl,
}: {
  cameraPreset: CameraPresetId;
  cameraRequestNonce: number;
  customFocusTarget: { position: Vec3Tuple; target: Vec3Tuple } | null;
  isFlowRunning: boolean;
  onAdvanceFlow: (deltaSeconds: number) => void;
  isSoftwareGl: boolean;
}) {
  const { camera, gl, invalidate } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const isTransitioningRef = useRef(false);
  const desiredPosRef = useRef<Vec3Tuple>(CAMERA_PRESETS.overview.position);
  const desiredTargetRef = useRef<Vec3Tuple>(CAMERA_PRESETS.overview.target);
  const lastSwTickRef = useRef<number>(performance.now());
  const onAdvanceRef = useRef(onAdvanceFlow);
  onAdvanceRef.current = onAdvanceFlow;

  // Trigger smooth transition whenever preset or custom focus changes
  useEffect(() => {
    if (customFocusTarget) {
      desiredPosRef.current = customFocusTarget.position;
      desiredTargetRef.current = customFocusTarget.target;
    } else {
      const preset = CAMERA_PRESETS[cameraPreset];
      desiredPosRef.current = preset.position;
      desiredTargetRef.current = preset.target;
    }
    isTransitioningRef.current = true;
    lastSwTickRef.current = performance.now();
    invalidate();
  }, [cameraPreset, cameraRequestNonce, customFocusTarget, invalidate]);

  // Software-WebGL afterDraw-paced demand loop when animating (flow or camera glide)
  useEffect(() => {
    if (!isSoftwareGl) return;
    invalidate();

    let cancelled = false;
    let timerId = 0;

    const scheduleNext = () => {
      if (cancelled) return;
      if (!isFlowRunning && !isTransitioningRef.current) return;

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
            if (isFlowRunning) {
              onAdvanceRef.current(dt);
            }
            invalidate();
            scheduleNext();
          }, 80);
        }
      };

      timerId = window.setTimeout(poll, 8);
    };

    if (isFlowRunning || isTransitioningRef.current) {
      lastSwTickRef.current = performance.now();
      scheduleNext();
    }

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [isSoftwareGl, isFlowRunning, cameraPreset, cameraRequestNonce, customFocusTarget, gl, invalidate]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);

    // Advance flow clock on real GPU continuously
    if (!isSoftwareGl && isFlowRunning) {
      onAdvanceRef.current(dt);
    }

    const controls = controlsRef.current;
    if (!controls) return;

    if (isTransitioningRef.current) {
      const [px, py, pz] = desiredPosRef.current;
      const [tx, ty, tz] = desiredTargetRef.current;
      _camTargetPos.set(px, py, pz);
      _camTargetLook.set(tx, ty, tz);

      // Faster convergence on demand software WebGL so presets settle crisply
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

    // Clamp target above floor so camera can never clip beneath the baseplate
    if (controls.target.y < 0.2) {
      controls.target.y = 0.2;
      controls.update();
    }
    if (camera.position.y < 1.1) {
      camera.position.y = 1.1;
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
      minDistance={7.5}
      maxDistance={30}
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

const PLANT_LOCATIONS: Array<{ pos: Vec3Tuple; scale: number }> = [
  { pos: [-6.7, 0.04, -6.7], scale: 1.08 },
  { pos: [0.0, 0.04, -6.75], scale: 0.92 },
  { pos: [6.75, 0.04, -6.7], scale: 1.05 },
  { pos: [-6.75, 0.04, 0.0], scale: 0.96 },
  { pos: [-6.8, 0.04, 6.8], scale: 1.0 },
  { pos: [6.8, 0.04, 6.8], scale: 1.04 },
];

export const OfficeScene: React.FC<OfficeSceneProps> = ({
  cameraPreset,
  cameraRequestNonce,
  customFocusTarget,
  selectedStation,
  onSelectStation,
  flowElapsedRef,
  flowEvaluation,
  isFlowRunning,
  onAdvanceFlow,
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
      <div className="w-full h-full flex items-center justify-center bg-[#101624] text-slate-200 p-8">
        <div className="glass-panel rounded-2xl p-6 max-w-md text-center">
          <h2 className="font-display text-lg font-bold text-white">
            3D Viewport Paused
          </h2>
          <p className="text-sm text-slate-300 mt-2">
            WebGL context was interrupted. Reload or restore to continue exploring the 3D office.
          </p>
          <button
            type="button"
            onClick={() => setContextLost(false)}
            className="mt-4 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-sm hover:bg-emerald-400 transition-colors"
          >
            Restore 3D Scene
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="w-full h-full relative"
      data-testid="office-3d-viewport"
      data-software-gl={isSoftwareGl ? 'true' : 'false'}
    >
      {/* Dedicated stable portal container for @react-three/drei <Html> labels & bubbles */}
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
            far: 120,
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
          <color attach="background" args={['#111827']} />
          <fog attach="fog" args={['#111827', 36, 74]} />

          <StudioEnvironment />

          {/* Soft ambient hemisphere fill (cool sky / muted studio ground) */}
          <hemisphereLight args={['#dbeafe', '#334155', 0.76]} />

          {/* Warm architectural key light casting crisp shadows */}
          <directionalLight
            position={[14, 22, 13]}
            intensity={1.45}
            color="#fff7ed"
            castShadow={!isSoftwareGl}
            shadow-mapSize-width={2048}
            shadow-mapSize-height={2048}
            shadow-camera-near={4}
            shadow-camera-far={54}
            shadow-camera-left={-12}
            shadow-camera-right={12}
            shadow-camera-top={12}
            shadow-camera-bottom={-12}
            shadow-bias={-0.0004}
            shadow-normalBias={0.025}
          />

          {/* Subtle cool rim light from back-left to outline voxel edges */}
          <directionalLight
            position={[-13, 11, -11]}
            intensity={0.52}
            color="#93c5fd"
          />

          {/* 16x16 Voxel Baseplate Floor & Zone Mats */}
          <VoxelFloorPlatform activeAgentIds={flowEvaluation.activeAgentIds} />

          {/* Low Cutaway Architectural Perimeter Walls */}
          <VoxelLowWalls />

          {/* 4 Color-Coded Workstations */}
          {WORKSTATIONS.map((station) => (
            <VoxelWorkstation
              key={station.id}
              station={station}
              isSelected={selectedStation === station.id}
              isActive={flowEvaluation.activeAgentIds.includes(station.id)}
              onSelect={onSelectStation}
              portalRef={portalRef}
            />
          ))}

          {/* 4 Articulated Voxel Character Avatars */}
          {WORKSTATIONS.map((station) => (
            <VoxelAvatar
              key={`avatar-${station.id}`}
              station={station}
              isReception={station.id === 'reception'}
              flowElapsedRef={flowElapsedRef}
              bubbleText={flowEvaluation.bubbles[station.id]}
              isActive={flowEvaluation.activeAgentIds.includes(station.id)}
              onSelect={onSelectStation}
              portalRef={portalRef}
            />
          ))}

          {/* Procedural Voxel Office Plants */}
          {PLANT_LOCATIONS.map((plant, idx) => (
            <VoxelPlant key={`plant-${idx}`} position={plant.pos} scale={plant.scale} />
          ))}

          {/* Constrained OrbitControls & Smooth Preset Transitions */}
          <SceneController
            cameraPreset={cameraPreset}
            cameraRequestNonce={cameraRequestNonce}
            customFocusTarget={customFocusTarget}
            isFlowRunning={isFlowRunning}
            onAdvanceFlow={onAdvanceFlow}
            isSoftwareGl={isSoftwareGl}
          />
        </Canvas>
      )}
    </div>
  );
};
