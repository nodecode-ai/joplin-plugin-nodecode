import assert from 'node:assert/strict';
import test from 'node:test';
import {
	buildAnalyzePrompt,
	buildCacheKey,
	buildChatMessages,
	buildSelectionPrompt,
	buildSummarizePrompt,
	escapeHtml,
	truncateNoteBody,
} from '../src/prompts';

test('truncateNoteBody preserves short text and marks truncated text', () => {
	assert.deepEqual(truncateNoteBody('short', 100), { text: 'short', truncated: false });
	const longRes = truncateNoteBody('a'.repeat(50), 20);
	assert.equal(longRes.truncated, true);
	assert.match(longRes.text, /\[Note truncated at 20 characters\]/);
});

test('buildChatMessages attaches note context and trims history', () => {
	const history = Array.from({ length: 16 }, (_, i) => ({
		role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
		content: `msg-${i}`,
	}));
	const msgs = buildChatMessages({
		systemPrompt: 'System prompt.',
		history,
		userMessage: 'What ports are exposed?',
		includeNote: true,
		noteTitle: 'Recon 10.0.0.5',
		noteBody: '22/tcp ssh\n8080/tcp http',
		maxHistoryMessages: 4,
	});
	assert.equal(msgs.length, 6);
	assert.equal(msgs[0].role, 'system');
	assert.match(msgs[0].content, /Recon 10\.0\.0\.5/);
	assert.equal(msgs[1].content, 'msg-12');
	assert.equal(msgs[5].content, 'What ports are exposed?');
});

test('prompt helpers, cache key, and HTML escaping work cleanly', () => {
	assert.match(buildAnalyzePrompt('Audit', 'code()', true), /selected excerpt/);
	assert.match(buildSummarizePrompt('Meeting', 'notes'), /TL;DR/);
	assert.match(buildSelectionPrompt('Explain', 'echo hi', 'Shell'), /Instruction: Explain/);
	assert.equal(buildCacheKey('abc_123-def', true), 'joplin-note-abc_123-def');
	assert.equal(buildCacheKey('abc_123', false), undefined);
	assert.equal(escapeHtml('<script>"&\'</script>'), '&lt;script&gt;&quot;&amp;&#39;&lt;/script&gt;');
});
