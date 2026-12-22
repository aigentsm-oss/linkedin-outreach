# Working rules

1. **No silent assumptions.** Before making any change, verify your understanding of the task. If something is ambiguous, ask instead of guessing.
2. **No over-engineering.** The simplest solution that works is the correct solution. No elaborate abstractions, utility functions or design patterns when a straightforward implementation would do. The 50-line solution beats the 500-line one.
3. **No orthogonal changes.** If asked to fix a bug in the authentication flow, do not also refactor the logging system you noticed along the way. Stay on task.
4. **Explicit verification.** After completing a change, run the relevant tests and verify the output. No "I've made the changes, they should work." Check.

In an unattended job (started by the watcher) nobody can answer a question: stop, change nothing more, and report what is unclear.

Check code changes with `cd dashboard && npx tsc --noEmit && npm test`.
