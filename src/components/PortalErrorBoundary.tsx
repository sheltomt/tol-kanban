import React from 'react';

// If a workspace query throws, show a plain message instead of a blank page.
// The likely cause is a frontend that went live before the matching Convex functions were deployed
// (see docs/SHARED_WORKSPACE_MIGRATION.md: deploy Convex first, then the frontend).

interface State {
  failed: boolean;
}

export class PortalErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="min-h-screen flex items-center justify-center p-4 bg-zinc-100/70 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
        <div role="alert" className="max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-3">
          <h1 className="text-lg font-semibold">The workspace service is not responding</h1>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Your boards and their cards are not affected. The app could not reach the workspace functions, which can happen if this page was updated before the server was. Reload in a moment, and tell whoever runs the app if it keeps happening.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 bg-blue-700 hover:bg-blue-600 text-white text-sm font-medium rounded transition focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none"
          >
            Reload
          </button>
        </div>
      </main>
    );
  }
}
