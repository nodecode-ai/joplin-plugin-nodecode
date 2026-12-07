import joplin from 'api';
import { SettingItemType } from 'api/types';
import { DEFAULT_BASE_URL, DEFAULT_MODEL, NodecodeClientConfig, ReasoningEffort } from './client';
import { DEFAULT_SYSTEM_PROMPT } from './prompts';

export const SETTINGS_SECTION = 'nodecodeCyber';

export const SETTING_KEYS = {
	apiKey: 'nodecode.apiKey',
	baseUrl: 'nodecode.baseUrl',
	model: 'nodecode.model',
	reasoningEffort: 'nodecode.reasoningEffort',
	includeThinking: 'nodecode.includeThinking',
	maxTokens: 'nodecode.maxTokens',
	temperature: 'nodecode.temperature',
	usePromptCacheKey: 'nodecode.usePromptCacheKey',
	timeoutSeconds: 'nodecode.timeoutSeconds',
	maxRetries: 'nodecode.maxRetries',
	systemPrompt: 'nodecode.systemPrompt',
} as const;

export interface PluginConfig extends NodecodeClientConfig {
	includeThinking: boolean;
	usePromptCacheKey: boolean;
	systemPrompt: string;
}

export async function registerPluginSettings(): Promise<void> {
	await joplin.settings.registerSection(SETTINGS_SECTION, {
		label: 'Nodecode Cyber v1',
		iconName: 'fas fa-shield-alt',
		description:
			'Configure Nodecode Cyber v1 (https://nodecode.ai/cyber) - EU-based memory-only Zero Data Retention API. Create an sk-nc- API key at https://nodecode.ai/account/keys.',
	});

	await joplin.settings.registerSettings({
		[SETTING_KEYS.apiKey]: {
			value: '',
			type: SettingItemType.String,
			section: SETTINGS_SECTION,
			public: true,
			secure: true,
			label: 'Nodecode API Key',
			description: 'Your sk-nc- API key from https://nodecode.ai/account/keys (stored securely by Joplin).',
		},
		[SETTING_KEYS.model]: {
			value: DEFAULT_MODEL,
			type: SettingItemType.String,
			section: SETTINGS_SECTION,
			public: true,
			label: 'Model ID',
			description: 'Default: nodecode-cyber-v1 (abliterated DeepSeek V4.1 Flash 1017, 1M context, native FP8).',
		},
		[SETTING_KEYS.reasoningEffort]: {
			value: 'medium',
			type: SettingItemType.String,
			section: SETTINGS_SECTION,
			public: true,
			isEnum: true,
			options: {
				off: 'Off',
				low: 'Low',
				medium: 'Medium (default)',
				high: 'High',
			},
			label: 'Reasoning effort',
			description: 'Controls Cyber v1 reasoning depth before producing the final Markdown answer.',
		},
		[SETTING_KEYS.includeThinking]: {
			value: false,
			type: SettingItemType.Bool,
			section: SETTINGS_SECTION,
			public: true,
			label: 'Include reasoning block in output',
			description: 'When enabled, prepends a collapsible <details> reasoning trace before the final answer.',
		},
		[SETTING_KEYS.usePromptCacheKey]: {
			value: true,
			type: SettingItemType.Bool,
			section: SETTINGS_SECTION,
			public: true,
			label: 'Use per-note prompt cache key',
			description: 'Sends a deterministic per-note prompt_cache_key for follow-up questions to benefit from cached input pricing ($0.009/M).',
		},
		[SETTING_KEYS.maxTokens]: {
			value: 2048,
			type: SettingItemType.Int,
			section: SETTINGS_SECTION,
			public: true,
			minimum: 128,
			maximum: 32768,
			step: 128,
			label: 'Max output tokens',
			description: 'Maximum completion tokens per request.',
		},
		[SETTING_KEYS.temperature]: {
			value: '0.2',
			type: SettingItemType.String,
			section: SETTINGS_SECTION,
			public: true,
			advanced: true,
			label: 'Temperature',
			description: 'Sampling temperature between 0.0 and 2.0 (default: 0.2).',
		},
		[SETTING_KEYS.baseUrl]: {
			value: DEFAULT_BASE_URL,
			type: SettingItemType.String,
			section: SETTINGS_SECTION,
			public: true,
			advanced: true,
			label: 'API Base URL',
			description: 'OpenAI-compatible base URL (default: https://api.nodecode.ai/v1).',
		},
		[SETTING_KEYS.timeoutSeconds]: {
			value: 120,
			type: SettingItemType.Int,
			section: SETTINGS_SECTION,
			public: true,
			advanced: true,
			minimum: 10,
			maximum: 600,
			step: 10,
			label: 'Request timeout (seconds)',
			description: 'HTTP timeout per request (10-600s).',
		},
		[SETTING_KEYS.maxRetries]: {
			value: 1,
			type: SettingItemType.Int,
			section: SETTINGS_SECTION,
			public: true,
			advanced: true,
			minimum: 0,
			maximum: 3,
			step: 1,
			label: 'Retries on 429/5xx',
			description: 'Automatic retry count with backoff on rate limit or gateway errors.',
		},
		[SETTING_KEYS.systemPrompt]: {
			value: DEFAULT_SYSTEM_PROMPT,
			type: SettingItemType.String,
			section: SETTINGS_SECTION,
			public: true,
			advanced: true,
			label: 'System prompt',
			description: 'Custom instructions sent at the start of every Cyber v1 request.',
		},
	});
}

export async function loadPluginConfig(): Promise<PluginConfig> {
	const vals = await joplin.settings.values([
		SETTING_KEYS.apiKey,
		SETTING_KEYS.baseUrl,
		SETTING_KEYS.model,
		SETTING_KEYS.reasoningEffort,
		SETTING_KEYS.includeThinking,
		SETTING_KEYS.maxTokens,
		SETTING_KEYS.temperature,
		SETTING_KEYS.usePromptCacheKey,
		SETTING_KEYS.timeoutSeconds,
		SETTING_KEYS.maxRetries,
		SETTING_KEYS.systemPrompt,
	]);

	const rawEffort = String(vals[SETTING_KEYS.reasoningEffort] || 'medium');
	const reasoningEffort: ReasoningEffort =
		rawEffort === 'off' || rawEffort === 'low' || rawEffort === 'medium' || rawEffort === 'high'
			? rawEffort
			: 'medium';

	const parsedTemp = Number(vals[SETTING_KEYS.temperature]);
	const temperature = Number.isFinite(parsedTemp) ? parsedTemp : 0.2;

	return {
		apiKey: String(vals[SETTING_KEYS.apiKey] || ''),
		baseUrl: String(vals[SETTING_KEYS.baseUrl] || DEFAULT_BASE_URL),
		model: String(vals[SETTING_KEYS.model] || DEFAULT_MODEL),
		reasoningEffort,
		includeThinking: Boolean(vals[SETTING_KEYS.includeThinking]),
		maxTokens: Number(vals[SETTING_KEYS.maxTokens]) || 2048,
		temperature,
		usePromptCacheKey: vals[SETTING_KEYS.usePromptCacheKey] !== false,
		timeoutSeconds: Number(vals[SETTING_KEYS.timeoutSeconds]) || 120,
		maxRetries: Number(vals[SETTING_KEYS.maxRetries] ?? 1),
		systemPrompt: String(vals[SETTING_KEYS.systemPrompt] || DEFAULT_SYSTEM_PROMPT),
	};
}
