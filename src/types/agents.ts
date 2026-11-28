export type AgentId = 'reception' | 'rag' | 'automation' | 'closing';

export type CameraPresetId = 'overview' | 'reception' | 'operations';

export type FlowPhase =
  | 'idle'
  | 'intake'
  | 'walk_to_rag'
  | 'consult_rag'
  | 'walk_to_automation'
  | 'consult_automation'
  | 'walk_to_reception'
  | 'complete';

export type Vec3Tuple = [number, number, number];
export type Vec2Tuple = [number, number];

export interface AvatarAppearance {
  skinColor: string;
  hairColor: string;
  shirtColor: string;
  pantsColor: string;
  shoeColor: string;
  accentColor: string;
  hasGlasses?: boolean;
  hasHeadset?: boolean;
  hairStyle: 'cropped' | 'parted' | 'tall' | 'bob';
}

export interface WorkstationConfig {
  id: AgentId;
  name: string;
  subtitle: string;
  roleSummary: string;
  accentHex: string;
  floorTintHex: string;
  zoneCenter: Vec2Tuple;
  zoneSize: Vec2Tuple;
  deskPosition: Vec3Tuple;
  deskRotationY: number;
  avatarHome: Vec2Tuple;
  avatarHomeYaw: number;
  labelAnchor: Vec3Tuple;
  appearance: AvatarAppearance;
}

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  position: Vec3Tuple;
  target: Vec3Tuple;
}

export interface FlowStepMetadata {
  id: string;
  index: string;
  title: string;
  stationId: AgentId;
  description: string;
  phases: FlowPhase[];
}

export interface FlowBubbleMap {
  reception?: string;
  rag?: string;
  automation?: string;
  closing?: string;
}

export interface FlowEvaluation {
  phase: FlowPhase;
  phaseElapsed: number;
  phaseProgress: number;
  totalElapsed: number;
  totalProgress: number;
  isRunning: boolean;
  isComplete: boolean;
  activeAgentIds: AgentId[];
  receptionPos: Vec2Tuple;
  receptionYaw: number;
  receptionIsWalking: boolean;
  carryingPacket: boolean;
  packetColor: string;
  bubbles: FlowBubbleMap;
  activeStepIndex: number;
}
