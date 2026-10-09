import { Component, Suspense, type ErrorInfo, type ReactNode } from 'react';
import { LoadingSkeleton } from './LoadingSkeleton';
/** Keep the shell usable while loading a screen and recover from failed chunks. */
export class ScreenBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(_error: Error, _info: ErrorInfo) { /* Render a recoverable screen; never expose error internals. */ }
  render() {
    if (this.state.failed) return <section role="alert"><h2>This screen could not be loaded</h2><p>Reload the portal to try again. Your saved settings will remain available.</p><button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>Reload portal</button></section>;
    return <Suspense fallback={<LoadingSkeleton rows={5} />}>{this.props.children}</Suspense>;
  }
}
