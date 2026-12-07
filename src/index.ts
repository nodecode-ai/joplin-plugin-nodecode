import joplin from 'api';
import { MenuItemLocation, ToastType, ToolbarButtonLocation } from 'api/types';
import { ChatCompletionResult, ChatMessage, formatAssistantMarkdown, NodecodeClient } from './client';
import {
	buildAnalyzePrompt,
	buildCacheKey,
	buildChatMessages,
	buildSelectionPrompt,
	buildSummarizePrompt,
	escapeHtml,
} from './prompts';
import { loadPluginConfig, registerPluginSettings } from './settings';

function formatUsageMeta(res: ChatCompletionResult): string {
	const u = res.usage;
	if (!u.totalTokens) return res.model;
	const cached = u.cachedTokens > 0 ? `, ${u.cachedTokens} cached` : '';
	return `${res.model} (${u.promptTokens} in${cached}, ${u.completionTokens} out)`;
}

function buildPanelHtml(): string {
	return `
<div class="nc-root">
	<div class="nc-header">
		<div class="nc-title-row">
			<span class="nc-title">Nodecode Cyber v1</span>
			<span class="nc-badge">ZDR API</span>
		</div>
		<div class="nc-note-row">
			<span id="nc-note-title" class="nc-note-title">No note selected</span>
			<label><input id="nc-include-note" type="checkbox" checked /> Attach note</label>
		</div>
		<div class="nc-actions">
			<button id="nc-analyze" class="nc-btn" type="button">Analyze note</button>
			<button id="nc-summarize" class="nc-btn" type="button">Summarize</button>
			<button id="nc-check" class="nc-btn" type="button">Check API</button>
		</div>
	</div>
	<div id="nc-messages" class="nc-messages"></div>
	<div class="nc-composer">
		<textarea id="nc-input" class="nc-input" placeholder="Ask Cyber v1 about this note or security/code question... (Ctrl+Enter to send)"></textarea>
		<div class="nc-composer-bar">
			<span id="nc-status" class="nc-status">Ready (ZDR)</span>
			<div>
				<button id="nc-clear" class="nc-btn" type="button">Clear</button>
				<button id="nc-send" class="nc-btn nc-btn-primary" type="button">Send</button>
			</div>
		</div>
	</div>
</div>`;
}

async function getSelectedText(): Promise<string> {
	try {
		const selected = await joplin.commands.execute('selectedText');
		return typeof selected === 'string' ? selected : '';
	} catch {
		return '';
	}
}

async function insertIntoEditor(markdown: string): Promise<void> {
	await joplin.commands.execute('insertText', `\n\n${markdown}\n`);
}

async function createChildNote(title: string, body: string): Promise<void> {
	const folder = await joplin.workspace.selectedFolder();
	const payload: Record<string, string> = { title, body };
	if (folder && folder.id) {
		payload.parent_id = folder.id;
	}
	const created = await joplin.data.post(['notes'], null, payload);
	if (created && created.id) {
		await joplin.commands.execute('openNote', created.id);
	}
}

