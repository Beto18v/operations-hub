import type { Locale } from '../i18n/translations';

export type LabStatus = 'live' | 'next' | 'upcoming';

export interface LocalizedLabCopy {
  title: string;
  subtitle: string;
  description: string;
  simulates: string[];
  tags: string[];
}

export interface LabDefinition {
  id: string;
  order: string;
  route: string;
  status: LabStatus;
  accentColor: 'emerald' | 'sky' | 'amber' | 'violet';
  copy: Record<Locale, LocalizedLabCopy>;
}

/**
 * Single source of truth for all simulators in AI Engineering Operations Hub.
 * To add a new lab:
 * 1. Create src/pages/<LabName>Page.tsx wrapped in LabViewportShell.
 * 2. Set status: 'live' on its entry below.
 * 3. Register its lazy import in src/labs/registry.ts.
 */
export const LABS: readonly LabDefinition[] = [
  {
    id: 'chaos-lab',
    order: '01',
    route: '/chaos',
    status: 'live',
    accentColor: 'emerald',
    copy: {
      es: {
        title: 'Agent Chaos Lab',
        subtitle: 'Ingeniería del caos y resiliencia multi-agente en 3D',
        description:
          'Inyecta picos de tráfico, bucles infinitos, cascadas de alucinaciones y caídas de API externa mientras activas defensas en tiempo real.',
        simulates: [
          'Cola Redis y rate-limiting ante picos de carga en Intake',
          'Corte automático de bucles recursivos (Loop & Budget Breaker)',
          'Guardrails de esquema JSON en el Núcleo y bypass de Auto-Recuperación',
        ],
        tags: ['Three.js 3D', 'Chaos Engineering', 'Circuit Breaker'],
      },
      en: {
        title: 'Agent Chaos Lab',
        subtitle: '3D multi-agent chaos engineering & resilience simulator',
        description:
          'Inject traffic spikes, infinite loops, hallucination cascades, and external API outages while hot-swapping defenses live.',
        simulates: [
          'Redis queuing and rate-limiting under Intake traffic bursts',
          'Recursive handoff loop & token-burn circuit breaker (3x limit)',
          'Strict JSON Schema Guardrails and Self-Healing fallback routing',
        ],
        tags: ['Three.js 3D', 'Chaos Engineering', 'Circuit Breaker'],
      },
    },
  },
  {
    id: 'patch-graph',
    order: '02',
    route: '/patchgraph',
    status: 'next',
    accentColor: 'sky',
    copy: {
      es: {
        title: 'PatchGraph Self-Healing',
        subtitle: 'Grafo dinámico de enrutamiento y recuperación automática',
        description:
          'Visualiza cómo un grafo de agentes reconfigura rutas, degrada modelos y aísla nodos enfermos sin detener el flujo de producción.',
        simulates: [
          'Detección de nodos degradados y failover automático entre LLMs',
          'Re-enrutamiento de grafos DAG con presupuesto de latencia',
          'Comparativa visual entre topología estática y grafo auto-curativo',
        ],
        tags: ['DAG Routing', 'Model Failover', 'Self-Healing'],
      },
      en: {
        title: 'PatchGraph Self-Healing',
        subtitle: 'Dynamic agent graph routing & automated recovery',
        description:
          'Watch an agent execution graph reroute traffic, downgrade models gracefully, and quarantine failing nodes without dropping SLAs.',
        simulates: [
          'Degraded node detection and automated multi-model failover',
          'Latency-budgeted DAG path recomputation under partial outages',
          'Side-by-side comparison of static vs. self-healing topologies',
        ],
        tags: ['DAG Routing', 'Model Failover', 'Self-Healing'],
      },
    },
  },
  {
    id: 'queues-storm',
    order: '03',
    route: '/queues',
    status: 'upcoming',
    accentColor: 'amber',
    copy: {
      es: {
        title: 'Queues & Rate-Limit Storm',
        subtitle: 'Backpressure, DLQs y tormentas de reintentos 429',
        description:
          'Simula cómo los reintentos sin jitter amplifican caídas en proveedores de LLM y cómo estabilizar el sistema con colas y backoff.',
        simulates: [
          'Thundering herd y tormentas de HTTP 429 en proveedores LLM',
          'Exponential backoff con jitter vs. reintentos ingenuos',
          'Dead Letter Queues (DLQ) y drenado controlado de backlog',
        ],
        tags: ['Backpressure', 'Rate Limits', 'DLQ & Jitter'],
      },
      en: {
        title: 'Queues & Rate-Limit Storm',
        subtitle: 'Backpressure, DLQs & 429 retry storms',
        description:
          'See how naive retries amplify upstream LLM outages into thundering herds, and how jittered backoff and DLQs restore stability.',
        simulates: [
          'Thundering herd amplification under provider HTTP 429 limits',
          'Exponential backoff with jitter vs. unthrottled retries',
          'Dead Letter Queue isolation and controlled backlog draining',
        ],
        tags: ['Backpressure', 'Rate Limits', 'DLQ & Jitter'],
      },
    },
  },
  {
    id: 'rag-cache',
    order: '04',
    route: '/rag-cache',
    status: 'upcoming',
    accentColor: 'violet',
    copy: {
      es: {
        title: 'RAG Latency & Cache',
        subtitle: 'Caché semántica, retrieval híbrido y presupuesto p95',
        description:
          'Explora el impacto en latencia p95 y costo por consulta al combinar caché semántica, re-ranking y fallback de embeddings.',
        simulates: [
          'Hit-rate de caché semántica vs. vector search completo',
          'Degradación de latencia p95 en picos de embeddings y rerankers',
          'Ahorro en costo de tokens y tiempo de respuesta end-to-end',
        ],
        tags: ['Semantic Cache', 'p95 Latency', 'Hybrid RAG'],
      },
      en: {
        title: 'RAG Latency & Cache',
        subtitle: 'Semantic caching, hybrid retrieval & p95 latency budgets',
        description:
          'Inspect p95 latency and per-query cost trade-offs when combining semantic caching, reranking, and embedding fallbacks.',
        simulates: [
          'Semantic cache hit-rate vs. full vector store + rerank pipeline',
          'p95 tail-latency spikes under concurrent retrieval bursts',
          'End-to-end token cost and response-time optimization',
        ],
        tags: ['Semantic Cache', 'p95 Latency', 'Hybrid RAG'],
      },
    },
  },
] as const;

export function getLabByRoute(pathname: string): LabDefinition | undefined {
  return LABS.find((lab) => lab.route === pathname);
}

export function getPrimaryLiveLab(): LabDefinition {
  return LABS.find((lab) => lab.status === 'live') ?? LABS[0];
}
