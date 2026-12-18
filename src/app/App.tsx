import { useState } from 'react';

import { Composer } from '@/components/Composer';
import { Conversation } from '@/components/Conversation';
import { Header } from '@/components/Header';
import { Questions } from '@/components/Questions';
import { QuickActions } from '@/components/QuickActions';
import { QuickSheet } from '@/components/sheets/Sheets';
import { useSheet } from '@/components/sheets/useSheet';
import { wakeOnReturn } from '@/lib/browser';
import type { ArgCommand } from '@/lib/commands';
import { useSubscription } from '@/lib/effects';
import type { Session } from '@/lib/session';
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

export const App = ({ session }: AppProps) => {
	const state = useSessionState(session);
	const [draft, setDraft] = useState('');
	const sheet = useSheet(session.rewindPoints);
	useSubscription(() => wakeOnReturn(session), session);
	const snap = state.folded?.snap;
	const online = state.status === 'online' && snap !== undefined;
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
				<QuickActions online={online} settings={snap?.settings} onOpen={sheet.show} />
				<Composer
					draft={draft}
					driving={snap?.driving ?? true}
					online={online}
					running={snap?.running ?? false}
					onCommand={(name, arg) => runner(session, name, arg)}
					onDraft={setDraft}
					onOpen={sheet.show}
					onStop={session.stop}
					onSubmit={session.submit}
					onTake={session.take}
				/>
			</div>
			{sheet.open === undefined ? null : (
				<QuickSheet
					open={sheet.open}
					running={snap?.running ?? false}
					session={session}
					settings={snap?.settings}
					onClose={sheet.close}
					onReload={sheet.reload}
					onRewound={(point) => {
						if (point.said !== undefined) {
							setDraft(point.said);
						}
					}}
				/>
			)}
		</main>
	);
};
