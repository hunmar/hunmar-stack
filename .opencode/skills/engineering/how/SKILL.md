---
name: how
description: "Explain how existing code works. Trace a request, CLI command or state change through its functions and files. Read-only."
---

State the question and the specific entry point you are tracing. Follow
one concrete input to its observable result. Use definitions, real call
sites and the test or runtime evidence that exercises the path.

For a small question, answer with the decisive branch and a source
pointer. For a subsystem, show the flow in order, who owns each state
transition, the persistent boundary and a failure or cancellation path.
Identify the invariant a maintainer would need to preserve.

Check a second path that could invalidate the explanation, such as a
retry, override or alternate caller. Distinguish observed behavior from
inferences about intent. Cite files and symbols, name any uncertainty
and leave the checkout unchanged.
