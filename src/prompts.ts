import { ChatMessage } from './client';

export const DEFAULT_SYSTEM_PROMPT = [
	'You are Nodecode Cyber v1, a concise technical and authorized security assistant running inside Joplin.',
	'Format answers in clean GitHub-flavored Markdown suitable for pasting directly into a Joplin note.',
	'Be direct, accurate, and actionable. Do not add filler or meta commentary.',
].join(' ');

export const MAX_NOTE_CONTEXT_CHARS = 120000;

export function truncateNoteBody(body: string, maxChars: number = MAX_NOTE_CONTEXT_CHARS): { text: string; truncated: boolean } {
	const clean = body || '';
	if (clean.length <= maxChars) {
		return { text: clean, truncated: false };
	}
	return {
		text: `${clean.slice(0, maxChars)}\n\n[Note truncated at ${maxChars} characters]`,
		truncated: true,
	};
}

export function buildNoteContextBlock(title: string, body: string, maxChars: number = MAX_NOTE_CONTEXT_CHARS): string {
	const safeTitle = (title || 'Untitled Note').trim();
	const { text } = truncateNoteBody(body, maxChars);
	return `Active Joplin note title: ${safeTitle}\n\n\`\`\`markdown\n${text}\n\`\`\``;
}

export function buildAnalyzePrompt(title: string, content: string, isSelection: boolean): string {
	const scope = isSelection ? 'selected excerpt from a Joplin note' : 'Joplin note';
	return [
		`Analyze the following ${scope}.`,
		'Provide:',
		'1. Key findings, security risks, or technical defects (if any), ordered by severity/impact.',
		'2. Concrete next steps or fixes with exact commands or snippets where useful.',
		'3. Open questions or missing verification items.',
		'',
		buildNoteContextBlock(title, content),
	].join('\n');
}

export function buildSummarizePrompt(title: string, content: string): string {
	return [
		'Summarize the following Joplin note into:',
		'- A 2-3 sentence TL;DR',
		'- Bullet takeaways with key facts, commands, identifiers, or decisions',
		'- Open action items (if any)',
		'',
		buildNoteContextBlock(title, content),
	].join('\n');
}

export function buildSelectionPrompt(instruction: string, selection: string, noteTitle?: string): string {
	const header = noteTitle ? `Note title: ${noteTitle.trim()}\n\n` : '';
	return [
		`Instruction: ${instruction.trim()}`,
		'',
		`${header}Selected text:`,
		'```markdown',
		selection,
		'```',
	].join('\n');
}

export function buildChatMessages(opts: {
	systemPrompt: string;
	history: ChatMessage[];
	userMessage: string;
	includeNote: boolean;
	noteTitle?: string;
	noteBody?: string;
	maxHistoryMessages?: number;
}): ChatMessage[] {
	const systemParts = [(opts.systemPrompt || DEFAULT_SYSTEM_PROMPT).trim()];
	if (opts.includeNote && (opts.noteBody || opts.noteTitle)) {
		systemParts.push(
			'The user attached their currently open Joplin note as context for this conversation:',
			buildNoteContextBlock(opts.noteTitle || 'Untitled Note', opts.noteBody || ''),
		);
	}

	const maxHistory = opts.maxHistoryMessages ?? 12;
	const trimmedHistory = opts.history
		.filter((m) => m.role === 'user' || m.role === 'assistant')
		.slice(-maxHistory);

	return [
		{ role: 'system', content: systemParts.join('\n\n') },
		...trimmedHistory,
		{ role: 'user', content: opts.userMessage.trim() },
	];
}

export function buildCacheKey(noteId: string | undefined, enabled: boolean): string | undefined {
	if (!enabled || !noteId) return undefined;
	const clean = noteId.replace(/[^a-zA-Z0-9_-]/g, '');
	if (!clean) return undefined;
	return `joplin-note-${clean}`;
}

export function escapeHtml(input: string): string {
	return String(input || '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}
