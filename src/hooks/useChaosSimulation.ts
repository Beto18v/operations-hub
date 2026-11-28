import { useCallback, useEffect, useRef, useState } from 'react';
import type { Locale } from '../i18n/translations';
import type {
  CameraPresetId,
  ChaosKey,
  DefenseKey,
  SimulationEngineState,
  SimulationHudSnapshot,
} from '../types/simulation';
import {
  createInitialEngineState,
  extractHudSnapshot,
  setSimulationLocale,
  stepSimulation,
  toggleChaosFlag,
  toggleDefenseFlag,
  unleashFullChaos,
} from '../utils/simulationEngine';

export interface UseChaosSimulationResult {
  simRef: React.MutableRefObject<SimulationEngineState>;
  hud: SimulationHudSnapshot;
  cameraPreset: CameraPresetId;
  cameraRequestNonce: number;
  selectCameraPreset: (preset: CameraPresetId) => void;
  toggleChaos: (key: ChaosKey) => void;
  toggleDefense: (key: DefenseKey) => void;
  triggerFullChaos: () => void;
  resetOffice: () => void;
  advanceSimulation: (dtSeconds: number) => void;
}

export function useChaosSimulation(locale: Locale): UseChaosSimulationResult {
  const simRef = useRef<SimulationEngineState | null>(null);
  if (!simRef.current) {
    simRef.current = createInitialEngineState(4242, locale);
  }
  const typedSimRef = simRef as React.MutableRefObject<SimulationEngineState>;

  const [hud, setHud] = useState<SimulationHudSnapshot>(() =>
    extractHudSnapshot(typedSimRef.current),
  );
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('overview');
  const [cameraRequestNonce, setCameraRequestNonce] = useState(0);
  const lastHudSyncRef = useRef<number>(0);

  const syncHudImmediate = useCallback(() => {
    lastHudSyncRef.current = performance.now();
    setHud(extractHudSnapshot(typedSimRef.current));
  }, [typedSimRef]);

  useEffect(() => {
    if (typedSimRef.current.locale !== locale) {
      setSimulationLocale(typedSimRef.current, locale);
      syncHudImmediate();
    }
  }, [locale, typedSimRef, syncHudImmediate]);

  const selectCameraPreset = useCallback((preset: CameraPresetId) => {
    setCameraPreset(preset);
    setCameraRequestNonce((n) => n + 1);
  }, []);

  const toggleChaos = useCallback(
    (key: ChaosKey) => {
      toggleChaosFlag(typedSimRef.current, key);
      syncHudImmediate();
    },
    [typedSimRef, syncHudImmediate],
  );

  const toggleDefense = useCallback(
    (key: DefenseKey) => {
      toggleDefenseFlag(typedSimRef.current, key);
      syncHudImmediate();
    },
    [typedSimRef, syncHudImmediate],
  );

  const triggerFullChaos = useCallback(() => {
    unleashFullChaos(typedSimRef.current);
    setCameraPreset('overview');
    setCameraRequestNonce((n) => n + 1);
    syncHudImmediate();
  }, [typedSimRef, syncHudImmediate]);

  const resetOffice = useCallback(() => {
    typedSimRef.current = createInitialEngineState(4242, locale);
    setCameraPreset('overview');
    setCameraRequestNonce((n) => n + 1);
    syncHudImmediate();
  }, [typedSimRef, syncHudImmediate, locale]);

  const advanceSimulation = useCallback(
    (dtSeconds: number) => {
      const state = typedSimRef.current;
      const prevHealth = state.health;
      const prevLogCount = state.nextLogId;
      const prevTasks = state.telemetry.tasksCompleted;

      stepSimulation(state, dtSeconds);

      const now = performance.now();
      const hasDiscreteChange =
        prevHealth !== state.health ||
        prevLogCount !== state.nextLogId ||
        prevTasks !== state.telemetry.tasksCompleted;

      if (hasDiscreteChange || now - lastHudSyncRef.current >= 110) {
        lastHudSyncRef.current = now;
        setHud(extractHudSnapshot(state));
      }
    },
    [typedSimRef],
  );

  return {
    simRef: typedSimRef,
    hud,
    cameraPreset,
    cameraRequestNonce,
    selectCameraPreset,
    toggleChaos,
    toggleDefense,
    triggerFullChaos,
    resetOffice,
    advanceSimulation,
  };
}
