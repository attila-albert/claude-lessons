// Shared helpers for the lessons hooks. Node built-ins only, no dependencies.
import fs from 'node:fs';
import nodePath from 'node:path';

export const LESSONS_FILE = ['.claude', 'lessons.md'];
export const RULES_FILE = ['.claude', 'lessons-rules.json'];
export const MAX_CHARS = 6000;

// The project root: CLAUDE_PROJECT_DIR (set by Claude Code for every hook), then the
// cwd from the hook input, then the process cwd.
export function projectRoot(input = {}, env = process.env) {
    const fromEnv = String(env.CLAUDE_PROJECT_DIR || '').trim();
    if (fromEnv) return fromEnv;
    if (input && typeof input.cwd === 'string' && input.cwd.trim()) return input.cwd.trim();
    return process.cwd();
}

// `p` is a path module (node:path by default; tests pass path.win32 or path.posix).
export const lessonsPath = (root, p = nodePath) => p.join(root, ...LESSONS_FILE);
export const rulesPath = (root, p = nodePath) => p.join(root, ...RULES_FILE);

export function readText(file) {
    try {
        return fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
    } catch {
        return '';
    }
}

// Reads the hook's JSON input from stdin. Never hangs on a terminal, never throws.
export async function readInput(stream = process.stdin) {
    if (stream.isTTY) return {};
    let raw = '';
    try {
        stream.setEncoding('utf8');
        for await (const chunk of stream) raw += chunk;
    } catch {
        return {};
    }
    try {
        const v = JSON.parse(raw || '{}');
        return v && typeof v === 'object' ? v : {};
    } catch {
        return {};
    }
}

// ---------- lessons.md ----------

// One lesson = one "## " heading plus everything up to the next "## " heading.
// The heading starts with a date (YYYY-MM-DD); entries without one sort last.
export function parseLessons(text) {
    const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/);
    const out = [];
    let cur = null;
    for (const line of lines) {
        const h = /^##\s+(.*\S)\s*$/.exec(line);
        if (h) {
            if (cur) out.push(cur);
            const d = /^(\d{4}-\d{2}-\d{2})\b/.exec(h[1]);
            cur = { title: h[1], date: d ? d[1] : '', body: [] };
        } else if (cur) {
            cur.body.push(line);
        }
    }
    if (cur) out.push(cur);
    return out
        .map((l, i) => ({ ...l, index: i, body: l.body.join('\n').replace(/<!--[\s\S]*?-->/g, '').trim() }))
        .filter((l) => l.title || l.body);
}

// Newest first; for the same date (or no date) the one higher up in the file wins.
export function sortNewestFirst(lessons) {
    return [...lessons].sort((a, b) => {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return a.index - b.index;
    });
}

// The text put into the session: whole lessons only, newest first, within maxChars.
export function buildContext(text, { maxChars = MAX_CHARS, file = '.claude/lessons.md' } = {}) {
    const lessons = sortNewestFirst(parseLessons(text));
    if (!lessons.length) return '';
    const head = [
        `Project lessons from ${file}. Each one comes from a real mistake in this project. Follow them; they override habits and defaults.`,
        'When the user tells you something went wrong, or a check fails because of something you did, record it with the learn skill (/lessons:learn) before moving on.',
        '',
    ].join('\n');
    const parts = [];
    let size = head.length;
    let skipped = 0;
    for (const l of lessons) {
        const block = `## ${l.title}\n${l.body}`.trim() + '\n';
        if (size + block.length + 1 > maxChars) {
            skipped++;
            continue;
        }
        parts.push(block);
        size += block.length + 1;
    }
    if (!parts.length) return '';
    let out = head + parts.join('\n');
    if (skipped) out += `\n(${skipped} older lesson${skipped === 1 ? '' : 's'} not shown; read ${file} for all of them.)`;
    return out;
}

// ---------- lessons-rules.json ----------

const DEFAULT_TOOLS = ['Bash', 'PowerShell'];

// Returns { rules, errors }. A broken rule is skipped and reported, never fatal.
export function loadRules(text) {
    const errors = [];
    if (!String(text || '').trim()) return { rules: [], errors };
    let data;
    try {
        data = JSON.parse(String(text).replace(/^﻿/, ''));
    } catch (e) {
        return { rules: [], errors: [`lessons-rules.json is not valid JSON: ${e.message}`] };
    }
    const list = Array.isArray(data) ? data : Array.isArray(data && data.rules) ? data.rules : [];
    const rules = [];
    list.forEach((r, i) => {
        const name = (r && r.id) || `rule ${i + 1}`;
        if (!r || typeof r !== 'object') return errors.push(`${name}: not an object`);
        if (r.enabled === false) return;
        if (typeof r.pattern !== 'string' || !r.pattern) return errors.push(`${name}: missing "pattern"`);
        let re;
        try {
            re = new RegExp(r.pattern, typeof r.flags === 'string' ? r.flags.replace(/[gy]/g, '') : 'i');
        } catch (e) {
            return errors.push(`${name}: bad pattern: ${e.message}`);
        }
        const tools = Array.isArray(r.tools) && r.tools.length ? r.tools.map(String) : DEFAULT_TOOLS;
        rules.push({ id: String(r.id || `rule-${i + 1}`), re, tools, reason: String(r.reason || r.lesson || 'Blocked by a project lesson.') });
    });
    return { rules, errors };
}

// The command text a tool call would run, or '' for tools we don't check.
export function commandOf(input) {
    const ti = input && input.tool_input;
    if (!ti || typeof ti !== 'object') return '';
    return typeof ti.command === 'string' ? ti.command : '';
}

export function findViolation(input, rules) {
    const tool = String((input && input.tool_name) || '');
    const cmd = commandOf(input);
    if (!cmd) return null;
    for (const r of rules) {
        if (!r.tools.includes(tool)) continue;
        if (r.re.test(cmd)) return r;
    }
    return null;
}

export function denyOutput(rule, file = '.claude/lessons-rules.json') {
    return {
        hookSpecificOutput: {
            hookEventName: 'PreToolUse',
            permissionDecision: 'deny',
            permissionDecisionReason: `Blocked by project lesson "${rule.id}": ${rule.reason} (rule in ${file}; the user can edit or disable it there).`,
        },
    };
}
