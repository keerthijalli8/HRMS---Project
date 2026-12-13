import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

/**
 * Prevents uncaught page render errors in Team Lead routes from blanking the screen.
 */
export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  componentDidCatch(error, errorInfo) {
    console.error('[TeamLead ErrorBoundary] Caught error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 rounded-2xl bg-surface2/60 border border-line flex flex-col items-center justify-center text-center gap-3 my-8 max-w-lg mx-auto">
          <div className="w-12 h-12 rounded-full bg-bad/15 text-bad flex items-center justify-center">
            <AlertTriangle size={24} />
          </div>
          <h2 className="text-base font-bold text-ink">Unable to load view</h2>
          <p className="text-xs text-muted leading-relaxed">
            {this.state.error?.message || 'An unexpected error occurred while rendering this page.'}
          </p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, error: null });
              window.location.reload();
            }}
            className="mt-2 px-4 py-2 rounded-full font-semibold text-xs bg-accent text-on-accent flex items-center gap-1.5 shadow-sm hover:opacity-90 transition cursor-pointer"
          >
            <RotateCcw size={13} />
            <span>Reload view</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
