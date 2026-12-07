# Nodecode Cyber v1 for Joplin

Official MIT-licensed Joplin plugin connecting your local Markdown notes to [Nodecode Cyber v1](https://nodecode.ai/cyber) (`nodecode-cyber-v1`) - an abliterated, uncensored DeepSeek V4.1 Flash 1017 API with a 1M-token context window and [memory-only zero data retention (ZDR)](https://nodecode.ai/zero-data-retention), operated by Foresight Labs in the Netherlands (EU, GDPR).

Security researchers, penetration testers, and developers keep engagement notes, recon output, vulnerability writeups, and code snippets in encrypted Joplin notebooks. This plugin lets you analyze, summarize, and chat over those notes with Cyber v1 directly inside Joplin without data-retention logging or security-topic refusals.

## Features

- **Side-panel note chat (`Toggle Nodecode Cyber v1 panel`):** Open from the editor toolbar button or `Tools -> Nodecode Cyber v1`. Optionally attach the active note as context, then insert replies at the cursor, create a new note, or copy Markdown in one click.
- **Analyze note (`Analyze note with Nodecode Cyber v1`):** Reviews the active note or highlighted selection for security risks, defects, and concrete next steps, saving the report as a new note in the current notebook.
- **Summarize note (`Summarize note with Nodecode Cyber v1`):** Inserts a structured TL;DR, bullet takeaways, and action items directly into the current note.
- **Ask on selection (`Ask Nodecode Cyber v1 about selection`):** Available under `Tools -> Nodecode Cyber v1` and the editor right-click menu for custom transforms on highlighted code, logs, or Markdown.
- **Native reasoning and prompt caching:** Supports Cyber v1 `reasoning_effort` (`off`, `low`, `medium`, `high`), optional `<details>` reasoning blocks, and per-note `prompt_cache_key` for cached input rates (`$0.009/M`).
- **Connection and usage check (`Check Nodecode API connection and usage`):** Tests `/v1/models` and `/v1/usage` from inside Joplin.

## Setup

1. Install **Nodecode Cyber v1** from Joplin (`Tools -> Options -> Plugins`, search for `Nodecode Cyber v1`) or download the `.jpl` archive from [GitHub Releases](https://github.com/nodecode-ai/joplin-plugin-nodecode/releases).
2. Create an `sk-nc-` API key at [nodecode.ai/account/keys](https://nodecode.ai/account/keys) (pay as you go from `$5`, card or crypto, no KYC; see [Pricing](https://nodecode.ai/docs/pricing)).
3. Open `Tools -> Options -> Nodecode Cyber v1` in Joplin and paste your API key into **Nodecode API Key** (stored via Joplin's secure settings storage).
4. Run `Tools -> Nodecode Cyber v1 -> Check Nodecode API connection and usage` to verify access.

## Configuration

| Setting | Default | Notes |
| --- | --- | --- |
| Nodecode API Key | *(empty)* | `sk-nc-` key from [API keys](https://nodecode.ai/account/keys) |
| Model ID | `nodecode-cyber-v1` | 1,048,576 input / 131,072 output context ([Cyber v1 docs](https://nodecode.ai/docs/cyber)) |
| Reasoning effort | `medium` | `off`, `low`, `medium`, or `high` |
| Include reasoning block | `false` | Prepends collapsible `<details>` reasoning trace when enabled |
| Use per-note prompt cache key | `true` | Sends `joplin-note-<id>` cache key for repeated follow-ups |
| Max output tokens | `2048` | Range `128` to `32768` |
| API Base URL (advanced) | `https://api.nodecode.ai/v1` | HTTPS required (HTTP permitted only on localhost) |
| Request timeout (advanced) | `120` | Seconds (`10` to `600`) |
| Retries on 429/5xx (advanced) | `1` | Bounded exponential backoff with `Retry-After` support |

## Links

- [Nodecode Cyber v1](https://nodecode.ai/cyber) - model card and benchmarks
- [Cyber v1 API Documentation](https://nodecode.ai/docs/cyber) - endpoints, wire formats, and examples
- [Zero Data Retention](https://nodecode.ai/zero-data-retention) - memory-only ZDR architecture
- [Pricing](https://nodecode.ai/docs/pricing) - token rates and weekend discounts
- [Nodecode CLI](https://nodecode.ai/docs/install) - terminal coding and security agent
- [Privacy Policy](https://nodecode.ai/privacy)

## Development

```bash
npm ci
npm run typecheck
npm test
npm run dist
npm run verify
```

The build outputs `publish/ai.nodecode.joplin.jpl` and `publish/ai.nodecode.joplin.json`.

## License

MIT - Foresight Labs.
