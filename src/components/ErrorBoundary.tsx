import { Component, type ErrorInfo, type ReactNode } from 'react';

export class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; message: string }> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('LifeXP error boundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      const offline = /dynamically imported module|module script failed|load failed/i.test(this.state.message);
      return (
        <main className="error-screen">
          <div className="panel">
            <h1>{offline ? 'This page did not load' : 'LifeXP hit a snag'}</h1>
            <p>{offline ? 'The connection dropped before it arrived. Everything you logged is safe on this device.' : 'Everything you logged is still in this browser. Try loading the app again. If that does not help, download a backup from the Backup page.'}</p>
            {offline ? null : <code>{this.state.message}</code>}
            <button className="btn primary" onClick={() => window.location.reload()}>{offline ? 'Try again' : 'Reload app'}</button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
