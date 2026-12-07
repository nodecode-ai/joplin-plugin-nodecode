#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const tar = require('tar');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const srcManifest = JSON.parse(fs.readFileSync(path.join(root, 'src', 'manifest.json'), 'utf8'));

assert.ok(pkg.name.startsWith('joplin-plugin-'), 'package name must start with joplin-plugin-');
assert.ok(Array.isArray(pkg.keywords) && pkg.keywords.includes('joplin-plugin'), 'keywords must include joplin-plugin');
assert.equal(pkg.version, srcManifest.version, 'package.json and manifest.json versions must match');

const jplPath = path.join(root, 'publish', `${srcManifest.id}.jpl`);
const infoPath = path.join(root, 'publish', `${srcManifest.id}.json`);
assert.ok(fs.existsSync(jplPath), `Missing ${jplPath}`);
assert.ok(fs.existsSync(infoPath), `Missing ${infoPath}`);

const pubManifest = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(jplPath)).digest('hex');
assert.equal(pubManifest._publish_hash, `sha256:${sha256}`, '_publish_hash must match .jpl SHA-256');
assert.equal(pubManifest.id, srcManifest.id);
assert.equal(pubManifest.homepage_url, 'https://nodecode.ai/cyber');
assert.equal(pubManifest.repository_url, 'https://github.com/nodecode-ai/joplin-plugin-nodecode');
assert.ok(Array.isArray(pubManifest.platforms) && pubManifest.platforms.includes('desktop'));

for (const iconRel of Object.values(pubManifest.icons || {})) {
	assert.ok(fs.existsSync(path.join(root, iconRel)), `Missing icon file ${iconRel}`);
}

const entries = [];
tar.t({
	file: jplPath,
	sync: true,
	onentry: (entry) => entries.push(entry.path),
});

for (const required of ['index.js', 'manifest.json', 'panel.css', 'panelWebview.js']) {
	assert.ok(entries.includes(required), `Archive missing ${required}; found: ${entries.join(', ')}`);
}

console.log(`VERIFIED ${pkg.name}@${pkg.version} (${srcManifest.id})`);
console.log(`  jpl: ${path.relative(root, jplPath)} (${fs.statSync(jplPath).size} B, sha256:${sha256.slice(0, 16)}...)`);
console.log(`  entries: ${entries.join(', ')}`);
