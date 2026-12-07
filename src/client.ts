export type ReasoningEffort = 'off' | 'low' | 'medium' | 'high';

export interface ChatMessage {
	role: 'system' | 'user' | 'assistant';
	content: string;
}

export interface NodecodeClientConfig {
	apiKey: string;
	baseUrl: string;
	model: string;
	reasoningEffort?: ReasoningEffort;
	maxTokens?: number;
	temperature?: number;
	timeoutSeconds?: number;
	maxRetries?: number;
}

export interface TokenUsage {
	promptTokens: number;
	completionTokens: number;
	totalTokens: number;
	cachedTokens: number;
}

export interface ChatCompletionResult {
	content: string;
	reasoning: string;
	model: string;
	finishReason: string;
	usage: TokenUsage;
}

export interface ConnectionCheckResult {
	ok: boolean;
	baseUrl: string;
	modelAvailable: boolean;
	models: string[];
	usageSummary?: Record<string, unknown>;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export const DEFAULT_BASE_URL = 'https://api.nodecode.ai/v1';
export const DEFAULT_MODEL = 'nodecode-cyber-v1';

const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);

export function normalizeBaseUrl(rawUrl: string): string {
	const trimmed = (rawUrl || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		throw new Error(`Invalid Nodecode API base URL: "${trimmed}"`);
	}
	const isLocal =
		parsed.hostname === 'localhost' ||
		parsed.hostname === '127.0.0.1' ||
		parsed.hostname === '[::1]';
	if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
		throw new Error('Nodecode API base URL must use HTTPS (HTTP is allowed only for localhost).');
	}
	return trimmed;
}

export function sanitizeErrorMessage(message: string, apiKey?: string): string {
	let clean = String(message || 'Unknown error');
	if (apiKey && apiKey.trim().length >= 6) {
		clean = clean.split(apiKey.trim()).join('[REDACTED]');
	}
	clean = clean.replace(/sk-nc-[A-Za-z0-9_-]{4,}/g, 'sk-nc-[REDACTED]');
	clean = clean.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
	if (clean.length > 500) {
		clean = `${clean.slice(0, 500)}...`;
	}
	return clean;
}

export function parseRetryAfterMs(headerValue: string | null): number | null {
	if (!headerValue) return null;
	const seconds = Number(headerValue.trim());
	if (Number.isFinite(seconds) && seconds >= 0) {
		return Math.min(Math.round(seconds * 1000), 15000);
	}
	const dateMs = Date.parse(headerValue);
	if (Number.isFinite(dateMs)) {
		const diff = dateMs - Date.now();
		if (diff > 0) return Math.min(diff, 15000);
	}
	return null;
}

export function extractMessageText(raw: unknown): string {
	if (typeof raw === 'string') return raw;
	if (Array.isArray(raw)) {
		return raw
			.map((part) => {
				if (typeof part === 'string') return part;
				if (part && typeof part === 'object' && 'text' in part && typeof (part as { text?: unknown }).text === 'string') {
					return (part as { text: string }).text;
				}
				return '';
			})
			.filter(Boolean)
			.join('\n');
	}
	return '';
}

export function parseChatCompletion(payload: unknown, fallbackModel: string): ChatCompletionResult {
	if (!payload || typeof payload !== 'object') {
		throw new Error('Invalid JSON response from Nodecode API.');
	}
	const data = payload as Record<string, unknown>;
	const choices = Array.isArray(data.choices) ? data.choices : [];
	if (!choices.length || !choices[0] || typeof choices[0] !== 'object') {
		throw new Error('Nodecode API returned no completion choices.');
	}
	const first = choices[0] as Record<string, unknown>;
	const message = (first.message && typeof first.message === 'object' ? first.message : {}) as Record<string, unknown>;

	const content = extractMessageText(message.content).trim();
	const rawReasoning =
		typeof message.reasoning === 'string'
			? message.reasoning
			: typeof message.reasoning_content === 'string'
				? message.reasoning_content
				: '';
	const reasoning = rawReasoning.trim();

	const usageObj = (data.usage && typeof data.usage === 'object' ? data.usage : {}) as Record<string, unknown>;
	const promptDetails = (
		usageObj.prompt_tokens_details && typeof usageObj.prompt_tokens_details === 'object'
			? usageObj.prompt_tokens_details
			: {}
	) as Record<string, unknown>;

	const promptTokens = Number(usageObj.prompt_tokens) || 0;
	const completionTokens = Number(usageObj.completion_tokens) || 0;
	const totalTokens = Number(usageObj.total_tokens) || promptTokens + completionTokens;
	const cachedTokens = Number(promptDetails.cached_tokens) || 0;

	return {
		content,
		reasoning,
		model: typeof data.model === 'string' ? data.model : fallbackModel,
		finishReason: typeof first.finish_reason === 'string' ? first.finish_reason : 'stop',
		usage: {
			promptTokens,
			completionTokens,
			totalTokens,
			cachedTokens,
		},
	};
}

export function formatAssistantMarkdown(result: ChatCompletionResult, includeThinking: boolean): string {
	if (includeThinking && result.reasoning) {
		const block = `<details>\n<summary>Reasoning</summary>\n\n${result.reasoning}\n\n</details>`;
		return result.content ? `${block}\n\n${result.content}` : block;
	}
	return result.content || result.reasoning;
}

export class NodecodeClient {
	private readonly apiKey: string;
	private readonly baseUrl: string;
	private readonly model: string;
	private readonly reasoningEffort: ReasoningEffort;
	private readonly maxTokens: number;
	private readonly temperature: number;
	private readonly timeoutMs: number;
	private readonly maxRetries: number;
	private readonly fetchFn: FetchLike;
	private readonly sleepFn: (ms: number) => Promise<void>;

