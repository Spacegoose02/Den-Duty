import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RaccoonAvatar } from './Raccoon.tsx';

/** After an update, a page's old file may be gone from the server: only a fresh load of the app fixes that. */
const isStaleChunk = (e: unknown) => /dynamically imported module|Importing a module script failed|Failed to fetch|error loading dynamically/i
  .test(String((e as Error)?.message ?? e));

/**
 * Catches a crash in one page or card so the rest of the app keeps going: without it, one bad answer from the server
 * blanks the whole screen (on the family tablet, until someone reloads it). Give it a `key` that changes with the
 * page so moving to another page clears the error.
 */
interface Props {
  children: ReactNode;
  /** What broke, for the message ("The weather"). */
  label?: string;
  /** A one-line note in place of the part that broke, instead of a full-page card. */
  compact?: boolean;
  /** Show nothing at all in place of the part that broke (for overlays like the screensaver). */
  quiet?: boolean;
}

export class ErrorBoundary extends Component<Props, { error: unknown }> {
  state: { error: unknown } = { error: null };
  private retry: number | undefined;

  static getDerivedStateFromError(error: unknown) { return { error }; }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('[den-duty] crashed', this.props.label ?? '', error, info.componentStack);
    // A small part (a wall tile) tries again by itself after a minute: nobody may be there to tap "Try again".
    if (this.props.compact || this.props.quiet) {
      window.clearTimeout(this.retry);
      this.retry = window.setTimeout(() => this.setState({ error: null }), 60_000);
    }
  }

  componentWillUnmount() { window.clearTimeout(this.retry); }

  render() {
    const { error } = this.state;
    if (error == null) return this.props.children;
    const stale = isStaleChunk(error);
    const reload = () => window.location.reload();
    const retry = () => this.setState({ error: null });
    if (this.props.quiet) return null;
    if (this.props.compact) {
      return (
        <div className="card row" role="alert">
          <span className="muted" style={{ flex: 1 }}>🦝 {this.props.label ?? 'This part'} tripped over something.</span>
          <button className="btn" onClick={stale ? reload : retry}>Try again</button>
        </div>
      );
    }
    return (
      <div className="card stack crash-card" role="alert">
        <RaccoonAvatar variant="ninja" size={72} />
        <h2 style={{ margin: 0 }}>{stale ? 'Den Duty was updated' : 'Oops, the raccoon tripped'}</h2>
        <p className="muted" style={{ margin: 0 }}>
          {stale ? 'Reload to get the new version.' : 'Something on this page went wrong. Nothing was lost: try again, or reload the app.'}
        </p>
        <div className="row" style={{ justifyContent: 'center' }}>
          {!stale && <button className="btn primary" onClick={retry}>Try again</button>}
          <button className={`btn${stale ? ' primary' : ''}`} onClick={reload}>Reload</button>
        </div>
      </div>
    );
  }
}
