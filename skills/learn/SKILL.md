---
name: learn
description: Record a lesson after a mistake so it is not repeated. Use when the user says something went wrong, was wrong, broke, or was done against their instructions, when the user corrects you, or when a test, build or deploy fails because of something you did. Saves a short dated lesson to .claude/lessons.md, which is loaded at every session start.
argument-hint: "[what went wrong, optional]"
---

# Record a lesson

A lesson is only worth saving if it changes what happens next time. Work from evidence (the
user's words, error output, the diff, test results), not from memory. No apologies, no blame.

What went wrong (may be empty; then use the most recent mistake in this conversation): $ARGUMENTS

## 1. Answer four questions, briefly

1. **What was supposed to happen?** Quote the request, the plan or the rule that applied.
2. **What actually happened?** The facts and where they come from (command output, file, the user's message).
3. **Why the difference?** The cause. If you can check it (re-run, re-read, test), do. If you can't, say "unconfirmed".
4. **What changes next time?** One concrete rule, written so it can be followed without this conversation.

"Be more careful" or "from now on I will…" is not a rule. A rule names the situation and the action:
"Before running database migrations, check `DATABASE_URL` points to localhost."

## 2. Prefer a gate over a promise

Ask yourself whether the mistake can be caught mechanically:

- a **test** that fails on this exact mistake (write it now if it is small),
- a **lint rule or script check**,
- a **hard rule** that blocks the shell command: only with the user's yes, via the harden skill (`/lessons:harden`).

Write the result in the lesson as `Enforced by: <test / check / hard rule id>`, or `No gate: <why none is possible>`.

## 3. Save it

Edit `.claude/lessons.md` in the project root (create it, and the `.claude` folder, if missing).
Before adding, read the file: if a lesson already covers this, update that entry instead of adding a duplicate.
Put the new entry directly under the `# Lessons` heading, so the newest is on top. Use exactly this shape:

```markdown
# Lessons

## YYYY-MM-DD: <short title>
- What went wrong: <one or two sentences of fact>
- Rule: <the one rule to follow from now on>
- Enforced by: <test, check or hard rule id>   (or)   - No gate: <why none is possible>
```

Use today's date. Keep each lesson under about 80 words; the file is loaded into every session, so
short lessons cost less and get followed more.

## 4. Tell the user in one line

Say what the lesson is and where it is saved, for example:
"Saved lesson: check DATABASE_URL before migrations (.claude/lessons.md, no gate)."
If the mistake can be blocked by a command pattern, offer: "Want me to make this a hard rule? (/lessons:harden)".
Then continue the task with the rule applied.
