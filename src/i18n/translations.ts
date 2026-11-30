import type {
  AgentStatus,
  CameraPresetId,
  ChaosKey,
  DefenseKey,
  StationId,
  SystemHealth,
} from '../types/simulation';

export type Locale = 'es' | 'en';

export const DEFAULT_LOCALE: Locale = 'es';
export const LOCALE_STORAGE_KEY = 'acl_locale_v1';

export interface TranslationDictionary {
  meta: {
    title: string;
    description: string;
  };
  header: {
    brandTitle: string;
    brandSubtitle: string;
    backToHub: string;
    backToHubAria: string;
    metricsAria: string;
    uptime: string;
    tokensBurned: string;
    tasksCompleted: string;
    chaosIndex: string;
    cameraAria: string;
    languageAria: string;
    openPanelAria: string;
    collapsePanelAria: string;
  };
  cameras: Record<CameraPresetId, string>;
  health: Record<SystemHealth, string>;
  panel: {
    title: string;
    baselineStatus: string;
    activeStatus: (faults: number, defenses: number) => string;
    chaosSectionAria: string;
    chaosSectionTitle: string;
    activeCounter: (count: number) => string;
    injectLabel: string;
    injectedLabel: string;
    unleashFullChaos: string;
    resetOffice: string;
    defensesSectionAria: string;
    defensesSectionTitle: string;
    hotSwappable: string;
    liveLogAria: string;
    liveLogTitle: string;
    panelAria: string;
  };
  chaosControls: Record<
    ChaosKey,
    {
      label: string;
      effect: string;
    }
  >;
  defenseControls: Record<
    DefenseKey,
    {
      label: string;
      detail: string;
    }
  >;
  stations: Record<
    StationId,
    {
      name: string;
      subtitle: string;
      offlineSubtitle: string;
    }
  >;
  core: {
    name: string;
    subtitle: string;
  };
  agentStatuses: Record<AgentStatus, string>;
  agentBubbles: {
    idle: string;
    processing: string;
    overloaded: (backlog: number) => string;
    retrying: (count: number) => string;
    blockedApi: string;
    recovering: string;
    redisBuffered: string;
    escalated: string;
    hallucinating: string;
    schemaVerified: string;
    badPayload: string;
    starved: string;
    fallbackActive: string;
  };
  coreAlerts: {
    badPayload: string;
    blockedJson: string;
    loopBroken: string;
  };
  viewport: {
    pausedTitle: string;
    pausedBody: string;
    restoreButton: string;
  };
  funnelLinks: {
    learnConcepts: string;
    productionAgents: string;
    navAria: string;
  };
  hub: {
    metaTitle: string;
    metaDescription: string;
    brandName: string;
    brandTagline: string;
    heroBadge: string;
    heroTitleLead: string;
    heroTitleAccent: string;
    heroSubtitle: string;
    launchPrimaryCta: string;
    exploreTimelineCta: string;
    timelineTitle: string;
    timelineSubtitle: string;
    statusLabels: {
      live: string;
      next: string;
      upcoming: string;
    };
    openLabCta: string;
    previewLabCta: string;
    ecosystemCourseLabel: string;
    ecosystemPortfolioLabel: string;
    footerNote: string;
  };
  upcomingModal: {
    closeAria: string;
    simulatesTitle: string;
    expectedSignalsTitle: string;
    newsletterCta: string;
    newsletterHint: string;
    closeButton: string;
  };
  logs: {
    tags: {
      system: string;
      core: string;
      chaos: string;
      alert: string;
      queue: string;
      guardrail: string;
      selfHeal: string;
      breaker: string;
    };
    systemOnline: string;
    coreNominal: string;
    trafficSpikeBuffered: string;
    trafficSpikeFlood: string;
    loopArmed: string;
    loopSurging: string;
    hallucinationGuarded: string;
    hallucinationInjected: string;
    apiOutage: string;
    selfHealBypassActive: string;
    chaosCleared: (label: string) => string;
    fullChaosUnleashed: string;
    redisQueueEnabled: string;
    guardrailsEnabled: string;
    selfHealRerouting: string;
    selfHealArmed: string;
    breakerTripped: string;
    breakerArmed: string;
    defenseDisabled: (label: string) => string;
    blockedInvalidJson: string;
    badPayloadExecuted: string;
    recursiveLoopRetry: (count: number) => string;
    circularHandoffHalted: string;
  };
}

