import type { SessionState } from '@/lib/session';

const STATUS: Readonly<Record<SessionState['status'], { label: string; dot: string }>> = {
	connecting: { label: 'Connecting', dot: 'bg-amber-400' },
	online: { label: 'Connected', dot: 'bg-emerald-400' },
	offline: { label: 'Offline', dot: 'bg-rose-500' },
};

interface HeaderProps {
	readonly state: SessionState;
	readonly onChoose: (repo: string) => void;
}

export const Header = ({ state, onChoose }: HeaderProps) => {
	const status = STATUS[state.status];
	const shown = state.repos.find((repo) => repo.path === state.repo);
	const title = state.folded?.snap.title ?? shown?.title;
	return (
		<header className="flex items-center gap-3 border-b border-slate-800 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
			<div className="min-w-0 flex-1">
				{state.repos.length > 1 ? (
					<>
						<h1 className="sr-only">CodeAF</h1>
						<select
							aria-label="Project"
							className="min-h-11 max-w-full truncate rounded-md bg-slate-900 px-2 text-base font-semibold"
							value={state.repo ?? ''}
							onChange={(change) => {
								onChoose(change.target.value);
							}}
						>
							{state.repos.map((repo) => (
								<option key={repo.path} value={repo.path}>
									{repo.name}
								</option>
							))}
						</select>
					</>
				) : (
					<h1 className="truncate text-base font-semibold">{shown?.name ?? 'CodeAF'}</h1>
				)}
				{title === undefined || title === '' ? null : (
					<p className="truncate text-sm text-slate-400">{title}</p>
				)}
			</div>
			<p className="flex items-center gap-2 text-sm text-slate-300" role="status">
				<span aria-hidden="true" className={`size-2 rounded-full ${status.dot}`} />
				{status.label}
			</p>
		</header>
	);
};
