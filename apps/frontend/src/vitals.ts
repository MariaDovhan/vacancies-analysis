import { onCLS, onINP, onLCP, Metric } from 'web-vitals';

declare global {
  interface Window {
    __WEB_VITALS__?: Record<string, { value: number; rating: string }>;
  }
}

function recordMetric(metric: Metric): void {
  if (typeof window !== 'undefined') {
    window.__WEB_VITALS__ = window.__WEB_VITALS__ ?? {};
    window.__WEB_VITALS__[metric.name] = {
      value: Number(metric.value.toFixed(2)),
      rating: metric.rating,
    };
  }
  console.info(`[WebVitals] ${metric.name}: ${metric.value.toFixed(2)} (${metric.rating})`);
}

export function initWebVitals(): void {
  onLCP(recordMetric);
  onINP(recordMetric);
  onCLS(recordMetric);
}
