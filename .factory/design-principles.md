# Design principles

Prefer reliability and a reversible change over throughput. The owner decides
whether a candidate lands. Show the actual diff and the cost of reversing it.

When two solutions pass, favor the one with fewer new dependencies and less
state. Preserve existing interfaces unless the task explicitly changes them.
For migrations, authentication, billing or data deletion, get a design decision
from the owner before implementing. Record the decision and its reason here.

Provisional tradeoff to revisit after five tasks: spend the extra review time
for two independent implementations when a failure could affect user data.
