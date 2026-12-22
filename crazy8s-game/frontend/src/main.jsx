import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/gabarito';
import './styles/base.css';
import './styles/table.css';
import App from './components/App';
import Broken from './components/Broken';
import Privacy from './components/Privacy';
import Terms from './components/Terms';
import { watchForProblems } from './utils/problems';

watchForProblems();

const PAGES = { '/privacy': Privacy, '/terms': Terms };
const Page = PAGES[window.location.pathname.replace(/\/$/, '')] ?? App;

createRoot(document.getElementById('root')).render(<StrictMode><Broken><Page /></Broken></StrictMode>);
