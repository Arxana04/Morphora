import { Component, type ErrorInfo, type ReactNode } from 'react';
import './studio-theme.css';
import './error-boundary.css';

type Props = {
  variant: 'page' | 'dialog';
  onClose?: () => void;
  children: ReactNode;
};

type State = { error: Error | null };

function storedTheme(): 'light' | 'dark' {
  try {
    return localStorage.getItem('morphora.studio.theme') === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  private primaryButton: HTMLButtonElement | null = null;

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Morphora studio crash', error, info.componentStack);
  }

  componentDidUpdate(_prevProps: Props, prevState: State) {
    if (!prevState.error && this.state.error) {
      // A crashed dialog restores focus to its opener in a passive cleanup,
      // after autoFocus, so move focus again once that cleanup has run.
      window.setTimeout(() => this.primaryButton?.focus(), 0);
    }
  }

  private close = () => {
    this.props.onClose?.();
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const dialog = this.props.variant === 'dialog';
    const card = (
      <section className="crash-card" role="alert" aria-live="assertive">
        <h1>{dialog ? 'This dialog hit a snag' : 'The studio hit a snag'}</h1>
        <p>
          {dialog
            ? 'Your character is still here. Close this dialog and keep going where you left off.'
            : 'Something went wrong while showing the studio. Reloading should bring it back, and any unsaved work we kept for you may be offered again after the reload.'}
        </p>
        <div className="crash-actions">
          {dialog ? (
            <button
              ref={(button) => { this.primaryButton = button; }}
              type="button"
              className="crash-primary"
              onClick={this.close}
              autoFocus
            >
              Close dialog
            </button>
          ) : (
            <>
              <button
                ref={(button) => { this.primaryButton = button; }}
                type="button"
                className="crash-primary"
                onClick={() => window.location.reload()}
                autoFocus
              >
                Reload studio
              </button>
              <a className="crash-secondary" href="#/">
                Back to home
              </a>
            </>
          )}
        </div>
        <details className="crash-details">
          <summary>Details</summary>
          <pre>{error.stack || error.message}</pre>
        </details>
      </section>
    );
    return dialog ? (
      <div className="crash-dialog-backdrop">{card}</div>
    ) : (
      <div className="studio-shell crash-shell" data-theme={storedTheme()}>
        {card}
      </div>
    );
  }
}
