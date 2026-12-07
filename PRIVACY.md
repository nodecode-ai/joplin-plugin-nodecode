# Privacy and Zero Data Retention

`joplin-plugin-nodecode` is a local Joplin plugin maintained by Foresight Labs (Netherlands, EU).

- **Local settings only:** Your `sk-nc-` API key is stored locally via Joplin's secure settings API. The plugin never writes prompts, notes, or keys to disk or telemetry endpoints.
- **Explicit triggers only:** Note text is sent to `https://api.nodecode.ai/v1` (or your configured base URL) only when you explicitly invoke a plugin command or submit a message in the side panel.
- **Memory-only Zero Data Retention (ZDR):** Requests sent to Nodecode Cyber v1 are processed under Foresight Labs' [memory-only Zero Data Retention](https://nodecode.ai/zero-data-retention) architecture (GDPR, Netherlands, EU) - prompts and completions are never logged, persisted to disk, or used for model training.
- **Sanitized errors:** Error dialogs redact `sk-nc-` keys and bearer tokens automatically.

See [nodecode.ai/privacy](https://nodecode.ai/privacy) and [nodecode.ai/zero-data-retention](https://nodecode.ai/zero-data-retention) for full details.
