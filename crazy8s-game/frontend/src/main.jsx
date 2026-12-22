import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/gabarito';
import './styles/base.css';
import './styles/table.css';
import App from './components/App';

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
