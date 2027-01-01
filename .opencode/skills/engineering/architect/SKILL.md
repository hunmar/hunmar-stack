---
name: architect
description: "Design a public interface, data shape or ownership boundary before implementing across modules."
---

Trace one real caller through the components the change would touch.
Sketch two small alternatives using a concrete call, inputs, outputs,
state owner and failure behavior. Include an existing built-in when it
already provides the operation.

Walk the ordinary path and a retry or cancellation through each shape.
Prefer one owner per piece of state, one way to perform the operation,
and the least knowledge required of callers. Check which layer can go
away. If a prototype would settle the choice, identify the smallest one.

Return the chosen interface, the tradeoff that ruled out the other and
the first test a caller would run. Revisit the boundary if implementation
requires repeated workarounds. In a paired build, stay within this attempt.
