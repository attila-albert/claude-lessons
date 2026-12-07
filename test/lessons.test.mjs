import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildContext, lessonsPath, parseLessons, projectRoot, rulesPath, sortNewestFirst } from '../hooks/lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(here, '..', 'hooks', 'session-start.mjs');

const SAMPLE = `# Lessons

## 2026-11-01: Old lesson
- What went wrong: old.
- Rule: old rule.
- No gate: none.

## 2026-12-05: Newest lesson
- What went wrong: new.
- Rule: new rule.
- Enforced by: test/x.test.js
<!-- a note for humans -->

## 2026-11-20: Middle lesson
- Rule: middle rule.
`;

function tmpProject(files = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lessons-test-'));
    for (const [rel, body] of Object.entries(files)) {
        const f = path.join(dir, rel);
        fs.mkdirSync(path.dirname(f), { recursive: true });
        fs.writeFileSync(f, body);
    }
    return dir;
}

function runHook(input, env = {}) {
    const res = spawnSync(process.execPath, [SCRIPT], {
        input: typeof input === 'string' ? input : JSON.stringify(input),
        encoding: 'utf8',
        env: { ...process.env, CLAUDE_PROJECT_DIR: '', ...env },
    });
    return res;
}

test('parses entries, drops HTML comments, keeps file order index', () => {
    const l = parseLessons(SAMPLE);
    assert.equal(l.length, 3);
    assert.equal(l[1].date, '2026-12-05');
    assert.ok(!l[1].body.includes('note for humans'));
});

test('sorts newest first regardless of file order', () => {
    const titles = sortNewestFirst(parseLessons(SAMPLE)).map((l) => l.title);
    assert.deepEqual(titles, ['2026-12-05: Newest lesson', '2026-11-20: Middle lesson', '2026-11-01: Old lesson']);
});

test('undated entries go last, in file order', () => {
    const l = sortNewestFirst(parseLessons('## No date A\nx\n## 2026-01-01: dated\ny\n## No date B\nz\n'));
    assert.deepEqual(l.map((x) => x.title), ['2026-01-01: dated', 'No date A', 'No date B']);
});

test('handles Windows line endings and a BOM', () => {
    const crlf = '\uFEFF' + SAMPLE.replace(/\n/g, '\r\n');
    const l = parseLessons(crlf);
    assert.equal(l.length, 3);
    assert.ok(!l.some((x) => x.title.includes('\r') || x.body.includes('\r')));
    assert.ok(buildContext(crlf).includes('## 2026-12-05: Newest lesson'));
});

test('context is capped at whole lessons and says how many were left out', () => {
    const many = Array.from({ length: 50 }, (_, i) => `## 2026-01-${String((i % 28) + 1).padStart(2, '0')}: lesson ${i}\n- Rule: ${'word '.repeat(40)}`).join('\n\n');
    const ctx = buildContext(many, { maxChars: 2000 });
    assert.ok(ctx.length <= 2200, `too long: ${ctx.length}`);
    assert.match(ctx, /older lessons not shown/);
    // Every included lesson is complete (ends with the full rule text).
    const blocks = ctx.split('\n## ').slice(1);
    assert.ok(blocks.length > 0);
    for (const block of blocks) assert.equal((block.match(/word/g) || []).length, 40, 'a lesson was cut mid-way');
});

test('empty or heading-only file gives no context', () => {
    assert.equal(buildContext(''), '');
    assert.equal(buildContext('# Lessons\n\nNothing yet.\n'), '');
});

test('project root: CLAUDE_PROJECT_DIR, then input cwd, then process cwd', () => {
    assert.equal(projectRoot({ cwd: '/a' }, { CLAUDE_PROJECT_DIR: '/b' }), '/b');
    assert.equal(projectRoot({ cwd: '/a' }, {}), '/a');
    assert.equal(projectRoot({}, {}), process.cwd());
});

test('Windows paths: lessons and rules files resolve under a drive-letter root', () => {
    assert.equal(lessonsPath('C:\\Users\\dev\\My Project', path.win32), 'C:\\Users\\dev\\My Project\\.claude\\lessons.md');
    assert.equal(rulesPath('C:/Users/dev/My Project', path.win32), 'C:\\Users\\dev\\My Project\\.claude\\lessons-rules.json');
    assert.equal(lessonsPath('\\\\server\\share\\repo', path.win32), '\\\\server\\share\\repo\\.claude\\lessons.md');
    assert.equal(lessonsPath('/home/dev/repo', path.posix), '/home/dev/repo/.claude/lessons.md');
});

test('hook: prints SessionStart JSON with the lessons, newest first', () => {
    const dir = tmpProject({ '.claude/lessons.md': SAMPLE });
    const res = runHook({ session_id: 's1', cwd: dir, hook_event_name: 'SessionStart', source: 'startup' });
    assert.equal(res.status, 0);
    const out = JSON.parse(res.stdout);
    assert.equal(out.hookSpecificOutput.hookEventName, 'SessionStart');
    const ctx = out.hookSpecificOutput.additionalContext;
    assert.ok(ctx.indexOf('Newest lesson') < ctx.indexOf('Middle lesson'));
    assert.ok(ctx.indexOf('Middle lesson') < ctx.indexOf('Old lesson'));
});

test('hook: CLAUDE_PROJECT_DIR wins over cwd (path with spaces)', () => {
    const dir = tmpProject({ 'sub dir/.claude/lessons.md': SAMPLE });
    const res = runHook({ cwd: os.tmpdir(), source: 'compact' }, { CLAUDE_PROJECT_DIR: path.join(dir, 'sub dir') });
    assert.equal(res.status, 0);
    assert.match(JSON.parse(res.stdout).hookSpecificOutput.additionalContext, /Newest lesson/);
});

test('hook: no lessons file, bad input or empty stdin -> no output, exit 0', () => {
    const dir = tmpProject();
    for (const input of [{ cwd: dir }, 'not json', '']) {
        const res = runHook(input, { CLAUDE_PROJECT_DIR: typeof input === 'object' ? '' : dir });
        assert.equal(res.status, 0);
        assert.equal(res.stdout, '');
    }
});
