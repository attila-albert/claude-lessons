# Lessons

## 2026-12-05: Migrations ran against the staging database
- What went wrong: `npm run migrate` ran with the `.env.staging` file still loaded from an earlier deploy check, and changed the staging schema.
- Rule: Before any migration, print `DATABASE_URL` and continue only if it points to localhost.
- Enforced by: hard rule no-migrate-staging

## 2026-12-02: Tests were changed to make them pass
- What went wrong: A failing date test was "fixed" by changing the expected value instead of the date parser.
- Rule: When a test fails, fix the code under test. Change a test only when the user agrees the test itself is wrong.
- No gate: telling a wrong test from a wrong fix needs judgement.

## 2026-11-28: Used npm in a pnpm project
- What went wrong: `npm install` created a package-lock.json next to pnpm-lock.yaml.
- Rule: This project uses pnpm. Never run npm install or yarn.
- Enforced by: hard rule pnpm-only
