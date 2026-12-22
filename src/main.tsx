import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import '@fontsource/noto-sans-devanagari/400.css';
import '@fontsource/noto-sans-devanagari/700.css';
import '@fontsource/noto-sans-tamil/400.css';
import '@fontsource/noto-sans-tamil/700.css';
import '@fontsource/noto-sans-bengali/400.css';
import '@fontsource/noto-sans-bengali/700.css';
import '@fontsource/noto-sans-gujarati/400.css';
import '@fontsource/noto-sans-gujarati/700.css';
import '@fontsource/noto-sans-gurmukhi/400.css';
import '@fontsource/noto-sans-gurmukhi/700.css';
import '@fontsource/noto-sans-oriya/400.css';
import '@fontsource/noto-sans-oriya/700.css';
import '@fontsource/noto-sans-kannada/400.css';
import '@fontsource/noto-sans-kannada/700.css';
import '@fontsource/noto-sans-telugu/400.css';
import '@fontsource/noto-sans-telugu/700.css';
import '@fontsource/noto-sans-malayalam/400.css';
import '@fontsource/noto-sans-malayalam/700.css';
import '@fontsource/noto-sans-ol-chiki/400.css';
import '@fontsource/noto-sans-ol-chiki/700.css';
import '@fontsource/noto-sans-meetei-mayek/400.css';
import '@fontsource/noto-sans-meetei-mayek/700.css';
import '@fontsource/noto-naskh-arabic/400.css';
import '@fontsource/noto-naskh-arabic/700.css';
import './ui/global.css';
import { setLanguage, setSecondLanguage } from './i18n';
import { applyDisplaySettings, getSettings } from './storage/settings';
import { registerServiceWorker } from './pwa/registerServiceWorker';
import { parseRemoteLink } from './remote/pairing';
import { RemoteApp } from './remote/RemoteApp';

setLanguage(getSettings().language);
void setSecondLanguage(getSettings().secondLanguage);
applyDisplaySettings();
registerServiceWorker();

// A phone opened from the "Phone remote" QR code gets the remote screen instead of the board.
const remote = parseRemoteLink(location.search);

createRoot(document.getElementById('root')!).render(
  <StrictMode>{remote ? <RemoteApp pairing={remote} /> : <App />}</StrictMode>,
);
