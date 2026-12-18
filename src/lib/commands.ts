/**
 * The composer's slash commands. The engine reads "/effort high" sent as a
 * message as words to the model, so the app runs these itself, through the
 * bridge's own actions, and sends any other "/word" on as a message. So are
 * words after a command that takes none ("/stop doing that"): they read as a
 * message, not as a command.
 */

/** The quick actions that open a sheet. */
export type SheetName = 'effort' | 'model' | 'rewind' | 'task';

type CommandName = SheetName | 'stop';

/** The commands that run at once when given an argument. */
export type ArgCommand = 'effort' | 'model' | 'task';

export interface Command {
	readonly name: CommandName;
	readonly hint: string;
}

const COMMANDS: readonly Command[] = [
	{ name: 'effort', hint: 'How hard the model thinks' },
	{ name: 'model', hint: 'Switch the model' },
	{ name: 'rewind', hint: 'Go back to an earlier message' },
	{ name: 'task', hint: 'Start a background task' },
	{ name: 'stop', hint: 'Stop the running turn' },
];

export const takesArg = (name: CommandName): name is ArgCommand =>
	name === 'effort' || name === 'model' || name === 'task';

/** The commands whose argument is one line: a rung or a model's name. */
export const oneLine = (name: CommandName): boolean => name === 'effort' || name === 'model';

/**
 * The commands that start with what is typed, while the command's word is
 * being typed. Leading spaces are ignored, as `parseCommand` ignores them.
 */
export const suggest = (draft: string): readonly Command[] => {
	const typed = draft.trimStart().toLowerCase();
	if (!/^\/\S*$/u.test(typed)) {
		return [];
	}
	return COMMANDS.filter((command) => `/${command.name}`.startsWith(typed));
};

/**
 * A known command and what follows it, or undefined for anything else,
 * including words after a command that takes none.
 */
export const parseCommand = (
	text: string
): Readonly<{ name: CommandName; arg: string }> | undefined => {
	const match = /^\/(\S+)(?:\s+([\s\S]*))?$/u.exec(text.trimStart());
	const word = match?.[1]?.toLowerCase();
	const found = COMMANDS.find((command) => command.name === word);
	const arg = (match?.[2] ?? '').trim();
	return found === undefined || (!takesArg(found.name) && arg !== '')
		? undefined
		: { name: found.name, arg };
};
