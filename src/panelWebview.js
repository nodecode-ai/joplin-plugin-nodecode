/* global webviewApi */
(function () {
	const messagesEl = document.getElementById('nc-messages');
	const inputEl = document.getElementById('nc-input');
	const sendBtn = document.getElementById('nc-send');
	const clearBtn = document.getElementById('nc-clear');
	const analyzeBtn = document.getElementById('nc-analyze');
	const summarizeBtn = document.getElementById('nc-summarize');
	const checkBtn = document.getElementById('nc-check');
	const includeNoteEl = document.getElementById('nc-include-note');
	const noteTitleEl = document.getElementById('nc-note-title');
	const statusEl = document.getElementById('nc-status');

	let busy = false;
	const entries = [];

	function setBusy(nextBusy, statusText) {
		busy = nextBusy;
		sendBtn.disabled = busy;
		analyzeBtn.disabled = busy;
		summarizeBtn.disabled = busy;
		checkBtn.disabled = busy;
		statusEl.textContent = statusText || (busy ? 'Waiting for Cyber v1...' : 'Ready (ZDR)');
	}

	function renderMessages() {
		messagesEl.innerHTML = '';
		if (!entries.length) {
			const empty = document.createElement('div');
			empty.className = 'nc-empty';
			empty.textContent =
				'Ask Nodecode Cyber v1 about the current note, security findings, or code snippets. Configure your sk-nc- API key under Tools -> Options -> Nodecode Cyber v1.';
			messagesEl.appendChild(empty);
			return;
		}

		entries.forEach((entry) => {
			const card = document.createElement('div');
			card.className = `nc-msg nc-msg-${entry.role}`;

			const roleRow = document.createElement('div');
			roleRow.className = 'nc-msg-role';
			const roleLabel = document.createElement('span');
			roleLabel.textContent =
				entry.role === 'user' ? 'You' : entry.role === 'assistant' ? 'Cyber v1' : 'Error';
			roleRow.appendChild(roleLabel);

			if (entry.meta) {
				const metaEl = document.createElement('span');
				metaEl.textContent = entry.meta;
				roleRow.appendChild(metaEl);
			}
			card.appendChild(roleRow);

			const body = document.createElement('pre');
			body.className = 'nc-msg-body';
			body.textContent = entry.content;
			card.appendChild(body);

			if (entry.role === 'assistant') {
				const tools = document.createElement('div');
				tools.className = 'nc-msg-tools';

				const insertBtn = document.createElement('button');
				insertBtn.className = 'nc-btn';
				insertBtn.textContent = 'Insert into note';
				insertBtn.addEventListener('click', () => {
					webviewApi.postMessage({ type: 'insertMarkdown', markdown: entry.content });
				});

				const newNoteBtn = document.createElement('button');
				newNoteBtn.className = 'nc-btn';
				newNoteBtn.textContent = 'New note';
				newNoteBtn.addEventListener('click', () => {
					webviewApi.postMessage({ type: 'createNote', markdown: entry.content });
				});

				const copyBtn = document.createElement('button');
				copyBtn.className = 'nc-btn';
				copyBtn.textContent = 'Copy';
				copyBtn.addEventListener('click', () => {
					webviewApi.postMessage({ type: 'copyText', text: entry.content });
					statusEl.textContent = 'Copied to clipboard';
				});

				tools.appendChild(insertBtn);
				tools.appendChild(newNoteBtn);
				tools.appendChild(copyBtn);
				card.appendChild(tools);
			}

			messagesEl.appendChild(card);
		});

		messagesEl.scrollTop = messagesEl.scrollHeight;
	}

	async function sendPrompt(promptText) {
		const text = (promptText || '').trim();
		if (!text || busy) return;

		entries.push({ role: 'user', content: text });
		renderMessages();
		setBusy(true, 'Calling nodecode-cyber-v1...');

		try {
			const res = await webviewApi.postMessage({
				type: 'chat',
				prompt: text,
				includeNote: Boolean(includeNoteEl.checked),
			});
			if (res && res.ok) {
				entries.push({ role: 'assistant', content: res.markdown, meta: res.meta || '' });
				setBusy(false, res.meta || 'Done');
			} else {
				entries.push({ role: 'error', content: (res && res.error) || 'Request failed.' });
				setBusy(false, 'Error');
			}
		} catch (err) {
			entries.push({ role: 'error', content: String(err && err.message ? err.message : err) });
			setBusy(false, 'Error');
		}
		renderMessages();
	}

	sendBtn.addEventListener('click', () => {
		const text = inputEl.value;
		inputEl.value = '';
		sendPrompt(text);
	});

	inputEl.addEventListener('keydown', (ev) => {
		if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
			ev.preventDefault();
			const text = inputEl.value;
			inputEl.value = '';
			sendPrompt(text);
		}
	});

	clearBtn.addEventListener('click', async () => {
		entries.length = 0;
		renderMessages();
		await webviewApi.postMessage({ type: 'clearHistory' });
		statusEl.textContent = 'Conversation cleared';
	});

	analyzeBtn.addEventListener('click', async () => {
		if (busy) return;
		setBusy(true, 'Analyzing note...');
		try {
			const res = await webviewApi.postMessage({ type: 'quickAction', action: 'analyze' });
			if (res && res.ok) {
				entries.push({ role: 'user', content: 'Analyze active note' });
				entries.push({ role: 'assistant', content: res.markdown, meta: res.meta || '' });
				setBusy(false, res.meta || 'Analysis ready');
			} else {
				entries.push({ role: 'error', content: (res && res.error) || 'Analysis failed.' });
				setBusy(false, 'Error');
			}
		} catch (err) {
			entries.push({ role: 'error', content: String(err && err.message ? err.message : err) });
			setBusy(false, 'Error');
		}
		renderMessages();
	});

	summarizeBtn.addEventListener('click', async () => {
		if (busy) return;
		setBusy(true, 'Summarizing note...');
		try {
			const res = await webviewApi.postMessage({ type: 'quickAction', action: 'summarize' });
			if (res && res.ok) {
				entries.push({ role: 'user', content: 'Summarize active note' });
				entries.push({ role: 'assistant', content: res.markdown, meta: res.meta || '' });
				setBusy(false, res.meta || 'Summary ready');
			} else {
				entries.push({ role: 'error', content: (res && res.error) || 'Summary failed.' });
				setBusy(false, 'Error');
			}
		} catch (err) {
			entries.push({ role: 'error', content: String(err && err.message ? err.message : err) });
			setBusy(false, 'Error');
		}
		renderMessages();
	});

	checkBtn.addEventListener('click', async () => {
		if (busy) return;
		setBusy(true, 'Checking API...');
		try {
			const res = await webviewApi.postMessage({ type: 'checkConnection' });
			if (res && res.ok) {
				entries.push({ role: 'assistant', content: res.summary, meta: 'API status' });
				setBusy(false, 'Connected');
			} else {
				entries.push({ role: 'error', content: (res && res.error) || 'Connection check failed.' });
				setBusy(false, 'Error');
			}
		} catch (err) {
			entries.push({ role: 'error', content: String(err && err.message ? err.message : err) });
			setBusy(false, 'Error');
		}
		renderMessages();
	});

	webviewApi.onMessage((ev) => {
		const msg = ev && ev.message ? ev.message : ev;
		if (!msg) return;
		if (msg.type === 'activeNote') {
			noteTitleEl.textContent = msg.title ? `Note: ${msg.title}` : 'No note selected';
		}
	});

	renderMessages();
	webviewApi.postMessage({ type: 'ready' });
})();
