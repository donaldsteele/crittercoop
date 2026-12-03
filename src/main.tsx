import { render } from 'preact';
import '@fontsource/pixelify-sans/latin-400.css';
import '@fontsource/pixelify-sans/latin-700.css';
import './ui/theme.css';
import { registerSW } from './platform/sw';
import { App } from './ui/App';
import { ErrorBoundary } from './ui/components/ErrorBoundary';
import { CrashScreen } from './ui/components/SaveRescue';
import { boot } from './ui/state';

declare const __APP_VERSION__: string;
document.documentElement.dataset.version = __APP_VERSION__;

registerSW();

const root = document.getElementById('app')!;

boot().then(
  () =>
    render(
      <ErrorBoundary>
        <App />
      </ErrorBoundary>,
      root,
    ),
  (err: unknown) => {
    console.error(err);
    render(<CrashScreen />, root);
  },
);
