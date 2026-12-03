import { render } from 'preact';
import { App } from './ui/App';

declare const __APP_VERSION__: string;
document.documentElement.dataset.version = __APP_VERSION__;

render(<App />, document.getElementById('app')!);
