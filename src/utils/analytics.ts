declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export type AnalyticsEventName =
  | 'launch_lab'
  | 'preview_upcoming_lab'
  | 'language_change'
  | 'outbound_ecosystem_click';

const GA_MEASUREMENT_ID = import.meta.env.VITE_GA_MEASUREMENT_ID?.trim();

let initialized = false;

function isLocalhost(): boolean {
  if (typeof window === 'undefined') return true;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

function isAnalyticsEnabled(): boolean {
  return Boolean(GA_MEASUREMENT_ID) && !isLocalhost() && typeof window !== 'undefined';
}

/**
 * Dynamically injects Google Analytics 4 (gtag.js) when VITE_GA_MEASUREMENT_ID
 * is configured in a non-localhost environment.
 */
export function initAnalytics(): void {
  if (initialized || !isAnalyticsEnabled() || !GA_MEASUREMENT_ID) {
    return;
  }
  initialized = true;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args);
  };

  window.gtag('js', new Date());
  window.gtag('config', GA_MEASUREMENT_ID, {
    send_page_view: false,
  });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_MEASUREMENT_ID)}`;
  document.head.appendChild(script);
}

/**
 * Tracks a SPA route navigation in GA4.
 */
export function trackPageView(path: string, title?: string): void {
  if (!isAnalyticsEnabled() || typeof window.gtag !== 'function') {
    return;
  }

  window.gtag('event', 'page_view', {
    page_path: path,
    page_location: window.location.href,
    page_title: title ?? document.title,
  });
}

/**
 * Tracks a structured product interaction event in GA4.
 */
export function trackEvent(
  eventName: AnalyticsEventName,
  params?: Record<string, string | number | boolean>
): void {
  if (!isAnalyticsEnabled() || typeof window.gtag !== 'function') {
    return;
  }

  window.gtag('event', eventName, params);
}
