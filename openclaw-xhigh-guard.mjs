#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_TARGET = '/root/.openclaw/workspace/.npm-global/lib/node_modules/openclaw/node_modules/@earendil-works/pi-ai/dist/models.js';
const SELFTEST = process.argv.includes('--selftest');
const selftestDir = SELFTEST ? fs.mkdtempSync(path.join(os.tmpdir(), 'openclaw-xhigh-guard-')) : undefined;
const selftestTarget = selftestDir ? path.join(selftestDir, 'models.js') : undefined;
const target = process.env.OPENCLAW_XHIGH_GUARD_TARGET || selftestTarget || DEFAULT_TARGET;
const marker = 'compatSupportsThinkingLevel(model, "xhigh")';
const helper = `function compatSupportsThinkingLevel(model, level) {\n    const efforts = model.compat?.supportedReasoningEfforts;\n    return Array.isArray(efforts) && efforts.some((effort) => effort === level);\n}\n`;
const oldSnippet = `const EXTENDED_THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh"];\nexport function getSupportedThinkingLevels(model) {`;
const newSnippet = `const EXTENDED_THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh"];\n${helper}export function getSupportedThinkingLevels(model) {`;
const oldCondition = `        if (level === "xhigh")\n            return mapped !== undefined;`;
const newCondition = `        if (level === "xhigh")\n            return mapped !== undefined || compatSupportsThinkingLevel(model, "xhigh");`;

function ts() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function die(message) {
  console.error(`[openclaw-xhigh-guard] ERROR: ${message}`);
  process.exit(1);
}

function writeSelftestFixture() {
  if (!SELFTEST || !selftestTarget) return;
  const fixture = `const EXTENDED_THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh"];
export function getSupportedThinkingLevels(model) {
    if (!model.reasoning)
        return ["off"];
    return EXTENDED_THINKING_LEVELS.filter((level) => {
        const mapped = model.thinkingLevelMap?.[level];
        if (mapped === null)
            return false;
        if (level === "xhigh")
            return mapped !== undefined;
        return true;
    });
}
export function clampThinkingLevel(model, level) {
    const availableLevels = getSupportedThinkingLevels(model);
    if (availableLevels.includes(level))
        return level;
    const requestedIndex = EXTENDED_THINKING_LEVELS.indexOf(level);
    if (requestedIndex === -1)
        return availableLevels[0] ?? "off";
    for (let i = requestedIndex; i < EXTENDED_THINKING_LEVELS.length; i++) {
        const candidate = EXTENDED_THINKING_LEVELS[i];
        if (availableLevels.includes(candidate))
            return candidate;
    }
    for (let i = requestedIndex - 1; i >= 0; i--) {
        const candidate = EXTENDED_THINKING_LEVELS[i];
        if (availableLevels.includes(candidate))
            return candidate;
    }
    return availableLevels[0] ?? "off";
}
`;
  fs.writeFileSync(selftestTarget, fixture, 'utf8');
  console.log(`[openclaw-xhigh-guard] selftest fixture: ${selftestTarget}`);
}

writeSelftestFixture();

if (!fs.existsSync(target)) {
  die(`target not found: ${target}`);
}

let text = fs.readFileSync(target, 'utf8');
let changed = false;

if (text.includes(marker)) {
  console.log(`[openclaw-xhigh-guard] already patched: ${target}`);
} else {
  if (!text.includes(oldSnippet)) {
    die('anchor not found for helper insertion; pi-ai models.js layout changed');
  }
  if (!text.includes(oldCondition)) {
    die('anchor not found for xhigh condition; pi-ai models.js layout changed');
  }
  const backup = `${target}.bak-openclaw-xhigh-guard-${ts()}`;
  fs.copyFileSync(target, backup);
  text = text.replace(oldSnippet, newSnippet).replace(oldCondition, newCondition);
  fs.writeFileSync(target, text, 'utf8');
  changed = true;
  console.log(`[openclaw-xhigh-guard] patched: ${target}`);
  console.log(`[openclaw-xhigh-guard] backup: ${backup}`);
}

// Validate using a fresh dynamic import with cache-busting.
const href = `${pathToFileURL(target).href}?xhigh_guard=${Date.now()}`;
const mod = await import(href);
const model = { reasoning: true, compat: { supportedReasoningEfforts: ['low', 'medium', 'high', 'xhigh'] } };
const plain = { reasoning: true };
const result = {
  compatClamp: mod.clampThinkingLevel(model, 'xhigh'),
  plainClamp: mod.clampThinkingLevel(plain, 'xhigh'),
};
if (result.compatClamp !== 'xhigh') {
  die(`validation failed: compat model clamps xhigh to ${result.compatClamp}`);
}
if (result.plainClamp !== 'high') {
  die(`validation failed: plain model clamps xhigh to ${result.plainClamp}, expected high`);
}
console.log(`[openclaw-xhigh-guard] validation ok: ${JSON.stringify(result)}${changed ? ' (changed)' : ''}`);
if (SELFTEST && selftestDir) {
  fs.rmSync(selftestDir, { recursive: true, force: true });
  console.log('[openclaw-xhigh-guard] selftest ok');
}

function pathToFileURL(filePath) {
  let resolved = path.resolve(filePath);
  const url = new URL('file://');
  url.pathname = resolved.split(path.sep).map(encodeURIComponent).join('/');
  return url;
}