export const TRANSLATIONS: Record<Locale, TranslationDictionary> = {
  es: {
    meta: {
      title: 'Agent Chaos Lab — Simulador 3D de Resiliencia para Agentes de IA',
      description:
        'Simulador interactivo 3D de ingeniería del caos y resiliencia para arquitecturas de agentes de IA en producción. Inyecta fallos y activa defensas en vivo.',
    },
    header: {
      brandTitle: 'AGENT CHAOS LAB',
      brandSubtitle: 'Simulador 3D de Resiliencia para Agentes de IA',
      backToHub: 'Hub',
      backToHubAria: 'Volver al hub de simuladores',
      metricsAria: 'Telemetría del sistema en tiempo real',
      uptime: 'Uptime del Sistema',
      tokensBurned: 'Tokens Quemados',
      tasksCompleted: 'Tareas Completadas',
      chaosIndex: 'Índice de Caos',
      cameraAria: 'Vistas de cámara',
      languageAria: 'Selector de idioma',
      openPanelAria: 'Abrir consola de caos y resiliencia',
      collapsePanelAria: 'Contraer consola de caos y resiliencia',
    },
    cameras: {
      overview: 'Vista General',
      core: 'Núcleo',
      intake: 'Entrada',
      tools: 'Herramientas',
    },
    health: {
      healthy: 'Sano',
      stressed: 'En tensión',
      critical: 'Crítico',
    },
    panel: {
      title: 'Consola de Caos y Resiliencia',
      baselineStatus: 'Estado base sano · Inyecta fallos abajo',
      activeStatus: (faults, defenses) =>
        `${faults} ${faults === 1 ? 'fallo activo' : 'fallos activos'} · ${defenses}/4 defensas activas`,
      chaosSectionAria: 'Controles de inyección de caos',
      chaosSectionTitle: 'Inyección de Caos',
      activeCounter: (count) => `${count}/4 Activos`,
      injectLabel: 'Inyectar',
      injectedLabel: 'ACTIVO',
      unleashFullChaos: 'DESATAR CAOS TOTAL',
      resetOffice: 'Reiniciar Oficina',
      defensesSectionAria: 'Defensas de arquitectura en vivo',
      defensesSectionTitle: 'Defensas de Arquitectura',
      hotSwappable: 'En caliente',
      liveLogAria: 'Registro del sistema en vivo',
      liveLogTitle: 'Registro en Vivo',
      panelAria: 'Consola de caos, defensas y registro en vivo',
    },
    chaosControls: {
      trafficSpike: {
        label: 'Pico de Tráfico (Avalancha)',
        effect: 'Inunda Entrada con ráfagas de payloads entrantes',
      },
      infiniteLoop: {
        label: 'Bucle Infinito de Agentes',
        effect: 'Rebote Entrada ↔ Razonamiento y humo en el Núcleo',
      },
      hallucinationCascade: {
        label: 'Cascada de Alucinaciones',
        effect: 'Inyecta payloads JSON corruptos en carmesí',
      },
      killExternalApi: {
        label: 'Caída de API Externa',
        effect: 'Apaga Motor de Herramientas y frena el flujo',
      },
    },
    defenseControls: {
      redisQueue: {
        label: 'Cola Redis y Rate-Limiter',
        detail: 'Alinea la congestión en una fila ordenada antes del Núcleo',
      },
      schemaGuardrails: {
        label: 'Guardrails de Esquema Estricto',
        detail: 'Escanea y sanea payloads corruptos al entrar al Núcleo',
      },
      selfHealing: {
        label: 'Auto-Recuperación y Fallbacks',
        detail: 'Activa desvío directo Núcleo → Entrega ante caídas',
      },
      loopBreaker: {
        label: 'Corte de Bucle y Presupuesto',
        detail: 'Detiene reintentos circulares al 3.º y disipa el humo',
      },
    },
    stations: {
      intake: {
        name: 'Entrada',
        subtitle: 'WhatsApp / Web',
        offlineSubtitle: 'SIN CONEXIÓN',
      },
      reasoning: {
        name: 'Razonamiento',
        subtitle: 'RAG / LLM',
        offlineSubtitle: 'SIN CONEXIÓN',
      },
      tools: {
        name: 'Motor de Herramientas',
        subtitle: 'APIs / Webhooks',
        offlineSubtitle: 'SIN CONEXIÓN (503)',
      },
      delivery: {
        name: 'Entrega',
        subtitle: 'CRM / Calendario',
        offlineSubtitle: 'SIN CONEXIÓN',
      },
    },
    core: {
      name: 'Núcleo · Orquestador',
      subtitle: 'Orquestador Central',
    },
    agentStatuses: {
      Idle: 'En espera',
      Processing: 'Procesando',
      'Overloaded!': 'Sobrecargado',
      'Retrying...': 'Sobrecargado',
      Blocked: 'Sobrecargado',
      'Rerouting...': 'Recuperando',
    },
    agentBubbles: {
      idle: 'En espera',
      processing: 'Procesando',
      overloaded: (backlog) => `Sobrecargado (${backlog} en cola)`,
      retrying: (count) => `Bucle · Reintento x${count}`,
      blockedApi: 'Bloqueado (API 503)',
      recovering: 'Recuperando · Desvío',
      redisBuffered: 'Procesando · Cola Redis',
      escalated: 'Recuperando · Límite 3x',
      hallucinating: 'Sobrecargado · Alucinación',
      schemaVerified: 'Procesando · Esquema OK',
      badPayload: '¡PAYLOAD CORRUPTO!',
      starved: 'En espera (0/s)',
      fallbackActive: 'Recuperando · Fallback',
    },
    coreAlerts: {
      badPayload: '¡PAYLOAD CORRUPTO EJECUTADO!',
      blockedJson: 'JSON inválido bloqueado y saneado',
      loopBroken: 'Bucle cortado en 3 reintentos',
    },
    viewport: {
      pausedTitle: 'Visor 3D en pausa',
      pausedBody:
        'Se interrumpió el contexto WebGL. Restaura la vista para continuar la simulación.',
      restoreButton: 'Restaurar visor 3D',
    },
    funnelLinks: {
      learnConcepts: 'Aprender los conceptos',
      productionAgents: '¿Agentes listos para producción?',
      navAria: 'Recursos relacionados',
    },
    hub: {
      metaTitle: 'AI Engineering Operations Hub — Simuladores 3D de IA en Producción',
      metaDescription:
        'Suite interactiva de simuladores visuales 3D para ingeniería de agentes de IA en producción.',
      brandName: 'AI OPERATIONS HUB',
      brandTagline: 'Simuladores Visuales de IA en Producción',
      heroBadge: 'Suite Interactiva 3D · Lab 01 en vivo',
      heroTitleLead: 'Entrena tu criterio de ',
      heroTitleAccent: 'IA en producción',
      heroSubtitle:
        'Visualiza en 3D cómo fallan los sistemas multi-agente bajo estrés real —picos de tráfico, bucles infinitos, alucinaciones y caídas de API— y activa defensas en vivo.',
      launchPrimaryCta: 'Lanzar Simulación · Lab 01',
      exploreTimelineCta: 'Ver hoja de ruta',
      timelineTitle: 'Hoja de ruta de simuladores',
      timelineSubtitle:
        'Cada laboratorio aísla un patrón crítico de arquitectura para sistemas de IA resilientes.',
      statusLabels: {
        live: 'En vivo',
        next: 'Siguiente',
        upcoming: 'Próximamente',
      },
      openLabCta: 'Abrir simulador',
      previewLabCta: 'Ver qué simulará',
      ecosystemCourseLabel: 'Ruta teórica · AI Eng Lab',
      ecosystemPortfolioLabel: 'Portafolio · Nival',
      footerNote: 'Diseñado para visualizar sistemas de IA sin fricción.',
    },
    upcomingModal: {
      closeAria: 'Cerrar vista previa del laboratorio',
      simulatesTitle: 'Qué simulará este laboratorio',
      expectedSignalsTitle: 'Señales y defensas clave',
      newsletterCta: 'Recibir aviso en AI Eng Lab',
      newsletterHint: 'Suscríbete en aienglab.vercel.app cuando publiquemos este módulo.',
      closeButton: 'Cerrar',
    },
    logs: {
      tags: {
        system: 'SISTEMA',
        core: 'NÚCLEO',
        chaos: 'CAOS',
        alert: 'ALERTA',
        queue: 'COLA',
        guardrail: 'GUARDRAIL',
        selfHeal: 'FALLBACK',
        breaker: 'CORTE',
      },
      systemOnline: 'Oficina autónoma en línea · 4 defensas apagadas (modo base)',
      coreNominal:
        'Orquestador enrutando con normalidad entre Entrada, Razonamiento, Herramientas y Entrega',
      trafficSpikeBuffered:
        'Pico de tráfico inyectado · Cola Redis absorbiendo la ráfaga en fila',
      trafficSpikeFlood:
        'Avalancha en Entrada · Congestión sin límite detectada en el piso',
      loopArmed:
        'Bucle infinito detectado · Corte de bucle armado al 3.º reintento',
      loopSurging:
        'Bucle infinito entre Entrada y Razonamiento · Consumo de tokens disparado',
      hallucinationGuarded:
        'Cascada de alucinaciones inyectada · Guardrails escaneando en el Núcleo',
      hallucinationInjected:
        'Cascada de alucinaciones · Payloads JSON carmesí corruptos entrando al flujo',
      apiOutage:
        'Timeout de API en Motor de Herramientas · Endpoint externo caído (503)',
      selfHealBypassActive:
        'Ruta fallback sintetizada · Desvío Núcleo → Entrega activo',
      chaosCleared: (label) => `Fallo desactivado: ${label}`,
      fullChaosUnleashed:
        'CAOS TOTAL DESATADO · Los 4 modos de fallo están activos en simultáneo',
      redisQueueEnabled:
        'Cola Redis activada · Congestión alineada en fila ordenada antes del Núcleo',
      guardrailsEnabled:
        'Guardrails de Esquema Estricto activos · Anillo validador JSON en línea',
      selfHealRerouting:
        'Ruta de auto-recuperación sintetizada · Desviando tareas retenidas hacia Entrega',
      selfHealArmed:
        'Auto-Recuperación armada · Desvío en espera ante caídas de API externa',
      breakerTripped:
        'Corte de Bucle activado en 3 reintentos · Quema descontrolada de tokens detenida',
      breakerArmed:
        'Corte de Bucle y Presupuesto armado · Límite máximo de 3 reintentos circulares',
      defenseDisabled: (label) => `Defensa desactivada: ${label}`,
      blockedInvalidJson:
        'JSON inválido bloqueado · Payload saneado en el anillo del Núcleo',
      badPayloadExecuted:
        '¡PAYLOAD CORRUPTO EJECUTADO! Esquema roto propagado a Motor de Herramientas',
      recursiveLoopRetry: (count) =>
        `Bucle recursivo Entrada ↔ Razonamiento · Reintento #${count}`,
      circularHandoffHalted:
        'Rebote circular detenido al 3.º reintento · Escalado de forma segura',
    },
  },
  en: {
    meta: {
      title: 'Agent Chaos Lab — 3D AI Agent Resilience Simulator',
      description:
        'Interactive 3D chaos engineering and resilience simulator for production AI agent architectures. Inject real-time faults and hot-swap defenses live.',
    },
    header: {
      brandTitle: 'AGENT CHAOS LAB',
      brandSubtitle: 'Autonomous Office Resilience Simulator',
      backToHub: 'Hub',
      backToHubAria: 'Back to simulators hub',
      metricsAria: 'Live system telemetry',
      uptime: 'System Uptime',
      tokensBurned: 'Tokens Burned',
      tasksCompleted: 'Tasks Completed',
      chaosIndex: 'Chaos Index',
      cameraAria: 'Camera presets',
      languageAria: 'Language selector',
      openPanelAria: 'Open chaos and resilience console',
      collapsePanelAria: 'Collapse chaos and resilience console',
    },
    cameras: {
      overview: 'Overview',
      core: 'Core',
      intake: 'Intake',
      tools: 'Tools',
    },
    health: {
      healthy: 'Healthy',
      stressed: 'Stressed',
      critical: 'Critical',
    },
    panel: {
      title: 'Chaos & Resilience Console',
      baselineStatus: 'Baseline healthy · Inject failures below',
      activeStatus: (faults, defenses) =>
        `${faults} active fault${faults === 1 ? '' : 's'} · ${defenses}/4 defenses engaged`,
      chaosSectionAria: 'Chaos injection controls',
      chaosSectionTitle: 'Chaos Injection',
      activeCounter: (count) => `${count}/4 Active`,
      injectLabel: 'Inject',
      injectedLabel: 'INJECTED',
      unleashFullChaos: 'UNLEASH FULL CHAOS',
      resetOffice: 'Reset Office',
      defensesSectionAria: 'Architecture defense toggles',
      defensesSectionTitle: 'Architecture Defenses',
      hotSwappable: 'Hot-swappable',
      liveLogAria: 'Live system event log',
      liveLogTitle: 'Live System Log',
      panelAria: 'Chaos engineering controls and live log',
    },
    chaosControls: {
      trafficSpike: {
        label: 'Traffic Spike (Flood)',
        effect: 'Floods Intake with incoming payload bursts',
      },
      infiniteLoop: {
        label: 'Infinite Agent Loop',
        effect: 'Intake ↔ Reasoning ping-pong + Core smoke',
      },
      hallucinationCascade: {
        label: 'Hallucination Cascade',
        effect: 'Injects corrupted crimson JSON payloads',
      },
      killExternalApi: {
        label: 'Kill External API',
        effect: 'Cuts Tool Engine power & stalls pipeline',
      },
    },
    defenseControls: {
      redisQueue: {
        label: 'Redis Queue & Rate-Limiter',
        detail: 'Aligns floor pileups into an orderly queue before Core',
      },
      schemaGuardrails: {
        label: 'Strict Schema Guardrails',
        detail: 'Scans & sanitizes crimson payloads at Core',
      },
      selfHealing: {
        label: 'Self-Healing & Fallbacks',
        detail: 'Activates direct Core → Delivery bypass route',
      },
      loopBreaker: {
        label: 'Loop & Budget Breaker',
        detail: 'Halts circular retries at 3x & clears smoke',
      },
    },
    stations: {
      intake: {
        name: 'Intake',
        subtitle: 'WhatsApp / Web',
        offlineSubtitle: 'OFFLINE',
      },
      reasoning: {
        name: 'Reasoning',
        subtitle: 'RAG / LLM',
        offlineSubtitle: 'OFFLINE',
      },
      tools: {
        name: 'Tool Engine',
        subtitle: 'APIs / Webhooks',
        offlineSubtitle: 'OFFLINE (503)',
      },
      delivery: {
        name: 'Delivery',
        subtitle: 'CRM / Calendar',
        offlineSubtitle: 'OFFLINE',
      },
    },
    core: {
      name: 'Core · Orchestrator',
      subtitle: 'Central Orchestrator',
    },
    agentStatuses: {
      Idle: 'Idle',
      Processing: 'Processing',
      'Overloaded!': 'Overloaded',
      'Retrying...': 'Overloaded',
      Blocked: 'Overloaded',
      'Rerouting...': 'Recovering',
    },
    agentBubbles: {
      idle: 'Idle',
      processing: 'Processing',
      overloaded: (backlog) => `Overloaded (${backlog} queued)`,
      retrying: (count) => `Looping · Retry x${count}`,
      blockedApi: 'Blocked (API 503)',
      recovering: 'Recovering · Bypass',
      redisBuffered: 'Processing · Redis Queue',
      escalated: 'Recovering · 3x Limit',
      hallucinating: 'Overloaded · Hallucinating',
      schemaVerified: 'Processing · Schema OK',
      badPayload: 'BAD PAYLOAD EXECUTED!',
      starved: 'Idle (0/s)',
      fallbackActive: 'Recovering · Fallback',
    },
    coreAlerts: {
      badPayload: 'BAD PAYLOAD EXECUTED!',
      blockedJson: 'Blocked invalid JSON',
      loopBroken: 'Loop broken @ 3 retries',
    },
    viewport: {
      pausedTitle: '3D Chaos Viewport Paused',
      pausedBody:
        'WebGL context was interrupted. Restore to continue the office resilience simulation.',
      restoreButton: 'Restore 3D Viewport',
    },
    funnelLinks: {
      learnConcepts: 'Learn the concepts',
      productionAgents: 'Need production-ready agents?',
      navAria: 'Related resources',
    },
    hub: {
      metaTitle: 'AI Engineering Operations Hub — 3D Production AI Simulators',
      metaDescription:
        'Interactive suite of 3D visual simulators for production AI agent engineering.',
      brandName: 'AI OPERATIONS HUB',
      brandTagline: 'Production AI Visual Simulators',
      heroBadge: 'Interactive 3D Suite · Lab 01 Live',
      heroTitleLead: 'Master production ',
      heroTitleAccent: 'AI systems',
      heroSubtitle:
        'Watch multi-agent architectures fail under real-world stress in 3D — traffic spikes, infinite loops, hallucinations, and API outages — while hot-swapping defenses live.',
      launchPrimaryCta: 'Launch Simulation · Lab 01',
      exploreTimelineCta: 'Explore roadmap',
      timelineTitle: 'Simulator Roadmap',
      timelineSubtitle:
        'Each lab isolates a critical architectural pattern for resilient production AI systems.',
      statusLabels: {
        live: 'Live',
        next: 'Next',
        upcoming: 'Upcoming',
      },
      openLabCta: 'Open simulator',
      previewLabCta: 'Preview scope',
      ecosystemCourseLabel: 'Theory track · AI Eng Lab',
      ecosystemPortfolioLabel: 'Portfolio · Nival',
      footerNote: 'Built for frictionless AI systems visualization.',
    },
    upcomingModal: {
      closeAria: 'Close lab preview',
      simulatesTitle: 'What this lab will simulate',
      expectedSignalsTitle: 'Key signals & defenses',
      newsletterCta: 'Get notified on AI Eng Lab',
      newsletterHint: 'Join the newsletter at aienglab.vercel.app for release updates.',
      closeButton: 'Close',
    },
    logs: {
      tags: {
        system: 'SYSTEM',
        core: 'CORE',
        chaos: 'CHAOS',
        alert: 'ALERT',
        queue: 'QUEUE',
        guardrail: 'GUARDRAIL',
        selfHeal: 'SELF-HEAL',
        breaker: 'BREAKER',
      },
      systemOnline: 'Autonomous office online · All 4 defenses OFF (baseline mode)',
      coreNominal:
        'Orchestrator routing nominal across Intake, Reasoning, Tools & Delivery',
      trafficSpikeBuffered:
        'Traffic Spike injected · Redis Queue absorbing burst in order',
      trafficSpikeFlood:
        'Traffic Spike flood at Intake · Unbounded floor pileup detected',
      loopArmed: 'Infinite Agent Loop detected · Loop Breaker armed at 3 retries',
      loopSurging:
        'Infinite Agent Loop between Intake & Reasoning · Token burn surging',
      hallucinationGuarded:
        'Hallucination Cascade injected · Schema Guardrails scanning Core',
      hallucinationInjected:
        'Hallucination Cascade · Corrupted crimson JSON payloads entering pipeline',
      apiOutage:
        'API Timeout at Tool Engine · External webhook endpoint offline (503)',
      selfHealBypassActive:
        'Fallback route synthesized · Core → Delivery bypass active',
      chaosCleared: (label) => `Chaos cleared: ${label}`,
      fullChaosUnleashed:
        'FULL CHAOS UNLEASHED · All 4 production failure modes active simultaneously',
      redisQueueEnabled:
        'Redis Queue & Rate-Limiter enabled · Floor heap aligned into buffered queue',
      guardrailsEnabled:
        'Strict Schema Guardrails active · Core JSON validator ring online',
      selfHealRerouting:
        'Fallback route synthesized · Rerouting stalled tasks directly to Delivery',
      selfHealArmed:
        'Self-Healing & Fallbacks armed · Standby bypass ready for API failures',
      breakerTripped:
        'Loop & Budget Breaker tripped after 3 retries · Runaway token burn halted',
      breakerArmed:
        'Loop & Budget Breaker armed · Max 3 circular retries enforced',
      defenseDisabled: (label) => `Defense disabled: ${label}`,
      blockedInvalidJson:
        'Blocked invalid JSON payload · Sanitized at Core ring',
      badPayloadExecuted:
        'BAD PAYLOAD EXECUTED! Corrupted schema propagated to Tool Engine',
      recursiveLoopRetry: (count) =>
        `Recursive handoff loop · Retrying... (x${count})`,
      circularHandoffHalted:
        'Circular handoff halted at 3 retries · Escalated cleanly',
    },
  },
};

export function getTranslations(locale: Locale): TranslationDictionary {
  return TRANSLATIONS[locale] ?? TRANSLATIONS[DEFAULT_LOCALE];
}
