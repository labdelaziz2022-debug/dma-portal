import { Component, Suspense, type ErrorInfo, type ReactNode } from 'react';
import { LoadingSkeleton } from './LoadingSkeleton';
/** Keep the shell usable while loading a screen and recover from failed chunks. */
export class ScreenBoundary extends Component<{ children: ReactNode; resetKey?: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(_error: Error, _info: ErrorInfo) { /* Render a recoverable screen; never expose error internals. */ }
  componentDidUpdate(previous: Readonly<{ children: ReactNode; resetKey?: string }>) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }
  render() {
    if (this.state.failed) return <section className="portal-screen-error" role="alert"><span className="portal-screen-error__icon" aria-hidden="true">!</span><div><h2>This screen could not be loaded</h2><p>The portal navigation and your saved filters are still available. Try this screen again or open another workspace.</p><div className="portal-screen-error__actions"><button type="button" className="btn btn--primary" onClick={() => this.setState({ failed: false })}>Try again</button><button type="button" className="btn btn--secondary" onClick={() => window.location.reload()}>Reload portal</button></div></div></section>;
    return <Suspense fallback={<LoadingSkeleton rows={5} />}>{this.props.children}</Suspense>;
  }
}
