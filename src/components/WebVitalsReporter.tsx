'use client';

import * as Sentry from '@sentry/nextjs';
import { useReportWebVitals } from 'next/web-vitals';

const TRACKED_VITALS = new Set(['LCP', 'CLS', 'INP', 'FCP', 'TTFB']);

export default function WebVitalsReporter() {
  useReportWebVitals((metric) => {
    if (!process.env.NEXT_PUBLIC_SENTRY_DSN || !TRACKED_VITALS.has(metric.name)) {
      return;
    }

    Sentry.addBreadcrumb({
      category: 'web-vital',
      message: metric.name,
      level: 'info',
      data: {
        id: metric.id,
        value: metric.name === 'CLS' ? Number(metric.value.toFixed(4)) : Math.round(metric.value),
        rating: metric.rating,
      },
    });
  });

  return null;
}
