import type { SheetName } from '@/lib/commands';
import type { Settings } from '@/lib/protocol';

interface QuickActionsProps {
	/** Attached to a conversation; the chips do nothing until then. */
	readonly online: boolean;
	readonly settings: Settings | undefined;
	readonly onOpen: (name: SheetName, from: HTMLElement) => void;
}

const Chip = ({
	name,
	label,
	value,
	online,
	onOpen,
}: Readonly<{
	name: SheetName;
	label: string;
	value?: string | undefined;
	online: boolean;
	onOpen: QuickActionsProps['onOpen'];
}>) => (
	<button
		aria-haspopup="dialog"
		className="flex min-h-11 max-w-48 shrink-0 items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-3 text-sm active:bg-slate-800 disabled:opacity-40"
		disabled={!online}
		type="button"
		onClick={(click) => {
			onOpen(name, click.currentTarget);
		}}
	>
		<span className="font-medium">{label}</span>
		{value === undefined || value === '' ? null : (
			<>
				{' '}
				<span className="truncate text-slate-400">{value}</span>
			</>
		)}
	</button>
);

/** The chips above the composer, which stand for the terminal's slash commands. */
export const QuickActions = ({ online, settings, onOpen }: QuickActionsProps) => (
	<div
		aria-label="Quick actions"
		className="flex [scrollbar-width:none] gap-2 overflow-x-auto px-4 pt-3"
		role="group"
	>
		<Chip
			label="Effort"
			name="effort"
			online={online}
			value={settings?.effort_supported === false ? 'n/a' : settings?.effort}
			onOpen={onOpen}
		/>
		<Chip label="Model" name="model" online={online} value={settings?.model} onOpen={onOpen} />
		<Chip label="Rewind" name="rewind" online={online} onOpen={onOpen} />
		<Chip label="Task" name="task" online={online} onOpen={onOpen} />
	</div>
);
