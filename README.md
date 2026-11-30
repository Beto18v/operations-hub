# AI Engineering Operations Hub

Suite interactiva de simuladores visuales 3D para arquitectura y resiliencia de sistemas de IA en producción (`https://aiengoperations.vercel.app`), construida con React, TypeScript, Three.js (`@react-three/fiber`), Vite y Tailwind CSS.

## Ecosistema

- **Hub de Simuladores:** `https://aiengoperations.vercel.app/`
- **Ruta teórica / Newsletter:** `https://aienglab.vercel.app/`
- **Portafolio:** `https://nival.is-a.dev/`

## Rutas actuales

- `/` — Hub principal con Hero de lanzamiento rápido, línea de tiempo visual (`live` / `next` / `upcoming`) y selector de idioma (`es` / `en`).
- `/chaos` — **Lab 01: Agent Chaos Lab**, simulador 3D de ingeniería del caos y defensas en tiempo real (cargado bajo demanda con `React.lazy`).

## Cómo agregar un nuevo Lab ("Plug & Play")

1. Crea la página del simulador en `src/pages/<LabName>Page.tsx` envuelta en [`LabViewportShell`](src/components/LabViewportShell.tsx) (aísla el viewport `h-screen w-screen overflow-hidden select-none`, actualiza `<title>` y registra `page_view`).
2. Actualiza su entrada en [`src/data/labs.ts`](src/data/labs.ts) con `status: 'live'` y su `route`.
3. Registra su importación dinámica en [`src/labs/registry.ts`](src/labs/registry.ts).

## Requisitos

- Node.js 20+
- `pnpm`

## Desarrollo local

```powershell
pnpm install
pnpm dev
```

La aplicación se levanta en `http://localhost:3000`.

### Variables de entorno (opcional)

Copia `.env.example` a `.env` si deseas habilitar Google Analytics 4 en despliegues:

```env
VITE_GA_MEASUREMENT_ID=G-XXXXXXXXXX
```

*(En `localhost` no se envían eventos a GA4).*

## Scripts útiles

- `pnpm lint`: verifica tipos con `tsc --noEmit`.
- `pnpm test`: ejecuta los tests unitarios de la simulación (`simulationEngine.test.ts`).
- `pnpm build`: genera el build de producción en `dist/`.
- `pnpm preview`: previsualiza el build de producción.

## Grabar demo en video

Con `pnpm dev` corriendo en `http://localhost:3000` (el script navega a `/chaos`):

```powershell
pnpm exec playwright install chromium
node record-demo.mjs
```
