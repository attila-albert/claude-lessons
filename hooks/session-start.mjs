#!/usr/bin/env node
// SessionStart hook: puts the project's lessons (.claude/lessons.md) into Claude's context.
// Runs on startup, resume, /clear and after compaction, so lessons survive a compaction.
// Read-only. On any problem it adds nothing and exits 0: it must never stop a session.
import { buildContext, lessonsPath, projectRoot, readInput, readText } from './lib.mjs';

try {
    const input = await readInput();
    const root = projectRoot(input);
    const text = buildContext(readText(lessonsPath(root)));
    if (text) {
        process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } }));
    }
} catch {
    /* never block a session */
}
process.exit(0);
