import { Component, type ReactNode } from 'react';
import { Failed } from './states';

/**
 * Catches a fault while one screen is drawn (21 Dec 2026), so the rest of the app, the menu above all,
 * stays and the person can go on. The fault's own words are never shown: they are for developers.
 * Going to another page (`place` changes) clears it.
 */
interface Props {
  place: string;
  children: ReactNode;
}

interface State {
  brokeAt: string | null;
}

export class ScreenGuard extends Component<Props, State> {
  override state: State = { brokeAt: null };

  static getDerivedStateFromError(): Partial<State> {
    return { brokeAt: '' };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (state.brokeAt === '') return { brokeAt: props.place };
    if (state.brokeAt !== null && state.brokeAt !== props.place) return { brokeAt: null };
    return null;
  }

  override render() {
    if (this.state.brokeAt === null) return this.props.children;
    // Inside the shell's own main: a screen has exactly one.
    return (
      <Failed
        page
        title="This page stopped working."
        hint="Open it again, or choose another page from the menu. If it happens again, tell the admin which page it was."
        onRetry={() => window.location.reload()}
        retryWords="Open it again"
      />
    );
  }
}
