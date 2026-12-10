import '@fontsource/anton/latin-400.css';
import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/caveat-brush/latin-400.css';
import '@fontsource/bungee-inline/latin-400.css';
import './ui/styles.css';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App.tsx';
createRoot(document.getElementById('root')!).render(<App />);
