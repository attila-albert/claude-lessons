# claude-lessons

**Claude Code keeps making the same mistake in your project. This plugin makes it write the mistake down once, read it at the start of every session, and, for the rules you choose, physically block the command.**

A free, open-source plugin for [Claude Code](https://code.claude.com). Node only, no dependencies, works on macOS, Linux and Windows. MIT license.

## Install (30 seconds)

In Claude Code:

```
/plugin marketplace add attila-albert/claude-lessons
/plugin install lessons@ninja-builder
```

Then restart Claude Code (or run `/reload-plugins`). That's it. Nothing changes until your project has a lessons file, and nothing is ever blocked until you add a hard rule.

Needs Node.js 18 or newer on your `PATH`.

## Before and after

Transcripts below are shortened.

**Before.** Your project uses pnpm. You told Claude on Monday. On Wednesday, in a new session:

```
> add axios
● Bash(npm install axios)
  added 9 packages, and created package-lock.json
> we use pnpm. I told you this.
```

**After.** You told it once, it ran `/lessons:learn`, and `.claude/lessons.md` now has:

```markdown
## 2026-11-28: Used npm in a pnpm project
- What went wrong: `npm install` created a package-lock.json next to pnpm-lock.yaml.
- Rule: This project uses pnpm. Never run npm install or yarn.
- Enforced by: hard rule pnpm-only
```

Every new session starts with that lesson in context. And because you made it a hard rule, even if Claude slips:

```
> add axios
● Bash(npm install axios)
  ⎿ Blocked by project lesson "pnpm-only": This project uses pnpm. Use pnpm install / pnpm add instead.
● Bash(pnpm add axios)
  ⎿ Done
```

## How it works

| Part | What it does |
|---|---|
| **SessionStart hook** | Reads `.claude/lessons.md` and adds the lessons to Claude's context, newest first, up to about 6,000 characters (whole lessons only; it says how many older ones were left out). Runs on startup, resume, `/clear` and after compaction, so lessons survive a long session. |
| **`/lessons:learn`** | Records a lesson after a mistake. Claude answers four questions from the evidence: what was supposed to happen, what actually happened, why, and what changes next time. Then it saves one short, dated entry. Claude can also run it on its own when you tell it something went wrong. |
| **`/lessons:harden`** | Turns a lesson into a hard rule: a pattern that blocks matching shell commands. Only runs when you ask for it. |
| **PreToolUse hook** | Before every Bash or PowerShell command, checks it against `.claude/lessons-rules.json`. A match blocks the command and gives Claude the lesson as the reason, so it can pick a better way. |

Both files live in your repo, so you can review them in pull requests and your whole team gets the same lessons. Commit them like any other file.

## The lesson format

`.claude/lessons.md`, newest on top:

```markdown
# Lessons

## 2026-12-05: Migrations ran against the staging database
- What went wrong: `npm run migrate` ran with `.env.staging` still loaded and changed the staging schema.
- Rule: Before any migration, print DATABASE_URL and continue only if it points to localhost.
- Enforced by: hard rule no-migrate-staging

## 2026-12-02: Tests were changed to make them pass
- What went wrong: A failing test was "fixed" by changing the expected value instead of the code.
- Rule: When a test fails, fix the code under test. Change a test only when the user agrees it is wrong.
- No gate: telling a wrong test from a wrong fix needs judgement.
```

- Each lesson is a `## YYYY-MM-DD: title` heading and a few lines under it. The hook sorts by date, so order in the file doesn't matter.
- Every lesson ends with **`Enforced by:`** (the test, check or hard rule that catches the mistake) or **`No gate:`** with the reason none is possible. "Be more careful" or "from now on I will…" is not a rule; the skill tells Claude so.
- Keep each one short. They are loaded into every session, and short rules get followed.
- You can write and edit lessons by hand. HTML comments (`<!-- -->`) are ignored.

A full example is in [`examples/lessons.md`](examples/lessons.md).

## Hard rules

Lessons in context work most of the time. For the mistakes that must never happen again, add a hard rule. Ask Claude (`/lessons:harden never let it run npm install`) or write `.claude/lessons-rules.json` yourself:

```json
{
  "rules": [
    {
      "id": "pnpm-only",
      "pattern": "^\\s*(npm\\s+(i|install|ci|add)\\b|yarn(\\s|$))",
      "reason": "This project uses pnpm. Use pnpm install / pnpm add instead."
    },
    {
      "id": "no-force-push",
      "pattern": "\\bgit\\s+push\\b.*(--force\\b|\\s-f\\b)",
      "reason": "Never force-push. Push a new commit, or ask the user.",
      "enabled": false
    }
  ]
}
```

| Field | Required | Meaning |
|---|---|---|
| `id` | recommended | Short name shown in the block message |
| `pattern` | yes | JavaScript regular expression tested against the full command. In JSON, write `\\s` for `\s` |
| `reason` | recommended | What Claude sees when blocked. Say what to do instead |
| `tools` | no | Tools to check. Default `["Bash", "PowerShell"]` |
| `flags` | no | Regex flags. Default `"i"` (case-insensitive); `""` for case-sensitive |
| `enabled` | no | `false` switches the rule off without deleting it |

The plugin ships with **no rules**. Copy [`examples/lessons-rules.json`](examples/lessons-rules.json) as a starting point.

Good to know:

- A broken rule (bad regex, missing pattern) is skipped and named in the hook's error output; the other rules still work. A broken file blocks nothing.
- A hard rule is a pattern match, not a sandbox. It stops the mistakes Claude actually makes, like `npm install` in a pnpm repo. It won't stop someone determined to get around it.
- Claude Code's own `permissions.deny` setting can block commands too, with its own rule syntax. Hard rules add a regex, a reason Claude reads and acts on, and a link to the lesson behind it.

## FAQ

**Why not just put this in CLAUDE.md?**
You can, and you should keep project facts there. Lessons are different: each one is tied to a real mistake, dated, short, and says how it's enforced. Keeping them in their own file stops CLAUDE.md from growing into a wall of "NEVER" that gets skimmed, and the hard rules give the important ones a gate that doesn't depend on Claude reading anything.

**Does it send anything anywhere?**
No. The hooks read two files in your project and print JSON to Claude Code. No network, no telemetry.

**What does it cost in tokens?**
At most about 6,000 characters (roughly 1,500 tokens) at session start, and only if you have lessons. The hard-rule check costs nothing; it runs outside the model.

**Where is the project root?**
The folder Claude Code was started in (`CLAUDE_PROJECT_DIR`). Lessons are per project.

**Windows?**
Yes. The hooks are plain Node scripts, handle Windows paths and line endings, and check PowerShell commands as well as Bash. The tests run on Windows, macOS and Linux.

**Can I share lessons across projects?**
Not in this plugin, on purpose: most lessons are about one codebase. Copy a lesson into another project's file when it applies there too.

**How do I turn it off?**
`/plugin` → disable or uninstall `lessons`. Or delete the two files in `.claude/`.

## Development

```
node --test
```

Tests cover the lessons injection (order, size cap, Windows line endings, missing files), the rule blocking (matching, broken rules, tool filter, Windows paths in commands), and run both hook scripts end to end with sample input on stdin.

To try a local copy: `claude --plugin-dir /path/to/claude-lessons`.

## The full version

The full version is built into **Ninja Builder** (desktop app for Claude Code, Codex, Gemini and more): automatic reviews after failures, lessons loaded on every message, workflow checks — https://www.ninjabuilder.app

## License

MIT © Ninja Builder. See [LICENSE](LICENSE).
