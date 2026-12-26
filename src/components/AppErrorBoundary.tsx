import React from 'react';
import {CustomErrorPage} from '../pages/ErrorPage.tsx';

interface AppErrorBoundaryProps {
  children: React.ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  error: unknown;
  componentStack?: string;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      componentStack: undefined,
    };
  }

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    return {
      hasError: true,
      error,
      componentStack: undefined,
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    this.setState({
      error,
      componentStack: info.componentStack || undefined,
    });
  }

  handleReset = (): void => {
    this.setState({
      hasError: false,
      error: null,
      componentStack: undefined,
    });
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <CustomErrorPage
          error={this.state.error}
          reset={this.handleReset}
          info={
            this.state.componentStack
              ? {componentStack: this.state.componentStack}
              : undefined
          }
        />
      );
    }
    return this.props.children;
  }
}