	constructor(
		config: NodecodeClientConfig,
		deps?: { fetchFn?: FetchLike; sleepFn?: (ms: number) => Promise<void> },
	) {
		this.apiKey = (config.apiKey || '').trim();
		this.baseUrl = normalizeBaseUrl(config.baseUrl || DEFAULT_BASE_URL);
		this.model = (config.model || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
		this.reasoningEffort = config.reasoningEffort || 'medium';
		this.maxTokens = Math.max(64, Math.min(Number(config.maxTokens) || 2048, 32768));
		this.temperature = Math.max(0, Math.min(Number(config.temperature ?? 0.2), 2));
		this.timeoutMs = Math.max(10, Math.min(Number(config.timeoutSeconds) || 120, 600)) * 1000;
		this.maxRetries = Math.max(0, Math.min(Number(config.maxRetries ?? 1), 3));
		this.fetchFn = deps?.fetchFn || ((input, init) => fetch(input, init));
		this.sleepFn = deps?.sleepFn || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
	}

	private ensureApiKey(): void {
		if (!this.apiKey) {
			throw new Error(
				'Nodecode API key is not configured. Open Tools -> Options -> Nodecode Cyber v1 and add your sk-nc- key from https://nodecode.ai/account/keys.',
			);
		}
	}

	private async requestJson(path: string, init: RequestInit): Promise<unknown> {
		this.ensureApiKey();
		const url = `${this.baseUrl}${path}`;
		let lastError: Error | null = null;

		for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
			const controller = new AbortController();
			const timer = setTimeout(() => controller.abort(), this.timeoutMs);
			try {
				const resp = await this.fetchFn(url, {
					...init,
					signal: controller.signal,
					headers: {
						Authorization: `Bearer ${this.apiKey}`,
						'Content-Type': 'application/json',
						Accept: 'application/json',
						'User-Agent': 'joplin-plugin-nodecode/0.1.0',
						...(init.headers || {}),
					},
				});

				if (resp.ok) {
					return await resp.json();
				}

				const rawText = await resp.text().catch(() => '');
				let detail = rawText;
				try {
					const errJson = JSON.parse(rawText) as { error?: { message?: string } | string };
					if (typeof errJson.error === 'string') {
						detail = errJson.error;
					} else if (errJson.error && typeof errJson.error.message === 'string') {
						detail = errJson.error.message;
					}
				} catch {
					// keep raw text
				}

				const safeDetail = sanitizeErrorMessage(detail || resp.statusText, this.apiKey);
				lastError = new Error(`Nodecode API HTTP ${resp.status}: ${safeDetail}`);

				if (RETRYABLE_STATUSES.has(resp.status) && attempt < this.maxRetries) {
					const retryMs = parseRetryAfterMs(resp.headers.get('retry-after')) ?? Math.min(1000 * 2 ** attempt, 8000);
					await this.sleepFn(retryMs);
					continue;
				}
				throw lastError;
			} catch (err) {
				if (err instanceof Error && err.name === 'AbortError') {
					lastError = new Error(`Nodecode API request timed out after ${Math.round(this.timeoutMs / 1000)}s.`);
				} else if (err instanceof Error) {
					lastError = new Error(sanitizeErrorMessage(err.message, this.apiKey));
				} else {
					lastError = new Error(sanitizeErrorMessage(String(err), this.apiKey));
				}

				const isHttpNonRetryable = /Nodecode API HTTP (400|401|402|403|404|422):/.test(lastError.message);
				if (!isHttpNonRetryable && attempt < this.maxRetries) {
					await this.sleepFn(Math.min(1000 * 2 ** attempt, 8000));
					continue;
				}
				throw lastError;
			} finally {
				clearTimeout(timer);
			}
		}

		throw lastError || new Error('Nodecode API request failed.');
	}

	async chatCompletion(
		messages: ChatMessage[],
		options?: {
			promptCacheKey?: string;
			maxTokens?: number;
			temperature?: number;
		},
	): Promise<ChatCompletionResult> {
		const body: Record<string, unknown> = {
			model: this.model,
			messages,
			max_tokens: options?.maxTokens ?? this.maxTokens,
			temperature: options?.temperature ?? this.temperature,
		};

		if (this.reasoningEffort && this.reasoningEffort !== 'off') {
			body.reasoning_effort = this.reasoningEffort;
		}
		if (options?.promptCacheKey) {
			body.prompt_cache_key = options.promptCacheKey;
		}

		const payload = await this.requestJson('/chat/completions', {
			method: 'POST',
			body: JSON.stringify(body),
		});

		return parseChatCompletion(payload, this.model);
	}

	async checkConnection(): Promise<ConnectionCheckResult> {
		const modelsPayload = (await this.requestJson('/models', { method: 'GET' })) as {
			data?: Array<{ id?: string }>;
		};
		const models = Array.isArray(modelsPayload?.data)
			? modelsPayload.data.map((m) => String(m.id || '')).filter(Boolean)
			: [];

		let usageSummary: Record<string, unknown> | undefined;
		try {
			const usagePayload = await this.requestJson('/usage', { method: 'GET' });
			if (usagePayload && typeof usagePayload === 'object') {
				usageSummary = usagePayload as Record<string, unknown>;
			}
		} catch {
			// /usage is optional if a custom compatible endpoint does not expose it
		}

		return {
			ok: true,
			baseUrl: this.baseUrl,
			modelAvailable: models.includes(this.model),
			models,
			usageSummary,
		};
	}
}
