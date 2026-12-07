---
name: harden
description: Turn a project lesson into a hard rule that blocks matching shell commands before they run. Use only when the user asks for a hard rule, a block, or to make a lesson enforced, for example "never let it run git push --force again".
argument-hint: "[the lesson or command to block]"
disable-model-invocation: true
---

# Make a hard rule

A hard rule is a regular expression checked against every Bash (and PowerShell) command Claude
Code is about to run. A match blocks the command, and Claude sees the rule's reason.

What to block: $ARGUMENTS

## Steps

1. Find the lesson in `.claude/lessons.md` that this rule enforces. If there is none, record it
   first with the learn skill, so every hard rule has a written reason.
2. Write the pattern. Keep it narrow: it should catch the mistake and nothing else.
   - JSON strings need double backslashes: `\\s+` in the file means `\s+` in the regex.
   - Matching is case-insensitive unless the rule sets `"flags": ""`.
   - Use `\\b` word boundaries so `rm` doesn't match `npm run format`.
3. Test the pattern before saving it. Run a short Node one-liner that prints whether the pattern
   matches two or three commands that must be blocked and two or three that must not. Show the result.
4. Add the rule to `.claude/lessons-rules.json` in the project root (create the file if missing):

```json
{
  "rules": [
    {
      "id": "no-force-push",
      "pattern": "\\bgit\\s+push\\b.*(--force\\b|\\s-f\\b)",
      "reason": "Never force-push. Push a new commit or ask the user. See lesson 2026-12-07 in .claude/lessons.md."
    }
  ]
}
```

   Fields: `id` (short, unique), `pattern` (regex), `reason` (what Claude should do instead),
   optional `tools` (default `["Bash", "PowerShell"]`), optional `flags` (default `"i"`),
   optional `enabled` (`false` switches the rule off).
5. Update the lesson's last line to `- Enforced by: hard rule <id>`.
6. Tell the user in one line which commands are now blocked and that they can switch the rule
   off by setting `"enabled": false` or deleting it.

Never add a hard rule the user didn't ask for, and never edit or disable an existing one to get
past a block. If a block looks wrong, stop and ask the user.
