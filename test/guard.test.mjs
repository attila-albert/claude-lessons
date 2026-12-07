import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { findViolation, loadRules } from '../hooks/lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(here, '..', 'hooks', 'guard.mjs');
const EXAMPLE_RULES = fs.readFileSync(path.join(here, '..', 'examples', 'lessons-rules.json'), 'utf8');

const bash = (command, extra = {}) => ({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, ...extra });

function project(rulesText) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lessons-guard-'));
    if (rulesText !== undefined) {
        fs.mkdirSync(path.join(dir, '.claude'));
        fs.writeFileSync(path.join(dir, '.claude', 'lessons-rules.json'), rulesText);
    }
    return dir;
}
function runGuard(input, root) {
    return spawnSync(process.execPath, [SCRIPT], {
        input: JSON.stringify(input),
        encoding: 'utf8',
        env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    });
}

test('example rules: blocks what they should and nothing else', () => {
    const { rules, errors } = loadRules(EXAMPLE_RULES);
    assert.deepEqual(errors, []);
    const blocked = ['npm install', 'npm i lodash', '  yarn', 'yarn add x', 'npm ci', 'npx prisma migrate deploy --env staging'];
    const allowed = ['pnpm install', 'npm run build', 'npm test', 'git push --force', 'echo yarnball', 'pnpm migrate'];
    for (const c of blocked) assert.ok(findViolation(bash(c), rules), `should block: ${c}`);
    for (const c of allowed) assert.equal(findViolation(bash(c), rules), null, `should allow: ${c}`);
});

test('disabled rules are skipped', () => {
    const { rules } = loadRules(EXAMPLE_RULES);
    assert.ok(!rules.some((r) => r.id === 'no-force-push'));
});

test('bad JSON or bad regex: reported, never throws, nothing blocked by the broken rule', () => {
    assert.match(loadRules('{ nope').errors[0], /not valid JSON/);
    const { rules, errors } = loadRules(JSON.stringify({ rules: [{ id: 'bad', pattern: '(' }, { id: 'ok', pattern: 'rm\\s+-rf\\s+/' }, { id: 'empty' }] }));
    assert.equal(rules.length, 1);
    assert.equal(errors.length, 2);
});

test('a bare array of rules is accepted too', () => {
    assert.equal(loadRules('[{"pattern":"terraform\\\\s+destroy"}]').rules.length, 1);
});

test('only checks the listed tools; PowerShell by default', () => {
    const { rules } = loadRules(JSON.stringify({ rules: [{ id: 'rmr', pattern: 'Remove-Item\\b.*-Recurse' }] }));
    const ps = { tool_name: 'PowerShell', tool_input: { command: 'Remove-Item C:\\build -Recurse -Force' } };
    assert.ok(findViolation(ps, rules));
    assert.equal(findViolation({ tool_name: 'Write', tool_input: { command: 'Remove-Item x -Recurse' } }, rules), null);
    const bashOnly = loadRules(JSON.stringify({ rules: [{ pattern: 'x', tools: ['Bash'] }] })).rules;
    assert.equal(findViolation({ tool_name: 'PowerShell', tool_input: { command: 'x' } }, bashOnly), null);
});

test('Windows paths inside commands match with escaped backslashes', () => {
    const { rules } = loadRules(JSON.stringify({ rules: [{ id: 'sys', pattern: 'C:\\\\Windows\\\\System32' }] }));
    assert.ok(findViolation(bash('del C:\\Windows\\System32\\drivers\\etc\\hosts'), rules));
    assert.equal(findViolation(bash('dir C:\\Users\\dev'), rules), null);
});

test('case-insensitive by default; flags "" makes it case-sensitive; g flag ignored', () => {
    const ci = loadRules('[{"pattern":"DROP TABLE"}]').rules;
    assert.ok(findViolation(bash('psql -c "drop table users"'), ci));
    const cs = loadRules('[{"pattern":"DROP TABLE","flags":""}]').rules;
    assert.equal(findViolation(bash('psql -c "drop table users"'), cs), null);
    const g = loadRules('[{"pattern":"drop","flags":"gi"}]').rules;
    assert.ok(findViolation(bash('drop'), g));
    assert.ok(findViolation(bash('drop'), g), 'a g flag must not make the second test() fail');
});

test('hook: matching command -> PreToolUse deny JSON with the lesson as reason', () => {
    const root = project(EXAMPLE_RULES);
    const res = runGuard(bash('npm install left-pad', { cwd: root }), root);
    assert.equal(res.status, 0);
    const out = JSON.parse(res.stdout);
    assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse');
    assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
    assert.match(out.hookSpecificOutput.permissionDecisionReason, /pnpm-only.*Use pnpm install/);
});

test('hook: non-matching command, no rules file, broken file -> no output, exit 0', () => {
    for (const [root, cmd] of [[project(EXAMPLE_RULES), 'pnpm install'], [project(), 'npm install'], [project('{ broken'), 'npm install']]) {
        const res = runGuard(bash(cmd), root);
        assert.equal(res.status, 0);
        assert.equal(res.stdout, '');
    }
});

test('hook: a broken rule is named on stderr, the good ones still block', () => {
    const root = project(JSON.stringify({ rules: [{ id: 'bad', pattern: '[' }, { id: 'tf', pattern: 'terraform\\s+destroy', reason: 'Ask first.' }] }));
    const res = runGuard(bash('terraform destroy -auto-approve'), root);
    assert.match(res.stderr, /bad: bad pattern/);
    assert.equal(JSON.parse(res.stdout).hookSpecificOutput.permissionDecision, 'deny');
});
