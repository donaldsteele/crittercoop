import { effect } from '@preact/signals';
import { render } from 'preact';
import '@fontsource/pixelify-sans/latin-400.css';
import '@fontsource/pixelify-sans/latin-700.css';
import './ui/theme.css';
import { applyPlainCorners, startDiagnostics } from './platform/diagnostics';
import { escapedHashTarget } from './platform/escapedHash';
import { registerSW, updatedElsewhere } from './platform/sw';
import { App } from './ui/App';
import { ErrorBoundary } from './ui/components/ErrorBoundary';
import { CrashScreen } from './ui/components/SaveRescue';
import { navigate } from './ui/router';
import { boot, freezeForUpdate } from './ui/state';

declare const __APP_VERSION__: string;
document.documentElement.dataset.version = __APP_VERSION__;

// A link with an escaped '#' (/%23/adopt/<code>) reached the app as a path: put it back into the hash, then route it.
const unescaped = escapedHashTarget(location.pathname);
if (unescaped) {
  history.replaceState(null, '', unescaped);
  navigate(location.hash);
}

applyPlainCorners();
startDiagnostics();
registerSW();

const root = document.getElementById('app')!;

boot().then(
  () => {
    // Another tab switched to a new version: this tab's old code stops ticking and saving until it is reloaded.
    // Subscribed after boot, whose reset would otherwise clear a freeze that came first.
    effect(() => {
      if (updatedElsewhere.value) freezeForUpdate();
    });
    render(
      <ErrorBoundary>
        <App />
      </ErrorBoundary>,
      root,
    );
  },
  (err: unknown) => {
    console.error(err);
    render(<CrashScreen />, root);
  },
);
