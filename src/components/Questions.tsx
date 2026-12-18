import { useId, useState } from 'react';

import { useAction } from '@/components/useAction';
import type { Decision, Question } from '@/lib/protocol';

interface QuestionsProps {
	readonly questions: readonly Question[];
	readonly onAnswer: (question: Question, key: string) => Promise<void>;
	/** Answers a consent question by name, with approval.respond. */
	readonly onRespond: (approvalId: number, decision: Decision) => Promise<void>;
}

/** One button on a card: what it says and what pressing it does. */
interface Answer {
	readonly id: string;
	readonly label: string;
	readonly tone: string;
	readonly run: () => Promise<void>;
}

const plain = 'bg-slate-800 active:bg-slate-700';

/**
 * A consent question's answers. Always allow grants more than the question
 * asked about (every later call of that tool, for the session), so it is set
 * apart, and it is left out when the question does not offer it: the engine's
 * key for it is `2`.
 */
const DECISIONS: readonly Readonly<{
	decision: Decision;
	label: string;
	tone: string;
	key: string;
}>[] = [
	{ decision: 'allow', label: 'Allow', tone: 'bg-sky-700 active:bg-sky-600', key: '1' },
	{ decision: 'deny', label: 'Deny', tone: plain, key: '3' },
	{
		decision: 'always_allow',
		label: 'Always allow',
		tone: 'border border-amber-600 text-amber-200 active:bg-amber-950',
		key: '2',
	},
];

const offers = (question: Question, key: string): boolean =>
	question.options === null ||
	question.options.length === 0 ||
	question.options.some((option) => option.key === key);

const answersFor = (
	question: Question,
	onAnswer: QuestionsProps['onAnswer'],
	onRespond: QuestionsProps['onRespond']
): readonly Answer[] =>
	question.kind === 'consent'
		? DECISIONS.filter(
				(choice) => choice.decision !== 'always_allow' || offers(question, choice.key)
			).map((choice) => ({
				id: choice.decision,
				label: choice.label,
				tone: choice.tone,
				run: () => onRespond(question.id, choice.decision),
			}))
		: (question.options ?? []).map((option) => ({
				id: option.key,
				label: option.label,
				tone: plain,
				run: () => onAnswer(question, option.key),
			}));

const Card = ({
	question,
	answers,
}: Readonly<{ question: Question; answers: readonly Answer[] }>) => {
	const heading = useId();
	const [problem, setProblem] = useState<string>();
	const answering = useAction(setProblem);
	const consent = question.kind === 'consent';
	return (
		<article
			aria-labelledby={heading}
			className="rounded-xl border border-amber-700/60 bg-amber-950/40 p-3"
		>
			{consent ? (
				<p className="text-xs font-medium tracking-wide text-amber-300 uppercase">
					Approval needed
				</p>
			) : null}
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
				{answers.map((answer) => (
					<button
						className={`min-h-11 rounded-lg px-4 font-medium disabled:opacity-50 ${answer.tone}`}
						disabled={answering.busy}
						key={answer.id}
						type="button"
						onClick={() => {
							answering.run(answer.run);
						}}
					>
						{answer.label}
					</button>
				))}
			</div>
			{consent && answers.some((answer) => answer.id === 'always_allow') ? (
				<p className="mt-2 text-xs text-slate-400">
					Always allow also lets this tool’s later calls run without asking.
				</p>
			) : null}
			{problem === undefined ? null : (
				<p className="mt-2 text-sm text-rose-300" role="alert">
					{problem}
				</p>
			)}
		</article>
	);
};

/** What the engine is waiting on you for, above the composer where your thumb is. */
export const Questions = ({ questions, onAnswer, onRespond }: QuestionsProps) =>
	questions.length === 0 ? null : (
		<section
			aria-label="Waiting on you"
			aria-live="polite"
			className="flex flex-col gap-2 px-4 pb-2"
		>
			{questions.map((question) => (
				<Card
					answers={answersFor(question, onAnswer, onRespond)}
					key={question.id}
					question={question}
				/>
			))}
		</section>
	);
