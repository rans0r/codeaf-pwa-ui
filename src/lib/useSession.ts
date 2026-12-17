import { useSyncExternalStore } from 'react';

import type { Session, SessionState } from './session';

/** The session's state, redrawn whenever it changes. */
export const useSessionState = (session: Session): SessionState =>
	useSyncExternalStore(session.subscribe, session.state);
