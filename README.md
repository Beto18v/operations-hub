# Agent Chaos Lab

Simulador interactivo 3D de ingeniería del caos y resiliencia para arquitecturas de agentes de IA en producción, construido con React, TypeScript, Three.js (`@react-three/fiber`) y Tailwind CSS.

## Requisitos

- Node.js 20+
- `pnpm`

## Desarrollo local

```powershell
pnpm install
pnpm dev
```

La aplicación se levanta en `http://localhost:3000`.

## Scripts útiles

- `pnpm lint`: verifica tipos con `tsc --noEmit`.
- `pnpm test`: ejecuta los tests unitarios de la simulación (`simulationEngine.test.ts`).
- `pnpm build`: genera el build de producción en `dist/`.
- `pnpm preview`: previsualiza el build de producción.

## Grabar demo en video

Con `pnpm dev` corriendo en `http://localhost:3000`:

```powershell
pnpm exec playwright install chromium
node record-demo.mjs
```
