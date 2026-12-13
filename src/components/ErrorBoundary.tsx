import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  fallbackDescription?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class RouteErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Unexpected rendering error.',
    };
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[50vh] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-card border border-border rounded-xl p-6 text-center space-y-4 shadow-sm">
            <AlertTriangle className="h-9 w-9 text-amber-500 mx-auto" />
            <div className="space-y-1">
              <h2 className="text-base font-bold text-foreground">
                {this.props.fallbackTitle || 'Something went wrong in this workspace'}
              </h2>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {this.props.fallbackDescription || this.state.message}
              </p>
            </div>
            <div className="flex items-center justify-center gap-2">
              <Button size="sm" onClick={this.handleReset} className="gap-1.5 text-xs">
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Workspace
              </Button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