joplin.plugins.register({
	onStart: async function () {
		await registerPluginSettings();

		const chatHistory: ChatMessage[] = [];
		const panel = await joplin.views.panels.create('nodecode.cyberPanel');
		await joplin.views.panels.addScript(panel, './panel.css');
		await joplin.views.panels.addScript(panel, './panelWebview.js');
		await joplin.views.panels.setHtml(panel, buildPanelHtml());
		await joplin.views.panels.hide(panel);

		const promptDialog = await joplin.views.dialogs.create('nodecode.selectionDialog');

		const syncActiveNoteToPanel = async () => {
			try {
				const note = await joplin.workspace.selectedNote();
				joplin.views.panels.postMessage(panel, {
					type: 'activeNote',
					title: note ? note.title : '',
				});
			} catch {
				// Ignore transient startup races before panel is ready
			}
		};

		const runNoteAction = async (mode: 'analyze' | 'summarize') => {
			const note = await joplin.workspace.selectedNote();
			const selected = await getSelectedText();
			if (!note && !selected.trim()) {
				throw new Error('Select a note or text first.');
			}

			const config = await loadPluginConfig();
			const client = new NodecodeClient(config);
			const title = note?.title || 'Untitled Note';
			const sourceText = selected.trim() || note?.body || '';
			const prompt =
				mode === 'analyze'
					? buildAnalyzePrompt(title, sourceText, Boolean(selected.trim()))
					: buildSummarizePrompt(title, sourceText);

			const res = await client.chatCompletion(
				[
					{ role: 'system', content: config.systemPrompt },
					{ role: 'user', content: prompt },
				],
				{ promptCacheKey: buildCacheKey(note?.id, config.usePromptCacheKey) },
			);

			return {
				markdown: formatAssistantMarkdown(res, config.includeThinking),
				meta: formatUsageMeta(res),
				title,
			};
		};

		const runConnectionCheck = async () => {
			const config = await loadPluginConfig();
			const client = new NodecodeClient(config);
			const check = await client.checkConnection();
			const lines = [
				`Endpoint: ${check.baseUrl}`,
				`Model "${config.model}": ${check.modelAvailable ? 'available' : 'not listed in /models'}`,
				`Models visible: ${check.models.length ? check.models.join(', ') : '(none)'}`,
			];
			if (check.usageSummary) {
				lines.push(`Usage: ${JSON.stringify(check.usageSummary)}`);
			}
			return lines.join('\n');
		};

		await joplin.views.panels.onMessage(panel, async (message: Record<string, unknown>) => {
			try {
				switch (message.type) {
					case 'ready':
						await syncActiveNoteToPanel();
						return { ok: true };
					case 'clearHistory':
						chatHistory.length = 0;
						return { ok: true };
					case 'insertMarkdown':
						if (typeof message.markdown === 'string' && message.markdown.trim()) {
							await insertIntoEditor(message.markdown);
						}
						return { ok: true };
					case 'createNote':
						if (typeof message.markdown === 'string' && message.markdown.trim()) {
							const active = await joplin.workspace.selectedNote();
							const baseTitle = active?.title ? `${active.title} - Cyber v1` : 'Nodecode Cyber v1 Response';
							await createChildNote(baseTitle, message.markdown);
						}
						return { ok: true };
					case 'copyText':
						if (typeof message.text === 'string') {
							await joplin.clipboard.writeText(message.text);
						}
						return { ok: true };
					case 'checkConnection': {
						const summary = await runConnectionCheck();
						return { ok: true, summary };
					}
					case 'quickAction': {
						const action = message.action === 'summarize' ? 'summarize' : 'analyze';
						const out = await runNoteAction(action);
						return { ok: true, markdown: out.markdown, meta: out.meta };
					}
					case 'chat': {
						const prompt = typeof message.prompt === 'string' ? message.prompt.trim() : '';
						if (!prompt) return { ok: false, error: 'Prompt is empty.' };
						const includeNote = Boolean(message.includeNote);
						const note = includeNote ? await joplin.workspace.selectedNote() : null;
						const config = await loadPluginConfig();
						const client = new NodecodeClient(config);

						const messages = buildChatMessages({
							systemPrompt: config.systemPrompt,
							history: chatHistory,
							userMessage: prompt,
							includeNote,
							noteTitle: note?.title,
							noteBody: note?.body,
						});

						const res = await client.chatCompletion(messages, {
							promptCacheKey: buildCacheKey(note?.id, config.usePromptCacheKey),
						});
						const markdown = formatAssistantMarkdown(res, config.includeThinking);
						chatHistory.push({ role: 'user', content: prompt });
						chatHistory.push({ role: 'assistant', content: res.content || markdown });
						return { ok: true, markdown, meta: formatUsageMeta(res) };
					}
					default:
						return { ok: false, error: `Unknown message type: ${String(message.type)}` };
				}
			} catch (err) {
				return { ok: false, error: err instanceof Error ? err.message : String(err) };
			}
		});

		await joplin.workspace.onNoteSelectionChange(async () => {
			await syncActiveNoteToPanel();
		});

		await joplin.commands.register({
			name: 'nodecode.togglePanel',
			label: 'Toggle Nodecode Cyber v1 panel',
			iconName: 'fas fa-shield-alt',
			execute: async () => {
				const isVisible = await joplin.views.panels.visible(panel);
				await joplin.views.panels.show(panel, !isVisible);
				if (!isVisible) {
					await syncActiveNoteToPanel();
				}
			},
		});

		await joplin.commands.register({
			name: 'nodecode.analyzeNote',
			label: 'Analyze note with Nodecode Cyber v1',
			iconName: 'fas fa-search',
			execute: async () => {
				try {
					await joplin.views.dialogs.showToast({
						message: 'Running Nodecode Cyber v1 analysis...',
						type: ToastType.Info,
					});
					const out = await runNoteAction('analyze');
					await createChildNote(`${out.title} - Cyber v1 Analysis`, out.markdown);
					await joplin.views.dialogs.showToast({
						message: `Analysis created (${out.meta})`,
						type: ToastType.Success,
					});
				} catch (err) {
					await joplin.views.dialogs.showMessageBox(
						`Nodecode Cyber v1 error: ${err instanceof Error ? err.message : String(err)}`,
					);
				}
			},
		});

		await joplin.commands.register({
			name: 'nodecode.summarizeNote',
			label: 'Summarize note with Nodecode Cyber v1',
			iconName: 'fas fa-list-ul',
			execute: async () => {
				try {
					await joplin.views.dialogs.showToast({
						message: 'Summarizing note with Nodecode Cyber v1...',
						type: ToastType.Info,
					});
					const out = await runNoteAction('summarize');
					await insertIntoEditor(`## Cyber v1 Summary\n\n${out.markdown}`);
					await joplin.views.dialogs.showToast({
						message: `Summary inserted (${out.meta})`,
						type: ToastType.Success,
					});
				} catch (err) {
					await joplin.views.dialogs.showMessageBox(
						`Nodecode Cyber v1 error: ${err instanceof Error ? err.message : String(err)}`,
					);
				}
			},
		});

		await joplin.commands.register({
			name: 'nodecode.askSelection',
			label: 'Ask Nodecode Cyber v1 about selection',
			iconName: 'fas fa-terminal',
			execute: async () => {
				const selection = await getSelectedText();
				if (!selection.trim()) {
					await joplin.views.dialogs.showMessageBox('Select some text in the note editor first.');
					return;
				}
				const note = await joplin.workspace.selectedNote();
				const preview = selection.length > 240 ? `${selection.slice(0, 240)}...` : selection;
				await joplin.views.dialogs.setHtml(
					promptDialog,
					`<div style="font-family:sans-serif;padding:8px;">
						<h3 style="margin-top:0;">Ask Nodecode Cyber v1</h3>
						<p style="font-size:12px;opacity:0.8;">Selected: ${escapeHtml(preview)}</p>
						<form name="nodecodePrompt">
							<label for="instruction" style="display:block;margin-bottom:4px;font-weight:600;">Instruction</label>
							<textarea name="instruction" id="instruction" rows="4" style="width:100%;box-sizing:border-box;" placeholder="e.g. Review this script for security bugs, explain this command, or convert to a Markdown table"></textarea>
						</form>
					</div>`,
				);
				await joplin.views.dialogs.setButtons(promptDialog, [
					{ id: 'ok', title: 'Run Cyber v1' },
					{ id: 'cancel', title: 'Cancel' },
				]);
				const result = await joplin.views.dialogs.open(promptDialog);
				if (result.id !== 'ok') return;

				const instruction = String(result.formData?.nodecodePrompt?.instruction || '').trim();
				if (!instruction) return;

				try {
					const config = await loadPluginConfig();
					const client = new NodecodeClient(config);
					const res = await client.chatCompletion(
						[
							{ role: 'system', content: config.systemPrompt },
							{ role: 'user', content: buildSelectionPrompt(instruction, selection, note?.title) },
						],
						{ promptCacheKey: buildCacheKey(note?.id, config.usePromptCacheKey) },
					);
					const markdown = formatAssistantMarkdown(res, config.includeThinking);
					await insertIntoEditor(markdown);
				} catch (err) {
					await joplin.views.dialogs.showMessageBox(
						`Nodecode Cyber v1 error: ${err instanceof Error ? err.message : String(err)}`,
					);
				}
			},
		});

		await joplin.commands.register({
			name: 'nodecode.checkConnection',
			label: 'Check Nodecode API connection and usage',
			iconName: 'fas fa-plug',
			execute: async () => {
				try {
					const summary = await runConnectionCheck();
					await joplin.views.dialogs.showMessageBox(summary);
				} catch (err) {
					await joplin.views.dialogs.showMessageBox(
						`Nodecode API check failed: ${err instanceof Error ? err.message : String(err)}`,
					);
				}
			},
		});

		await joplin.views.toolbarButtons.create(
			'nodecode.togglePanelButton',
			'nodecode.togglePanel',
			ToolbarButtonLocation.EditorToolbar,
		);

		await joplin.views.menus.create(
			'nodecode.toolsMenu',
			'Nodecode Cyber v1',
			[
				{ commandName: 'nodecode.togglePanel' },
				{ commandName: 'nodecode.analyzeNote' },
				{ commandName: 'nodecode.summarizeNote' },
				{ commandName: 'nodecode.askSelection' },
				{ type: 'separator' },
				{ commandName: 'nodecode.checkConnection' },
			],
			MenuItemLocation.Tools,
		);

		await joplin.views.menuItems.create(
			'nodecode.editorContextAsk',
			'nodecode.askSelection',
			MenuItemLocation.EditorContextMenu,
		);
	},
});
