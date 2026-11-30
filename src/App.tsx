import { Suspense } from 'react';
import { getLabByRoute } from './data/labs';
import { LAB_REGISTRY } from './labs/registry';
import { HubPage } from './pages/HubPage';
import { useAppRouter } from './router';

function LabLoadingFallback() {
  return (
    <div className="w-screen h-screen bg-[#0B101B] text-slate-300 flex items-center justify-center">
      <div className="flex items-center gap-3 text-sm font-mono-num">
        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
        <span>Loading 3D Simulator...</span>
      </div>
    </div>
  );
}

export default function App() {
  const { pathname, navigate } = useAppRouter();
  const matchedLab = getLabByRoute(pathname);

  if (matchedLab && matchedLab.status === 'live') {
    const LabComponent = LAB_REGISTRY[matchedLab.id];
    if (LabComponent) {
      return (
        <Suspense fallback={<LabLoadingFallback />}>
          <LabComponent onNavigate={navigate} />
        </Suspense>
      );
    }
  }

  return <HubPage onNavigate={navigate} />;
}
