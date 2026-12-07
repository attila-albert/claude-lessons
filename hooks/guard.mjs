#!/usr/bin/env node
// PreToolUse hook: blocks a shell command that matches a hard rule in
// .claude/lessons-rules.json, and gives Claude the lesson as the reason.
// No rules file means nothing is blocked. A broken rule is skipped (and named on stderr);
// a broken file blocks nothing. Exits 0 in every case; the block is the JSON decision.
import { denyOutput, findViolation, loadRules, projectRoot, readInput, readText, rulesPath } from './lib.mjs';

try {
    const input = await readInput();
    const root = projectRoot(input);
    const { rules, errors } = loadRules(readText(rulesPath(root)));
    if (errors.length) process.stderr.write(`lessons: ${errors.join('; ')}\n`);
    const hit = findViolation(input, rules);
    if (hit) process.stdout.write(JSON.stringify(denyOutput(hit)));
} catch {
    /* fail open: a bug here must not stop all shell commands */
}
process.exit(0);
