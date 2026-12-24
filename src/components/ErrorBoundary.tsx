import React from 'react';
import { Link } from 'react-router-dom';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let message = 'Something went wrong while loading this page.';
    if (error.message && error.message.toLowerCase().includes('quota exceeded')) {
      message = 'Daily cloud database quota has been reached. Please try again after midnight Pacific.';
    } else if (error.message && error.message.toLowerCase().includes('permission')) {
      message = 'You do not have permission to view this resource. Please sign in with an authorized administrator account.';
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error): void {
    console.error('Application ErrorBoundary caught error:', error);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F5F2] px-6 py-16 text-center text-[#1C1B19]">
          <p className="text-xs font-semibold tracking-wide text-[#B85C38]">Kaveri Buildcraft</p>
          <h1 className="mt-2 font-display text-3xl font-medium">Unable to display this screen</h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-[#5A544C]">{this.state.message}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-md bg-[#1C1B19] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#B85C38]"
            >
              Reload Page
            </button>
            <Link
              to="/"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="rounded-md border border-[#D4CEC4] px-5 py-2.5 text-sm font-medium text-[#1C1B19] hover:border-[#1C1B19]"
            >
              Go to Home
            </Link>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
