import React, { lazy, Suspense } from 'react';

/** For the worst case: the app crashed, and the rest of the crash screen cannot be loaded either. */
const PlainScreen = () => (
  <main className="lock">
    <div className="card card-pad crash">
      <h1>Something went wrong</h1>
      <p>Your saved data did not change. Please load the app again.</p>
      <button type="button" className="btn is-yellow" onClick={() => window.location.reload()}>
        Load again
      </button>
    </div>
  </main>
);
const CrashScreen = lazy<React.ComponentType<{ message: string }>>(() =>
  import('./CrashScreen').then(
    (m) => ({ default: m.CrashScreen }),
    () => ({ default: PlainScreen })
  )
);

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { message: string | null }> {
  public state = { message: null as string | null };

  public static getDerivedStateFromError(error: Error) {
    return { message: error?.message || 'Unexpected rendering error' };
  }

  public render() {
    const { message } = this.state;
    if (message === null) return this.props.children;
    return (
      <Suspense fallback={<main className="lock" aria-busy="true" />}>
        <CrashScreen message={message} />
      </Suspense>
    );
  }
}
