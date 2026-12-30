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

    const details = (
      <details className="crash-details">
        <summary>Technical details</summary>
        <pre>{error.stack || error.message}</pre>
      </details>
    );

    if (this.props.variant === 'dialog') {
      return (
        <div className="crash-dialog-backdrop">
          <div className="crash-card" role="alertdialog" aria-modal="true" aria-labelledby="crash-dialog-title">
            <h1 id="crash-dialog-title">This dialog ran into a problem</h1>
            <p>
              The rest of the studio is still there, including your character. Close this dialog and keep
              working, or reload if things still look wrong.
            </p>
            <div className="crash-actions">
              <button
                ref={(button) => { this.primaryButton = button; }}
                type="button"
                className="crash-primary"
                autoFocus
                onClick={this.close}
              >
                Close dialog
              </button>
              <button type="button" className="crash-secondary" onClick={() => window.location.reload()}>
                Reload studio
              </button>
            </div>
            {details}
          </div>
        </div>
      );
    }

    return (
      <main className="studio-shell crash-page" data-theme={storedTheme()}>
        <div className="crash-card" role="alert">
          <h1>The studio ran into a problem</h1>
          <p>
            Your saved characters and draft are kept in this browser, so reloading should bring you back to
            where you were.
          </p>
          <div className="crash-actions">
            <button
              ref={(button) => { this.primaryButton = button; }}
              type="button"
              className="crash-primary"
              autoFocus
              onClick={() => window.location.reload()}
            >
              Reload studio
            </button>
            <a className="crash-secondary" href="#/">
              Back to home
            </a>
          </div>
          {details}
        </div>
      </main>
    );
  }
}
