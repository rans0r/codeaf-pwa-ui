import './index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '@/app/App';
import { browserPorts } from '@/lib/browser';
import { registerServiceWorker } from '@/lib/registerServiceWorker';
import { createSession } from '@/lib/session';

const root = document.getElementById('root');
if (!root) {
	throw new Error('missing #root element');
}

const session = createSession(browserPorts);

createRoot(root).render(
	<StrictMode>
		<App session={session} />
	</StrictMode>
);

registerServiceWorker();
