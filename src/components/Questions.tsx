import { useId, useState } from 'react';

import type { Question } from '@/lib/protocol';

interface QuestionsProps {
	readonly questions: readonly Question[];
	readonly onAnswer: (question: Question, key: string) => Promise<void>;
}

const Card = ({
	question,
	onAnswer,
}: Readonly<{
	question: Question;
	onAnswer: QuestionsProps['onAnswer'];
}>) => {
	const heading = useId();
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string>();
	const choose = (key: string): void => {
		setBusy(true);
		setProblem(undefined);
		onAnswer(question, key).then(
			() => {
				setBusy(false);
			},
			(error: unknown) => {
				setBusy(false);
				setProblem(error instanceof Error ? error.message : String(error));
			}
		);
	};
	return (
		<article
			aria-labelledby={heading}
			className="rounded-xl border border-amber-700/60 bg-amber-950/40 p-3"
		>
			<h2 className="font-semibold" id={heading}>
				{question.head}
			</h2>
			{question.reason === undefined ? null : (
				<p className="text-sm text-slate-300">{question.reason}</p>
			)}
			{question.detail === undefined ? null : (
				<pre className="mt-2 max-h-40 overflow-auto rounded bg-slate-950 p-2 font-mono text-xs whitespace-pre-wrap">
					{question.detail}
				</pre>
			)}
			<div className="mt-3 flex flex-wrap gap-2">
				{(question.options ?? []).map((option) => (
					<button
						className="min-h-11 rounded-lg bg-slate-800 px-4 font-medium active:bg-slate-700 disabled:opacity-50"
						disabled={busy}
						key={option.key}
						type="button"
						onClick={() => {
							choose(option.key);
						}}
					>
						{option.label}
					</button>
				))}
			</div>
			{problem === undefined ? null : (
				<p className="mt-2 text-sm text-rose-300" role="alert">
					{problem}
				</p>
			)}
		</article>
	);
};

/** What the engine is waiting on you for, above the composer where your thumb is. */
export const Questions = ({ questions, onAnswer }: QuestionsProps) =>
	questions.length === 0 ? null : (
		<section
			aria-label="Waiting on you"
			aria-live="polite"
			className="flex flex-col gap-2 px-4 pb-2"
		>
			{questions.map((question) => (
				<Card key={question.id} question={question} onAnswer={onAnswer} />
			))}
		</section>
	);
