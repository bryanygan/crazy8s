import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/gabarito';
import './styles/base.css';
import './styles/table.css';
import App from './components/App';
import Privacy from './components/Privacy';

const isPrivacy = /^\/privacy\/?$/.test(window.location.pathname);

createRoot(document.getElementById('root')).render(<StrictMode>{isPrivacy ? <Privacy /> : <App />}</StrictMode>);
