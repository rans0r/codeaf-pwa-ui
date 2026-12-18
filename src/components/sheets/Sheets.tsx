import { useId, useState } from 'react';

import { useAction } from '@/components/useAction';
import type { SheetName } from '@/lib/commands';
import { EFFORTS, type RewindPoint, type Settings } from '@/lib/protocol';
import type { Session } from '@/lib/session';

import { RewindSheet } from './RewindSheet';
import { Outcome, Sheet, sheetButton } from './Sheet';
import type { OpenSheet } from './useSheet';

const field = 'min-h-11 w-full rounded-lg bg-slate-950 px-3 py-2 text-base';

type Done = () => void;

const EffortSheet = ({
	settings,
	onSet,
	onDone,
}: Readonly<{ settings: Settings | undefined; onSet: Session['setEffort']; onDone: Done }>) => {
	const [problem, setProblem] = useState<string>();
	const setting = useAction(setProblem);
	const note = useId();
	const supported = settings?.effort_supported !== false;
	return (
		<>
			<p className="text-sm text-slate-400" id={note}>
				{supported
					? 'How hard the model thinks on the next turn. Auto lets it decide.'
					: 'This model has no effort setting, so there is nothing to change.'}
			</p>
			<div aria-describedby={note} className="grid grid-cols-3 gap-2" role="group">
				{EFFORTS.map((rung) => (
					<button
						aria-pressed={settings?.effort === rung}
						className={`${sheetButton} bg-slate-800 aria-pressed:bg-sky-700`}
						disabled={!supported || setting.busy}
						key={rung}
						type="button"
						onClick={() => {
							setting.run(() => onSet(rung), onDone);
						}}
					>
						{rung}
					</button>
				))}
			</div>
			<Outcome busy={setting.busy} problem={problem} />
		</>
	);
};

const ModelSheet = ({
	settings,
	onSet,
	onDone,
}: Readonly<{ settings: Settings | undefined; onSet: Session['setModel']; onDone: Done }>) => {
	const [model, setModel] = useState(settings?.model ?? '');
	const [problem, setProblem] = useState<string>();
	const setting = useAction(setProblem);
	const box = useId();
	const wanted = model.trim();
	return (
		<form
			className="flex flex-col gap-3"
			onSubmit={(event) => {
				event.preventDefault();
				if (wanted !== '' && !setting.busy) {
					setting.run(() => onSet(wanted), onDone);
				}
			}}
		>
			<label className="text-sm text-slate-400" htmlFor={box}>
				Model
			</label>
			<input
				autoCapitalize="off"
				autoComplete="off"
				className={field}
				enterKeyHint="done"
				id={box}
				spellCheck={false}
				value={model}
				onChange={(change) => {
					setModel(change.target.value);
				}}
			/>
			<Outcome busy={setting.busy} problem={problem} />
			<button
				className={`${sheetButton} self-end bg-sky-600`}
				disabled={wanted === '' || setting.busy}
				type="submit"
			>
				Set
			</button>
		</form>
	);
};

const TaskSheet = ({
	onStart,
	onDone,
}: Readonly<{ onStart: Session['startTask']; onDone: Done }>) => {
	const [brief, setBrief] = useState('');
	const [problem, setProblem] = useState<string>();
	const starting = useAction(setProblem);
	const box = useId();
	const note = useId();
	const wanted = brief.trim();
	return (
		<form
			className="flex flex-col gap-3"
			onSubmit={(event) => {
				event.preventDefault();
				if (wanted !== '' && !starting.busy) {
					starting.run(() => onStart(wanted), onDone);
				}
			}}
		>
			<label className="text-sm text-slate-400" htmlFor={box}>
				Brief
			</label>
			<textarea
				aria-describedby={note}
				className={`${field} max-h-60 resize-none`}
				id={box}
				placeholder="What should the task do?"
				rows={4}
				value={brief}
				onChange={(change) => {
					setBrief(change.target.value);
				}}
			/>
			<p className="text-sm text-slate-400" id={note}>
				Start the brief with “solo” to run it on one worker.
			</p>
			<Outcome busy={starting.busy} problem={problem} />
			<button
				className={`${sheetButton} self-end bg-sky-600`}
				disabled={wanted === '' || starting.busy}
				type="submit"
			>
				Start
			</button>
		</form>
	);
};

const TITLES: Readonly<Record<SheetName, string>> = {
	effort: 'Effort',
	model: 'Model',
	rewind: 'Rewind',
	task: 'Start a task',
};

interface QuickSheetProps {
	readonly open: OpenSheet;
	readonly session: Session;
	readonly settings: Settings | undefined;
	readonly running: boolean;
	readonly onClose: () => void;
	readonly onReload: () => void;
	/** A rewind went through: the point's words go back to the composer. */
	readonly onRewound: (point: RewindPoint) => void;
}

/** The open quick-action sheet. */
export const QuickSheet = ({
	open,
	session,
	settings,
	running,
	onClose,
	onReload,
	onRewound,
}: QuickSheetProps) => (
	<Sheet returnTo={open.from} title={TITLES[open.name]} onClose={onClose}>
		{open.name === 'effort' ? (
			<EffortSheet settings={settings} onDone={onClose} onSet={session.setEffort} />
		) : null}
		{open.name === 'model' ? (
			<ModelSheet settings={settings} onDone={onClose} onSet={session.setModel} />
		) : null}
		{open.name === 'task' ? <TaskSheet onDone={onClose} onStart={session.startTask} /> : null}
		{open.name === 'rewind' ? (
			<RewindSheet
				points={open.points}
				running={running}
				onDone={(point) => {
					onRewound(point);
					onClose();
				}}
				onReload={onReload}
				onRewind={(point) => session.rewindTo(point.index)}
			/>
		) : null}
	</Sheet>
);
