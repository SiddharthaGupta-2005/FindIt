import { Component } from 'react';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('Unhandled UI error:', error, info);
  }

  handleReload = () => {
    this.setState({ hasError: false, error: null });
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-neutral-200 rounded-2xl shadow-sm p-6 sm:p-8">
            <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 font-mono-tabular text-[0.7rem] font-medium uppercase tracking-[0.04em] text-rose-800">
              System Error
            </span>
            <h1 className="mt-4 text-[1.5rem] font-bold tracking-[-0.03em] text-neutral-900">
              Something went wrong
            </h1>
            <p className="mt-2 text-[0.9375rem] text-neutral-600">
              An unexpected error interrupted this page. Return to the campus feed to continue.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-6 inline-flex items-center justify-center rounded-lg bg-accent text-white px-4 py-2 text-[0.8125rem] font-medium hover:bg-accent-hover transition-colors"
            >
              Back to feed
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
