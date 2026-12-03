import { render } from 'preact';
import '@fontsource/pixelify-sans/latin-400.css';
import '@fontsource/pixelify-sans/latin-700.css';
import './ui/theme.css';
import { registerSW } from './platform/sw';
import { App } from './ui/App';
import { PixelButton } from './ui/components/PixelButton';
import { boot } from './ui/state';

declare const __APP_VERSION__: string;
document.documentElement.dataset.version = __APP_VERSION__;

registerSW();

const root = document.getElementById('app')!;

function BootFailed() {
  return (
    <main class="screen center">
      <h1 class="title">Critter Coop</h1>
      <p>Something went wrong. Reload to try again.</p>
      <PixelButton onClick={() => location.reload()}>Reload</PixelButton>
    </main>
  );
}

boot().then(
  () => render(<App />, root),
  (err: unknown) => {
    console.error(err);
    render(<BootFailed />, root);
  },
);
