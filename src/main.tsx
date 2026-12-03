import { render } from 'preact';
import '@fontsource/pixelify-sans/latin-400.css';
import '@fontsource/pixelify-sans/latin-700.css';
import './ui/theme.css';
import { App } from './ui/App';
import { boot } from './ui/state';

declare const __APP_VERSION__: string;
document.documentElement.dataset.version = __APP_VERSION__;

void boot().then(() => render(<App />, document.getElementById('app')!));
