import assert from 'node:assert/strict';
import test from 'node:test';
import {
	formatAssistantMarkdown,
	NodecodeClient,
	normalizeBaseUrl,
	parseChatCompletion,
	parseRetryAfterMs,
	sanitizeErrorMessage,
} from '../src/client';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json', ...headers },
	});
}

test('normalizeBaseUrl strips trailing slashes and enforces https outside localhost', () => {
	assert.equal(normalizeBaseUrl('https://api.nodecode.ai/v1///'), 'https://api.nodecode.ai/v1');
	assert.equal(normalizeBaseUrl('http://127.0.0.1:8000/v1/'), 'http://127.0.0.1:8000/v1');
	assert.throws(() => normalizeBaseUrl('http://api.example.com/v1'), /must use HTTPS/);
	assert.throws(() => normalizeBaseUrl('not-a-url'), /Invalid Nodecode API base URL/);
});

test('sanitizeErrorMessage redacts configured keys and sk-nc tokens', () => {
	const raw = 'Failed with Bearer sk-nc-secret123456 and key my-secret-key-99';
	const clean = sanitizeErrorMessage(raw, 'my-secret-key-99');
	assert.ok(!clean.includes('sk-nc-secret123456'));
	assert.ok(!clean.includes('my-secret-key-99'));
	assert.ok(clean.includes('[REDACTED]'));
});

test('parseChatCompletion handles reasoning field and cached token details', () => {
	const parsed = parseChatCompletion(
		{
			model: 'nodecode-cyber-v1',
			choices: [
				{
					finish_reason: 'stop',
					message: {
						content: 'Run nmap -sV on 22 and 8080.',
						reasoning: 'Port 22 is SSH, 8080 is likely HTTP proxy or app.',
					},
				},
			],
			usage: {
				prompt_tokens: 1200,
				completion_tokens: 45,
				total_tokens: 1245,
				prompt_tokens_details: { cached_tokens: 1024 },
			},
		},
		'nodecode-cyber-v1',
	);

	assert.equal(parsed.content, 'Run nmap -sV on 22 and 8080.');
	assert.equal(parsed.reasoning, 'Port 22 is SSH, 8080 is likely HTTP proxy or app.');
	assert.equal(parsed.usage.cachedTokens, 1024);
	assert.equal(formatAssistantMarkdown(parsed, false), 'Run nmap -sV on 22 and 8080.');
	assert.match(formatAssistantMarkdown(parsed, true), /<details>\n<summary>Reasoning<\/summary>/);
});

test('NodecodeClient sends auth, reasoning_effort, and prompt_cache_key', async () => {
	let capturedUrl = '';
	let capturedBody: Record<string, unknown> = {};
	let capturedAuth = '';

	const client = new NodecodeClient(
		{
			apiKey: 'sk-nc-testkey1234',
			baseUrl: 'https://api.nodecode.ai/v1',
			model: 'nodecode-cyber-v1',
			reasoningEffort: 'high',
			maxTokens: 1024,
			temperature: 0.1,
		},
		{
			fetchFn: async (input, init) => {
				capturedUrl = input;
				capturedAuth = String((init?.headers as Record<string, string>)?.Authorization || '');
				capturedBody = JSON.parse(String(init?.body || '{}'));
				return jsonResponse({
					model: 'nodecode-cyber-v1',
					choices: [{ finish_reason: 'stop', message: { content: 'OK' } }],
					usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 },
				});
			},
		},
	);

	const out = await client.chatCompletion([{ role: 'user', content: 'ping' }], {
		promptCacheKey: 'joplin-note-abc123',
	});

	assert.equal(capturedUrl, 'https://api.nodecode.ai/v1/chat/completions');
	assert.equal(capturedAuth, 'Bearer sk-nc-testkey1234');
	assert.equal(capturedBody.model, 'nodecode-cyber-v1');
	assert.equal(capturedBody.reasoning_effort, 'high');
	assert.equal(capturedBody.prompt_cache_key, 'joplin-note-abc123');
	assert.equal(out.content, 'OK');
});

test('NodecodeClient retries 429 with Retry-After and redacts 401 errors', async () => {
	let calls = 0;
	const sleeps: number[] = [];

	const client = new NodecodeClient(
		{
			apiKey: 'sk-nc-retrykey999',
			baseUrl: 'https://api.nodecode.ai/v1',
			model: 'nodecode-cyber-v1',
			maxRetries: 2,
		},
		{
			sleepFn: async (ms) => {
				sleeps.push(ms);
			},
			fetchFn: async () => {
				calls++;
				if (calls === 1) {
					return jsonResponse({ error: { message: 'rate limited' } }, 429, { 'retry-after': '2' });
				}
				return jsonResponse({
					model: 'nodecode-cyber-v1',
					choices: [{ finish_reason: 'stop', message: { content: 'Recovered' } }],
					usage: { prompt_tokens: 5, completion_tokens: 3, total_tokens: 8 },
				});
			},
		},
	);

	const out = await client.chatCompletion([{ role: 'user', content: 'hi' }]);
	assert.equal(calls, 2);
	assert.deepEqual(sleeps, [2000]);
	assert.equal(out.content, 'Recovered');

	const badClient = new NodecodeClient(
		{
			apiKey: 'sk-nc-badkey555',
			baseUrl: 'https://api.nodecode.ai/v1',
			model: 'nodecode-cyber-v1',
			maxRetries: 2,
		},
		{
			fetchFn: async () => jsonResponse({ error: { message: 'Invalid key sk-nc-badkey555' } }, 401),
		},
	);

	await assert.rejects(
		() => badClient.chatCompletion([{ role: 'user', content: 'hi' }]),
		(err: Error) => {
			assert.match(err.message, /HTTP 401/);
			assert.ok(!err.message.includes('sk-nc-badkey555'));
			return true;
		},
	);
});

test('NodecodeClient checkConnection validates /models and /usage', async () => {
	const client = new NodecodeClient(
		{
			apiKey: 'sk-nc-check123',
			baseUrl: 'https://api.nodecode.ai/v1',
			model: 'nodecode-cyber-v1',
		},
		{
			fetchFn: async (input) => {
				if (input.endsWith('/models')) {
					return jsonResponse({ data: [{ id: 'nodecode-cyber-v1' }, { id: 'nodecode-decide-v1' }] });
				}
				return jsonResponse({ balance_usd: 12.5 });
			},
		},
	);

	const res = await client.checkConnection();
	assert.equal(res.ok, true);
	assert.equal(res.modelAvailable, true);
	assert.deepEqual(res.models, ['nodecode-cyber-v1', 'nodecode-decide-v1']);
	assert.deepEqual(res.usageSummary, { balance_usd: 12.5 });
	assert.equal(parseRetryAfterMs('3'), 3000);
});
