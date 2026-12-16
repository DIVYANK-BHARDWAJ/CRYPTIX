import * as React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected interface error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="obsidian-grid-bg flex min-h-screen items-center justify-center p-6">
          <div className="w-full max-w-md rounded-lg border border-[#E05252]/40 bg-[#111111] p-6 text-center shadow-xl">
            <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-[#E05252]" />
            <h2 className="font-display text-lg font-semibold text-[#F4F1E8]">
              Interface Fault Detected
            </h2>
            <p className="mt-2 text-sm text-[#A5A5A5]">{this.state.message}</p>
            <Button
              className="mt-5"
              variant="secondary"
              onClick={() => window.location.reload()}
            >
              <RotateCcw className="h-4 w-4" />
              Reload Application
            </Button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
