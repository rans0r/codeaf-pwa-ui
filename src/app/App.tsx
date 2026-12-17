import { Composer } from '@/components/Composer';
import { Conversation } from '@/components/Conversation';
import { Header } from '@/components/Header';
import { Questions } from '@/components/Questions';
import { wakeOnReturn } from '@/lib/browser';
import { useSubscription } from '@/lib/effects';
import type { Session } from '@/lib/session';
import { useSessionState } from '@/lib/useSession';

interface AppProps {
	readonly session: Session;
}

export const App = ({ session }: AppProps) => {
	const state = useSessionState(session);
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
			<Questions questions={snap?.questions ?? []} onAnswer={session.answer} />
			<Composer
				driving={snap?.driving ?? true}
				online={online}
				running={snap?.running ?? false}
				onStop={session.stop}
				onSubmit={session.submit}
				onTake={session.take}
			/>
		</main>
	);
};
