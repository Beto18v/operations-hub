import React from 'react';

export interface LabPageProps {
  onNavigate: (to: string) => void;
}

type LazyLabComponent = React.LazyExoticComponent<React.ComponentType<LabPageProps>>;

/**
 * Lazy-loaded simulator registry keyed by `LabDefinition.id`.
 * Keeps Three.js / R3F bundles out of the `/` Hub initial payload.
 */
export const LAB_REGISTRY: Record<string, LazyLabComponent> = {
  'chaos-lab': React.lazy(() => import('../pages/ChaosLabPage')),
};
