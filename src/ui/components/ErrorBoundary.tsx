import { Component } from 'preact';
import type { ComponentChildren } from 'preact';
import { CrashScreen } from './SaveRescue';

/** Catches anything a screen throws while rendering, so the player sees Reload and Download my save, not a blank page. */
export class ErrorBoundary extends Component<{ children: ComponentChildren }, { failed: boolean }> {
  override state = { failed: false };

  static override getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    console.error(error);
  }

  render() {
    return this.state.failed ? <CrashScreen /> : this.props.children;
  }
}
