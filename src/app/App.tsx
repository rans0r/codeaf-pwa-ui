import { type Dispatch, type SetStateAction, useRef, useState } from 'react';

import { Composer } from '@/components/Composer';
import { Conversation } from '@/components/Conversation';
import { Header } from '@/components/Header';
import { KeptNotice, KeptStatus } from '@/components/KeptNotice';
import { Questions } from '@/components/Questions';
import { QuickActions } from '@/components/QuickActions';
import { type Kept, QuickSheet } from '@/components/sheets/Sheets';
import { useSheet } from '@/components/sheets/useSheet';
import { wakeOnReturn } from '@/lib/browser';
import type { ArgCommand } from '@/lib/commands';
import { useSubscription } from '@/lib/effects';
import type { Session, SessionState } from '@/lib/session';
import { useSessionState } from '@/lib/useSession';

interface AppProps {
	readonly session: Session;
}

/** The slash commands that run at once with an argument. */
const runner = (session: Session, name: ArgCommand, arg: string): Promise<void> => {
	const run: Readonly<Record<ArgCommand, () => Promise<void>>> = {
		effort: () => session.setEffort(arg.toLowerCase()),
		model: () => session.setModel(arg),
		task: () => session.startTask(arg),
	};
	return run[name]();
};

/**
 * The composer's draft. It lives with the app, so a rewind can put a message
 * back in it, and is also kept where an answer that lands outside a render
 * can read it.
 */
const useDraft = () => {
	const [draft, setDraft] = useState('');
	const latest = useRef('');
	const changeDraft: Dispatch<SetStateAction<string>> = (next) => {
		const value = typeof next === 'function' ? next(latest.current) : next;
		latest.current = value;
		setDraft(value);
	};
	/**
	 * Puts a rewound message back, unless the draft was written since Rewind
	 * was pressed (it is no longer `before` and not empty). False says it was kept.
	 */
	const refill = (said: string | undefined, before: string): boolean => {
		const now = latest.current;
		if (now.trim() !== '' && now !== before) {
			return false;
		}
		if (said !== undefined) {
			changeDraft(said);
		}
		return true;
	};
	return { draft, changeDraft, refill };
};

/** A rewind's conversation has not come back while the link is up; offline, the box says it waits. */
const catchingUp = (state: SessionState): boolean => state.rewound && state.status === 'online';

/**
 * A message rewound to after its sheet closed, kept out of a draft that
 * changed. It belongs to the project it was rewound in, and shows only there.
 */
const useKept = (repo: string | undefined) => {
	const [kept, setKept] = useState<Kept>();
	const shown = kept !== undefined && kept.repo === repo ? kept.point : undefined;
	return { shown, setKept };
};

export const App = ({ session }: AppProps) => {
	const state = useSessionState(session);
	const { draft, changeDraft, refill } = useDraft();
	const sheet = useSheet(session.rewindPoints);
	const { shown, setKept } = useKept(state.repo);
	useSubscription(() => wakeOnReturn(session), session);
	const snap = state.folded?.snap;
	// After a rewind, nothing is sent until the conversation it left comes back.
	const online = state.status === 'online' && snap !== undefined && !state.rewound;
	const running = snap?.running ?? false;
	return (
		<main className="flex h-full flex-col">
			<Header state={state} onChoose={session.choose} />
			{state.outdated ? (
				<p className="bg-amber-900 px-4 py-2 text-sm">
					Your workstation runs a newer codeaf pwa. Reload the app to update it.
				</p>
			) : null}
			{state.problem === undefined ? null : (
				<p className="bg-rose-950 px-4 py-2 text-sm text-rose-200" role="alert">
					{state.problem}
				</p>
			)}
			{snap === undefined ? (
				<p className="flex flex-1 items-center justify-center p-6 text-slate-400">
					{state.status === 'offline'
						? 'Your workstation is out of reach. Trying again…'
						: 'Connecting to your workstation…'}
				</p>
			) : (
				<Conversation
					first={state.folded?.dropped ?? 0}
					history={snap.history}
					outbox={state.outbox}
					running={snap.running}
					truncated={snap.truncated === true}
					onDismiss={session.dismiss}
				/>
			)}
			<Questions
				questions={snap?.questions ?? []}
				onAnswer={session.answer}
				onRespond={session.respond}
			/>
			<div className="border-t border-slate-800">
				<KeptStatus point={shown} />
				<KeptNotice
					point={shown}
					onDismiss={() => {
						setKept(undefined);
					}}
					onUse={(said) => {
						changeDraft(said);
						setKept(undefined);
						document.getElementById('composer')?.focus();
					}}
				/>
				<QuickActions online={online} settings={snap?.settings} onOpen={sheet.show} />
				<Composer
					draft={draft}
					driving={snap?.driving ?? true}
					online={online}
					rewound={catchingUp(state)}
					running={running}
					onCommand={(name, arg) => runner(session, name, arg)}
					onDraft={changeDraft}
					onOpen={sheet.show}
					onStop={session.stop}
					onSubmit={(text, mode) =>
						// A message sent moves on from the rewind the notice was about;
						// one refused leaves the notice, which may hold the only copy.
						session.submit(text, mode).then(() => {
							setKept(undefined);
						})
					}
					onTake={session.take}
				/>
			</div>
			{sheet.open === undefined ? null : (
				<QuickSheet
					draft={draft}
					epoch={snap?.epoch}
					isOpen={sheet.isOpen}
					key={sheet.open.id}
					online={state.status === 'online'}
					open={sheet.open}
					running={running}
					session={session}
					settings={snap?.settings}
					onClose={sheet.close}
					onKept={setKept}
					onReload={sheet.reload}
					onRewound={(point, before) => refill(point.said, before)}
				/>
			)}
		</main>
	);
};
