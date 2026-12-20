'use client';

import React from 'react';
import * as Sentry from '@sentry/nextjs';
import { logger } from '@/lib/logger';

interface WidgetErrorBoundaryProps {
  name: string;
  fallback?: React.ReactNode;
  children?: React.ReactNode;
}

interface WidgetErrorBoundaryState {
  hasError: boolean;
}

export default class WidgetErrorBoundary extends React.Component<
  WidgetErrorBoundaryProps,
  WidgetErrorBoundaryState
> {
  state: WidgetErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): WidgetErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    logger.error(`Widget boundary caught error in ${this.props.name}`, {
      error,
      componentStack: info.componentStack,
    });
    Sentry.captureException(error, {
      tags: { widget: this.props.name },
    });
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}
