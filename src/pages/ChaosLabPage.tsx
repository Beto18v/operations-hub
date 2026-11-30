import React, { useState } from 'react';
import { ChaosOfficeScene } from '../components/ChaosOfficeScene';
import { LabViewportShell } from '../components/LabViewportShell';
import { TelemetryHUD } from '../components/TelemetryHUD';
import { useChaosSimulation } from '../hooks/useChaosSimulation';
import { useI18n } from '../i18n/useI18n';
import type { LabPageProps } from '../labs/registry';

export const ChaosLabPage: React.FC<LabPageProps> = ({ onNavigate }) => {
  const [panelOpen, setPanelOpen] = useState(true);
  const { locale, setLocale, t } = useI18n();
  const {
    simRef,
    hud,
    cameraPreset,
    cameraRequestNonce,
    selectCameraPreset,
    toggleChaos,
    toggleDefense,
    triggerFullChaos,
    resetOffice,
    advanceSimulation,
  } = useChaosSimulation(locale);

  const activeChaosList = Object.entries(hud.chaos)
    .filter(([, on]) => on)
    .map(([k]) => k)
    .join(',');

  const activeDefenseList = Object.entries(hud.defenses)
    .filter(([, on]) => on)
    .map(([k]) => k)
    .join(',');

  return (
    <LabViewportShell
      route="/chaos"
      title={t.meta.title}
      data-locale={locale}
      data-health={hud.health}
      data-chaos-index={hud.telemetry.chaosIndex}
      data-uptime={hud.telemetry.uptimePct.toFixed(1)}
      data-tasks-completed={hud.telemetry.tasksCompleted}
      data-active-chaos={activeChaosList || 'none'}
      data-active-defenses={activeDefenseList || 'none'}
      data-camera-preset={cameraPreset}
    >
      <main className="w-full h-full">
        <ChaosOfficeScene
          simRef={simRef}
          hud={hud}
          cameraPreset={cameraPreset}
          cameraRequestNonce={cameraRequestNonce}
          onAdvanceSimulation={advanceSimulation}
          t={t}
        />
      </main>

      <TelemetryHUD
        hud={hud}
        cameraPreset={cameraPreset}
        panelOpen={panelOpen}
        locale={locale}
        t={t}
        onChangeLocale={setLocale}
        onTogglePanel={setPanelOpen}
        onSelectCameraPreset={selectCameraPreset}
        onToggleChaos={toggleChaos}
        onToggleDefense={toggleDefense}
        onTriggerFullChaos={triggerFullChaos}
        onResetOffice={resetOffice}
        onBackToHub={() => onNavigate('/')}
      />
    </LabViewportShell>
  );
};

export default ChaosLabPage;
