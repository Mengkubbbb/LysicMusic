import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './index.css';
import { preloadFonts } from './lib/fonts';
import App from './App';

// Start loading the bundled fonts right away so canvas previews use them immediately.
void preloadFonts();

// Offline app shell. In development this call is a no-op.
registerSW({ immediate: true });

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(<App />);
}
