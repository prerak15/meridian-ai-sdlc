---
description: "Stage 1 · Plan — brainstorm an idea, ticket or incident into intent.md"
agent: agent
argument-hint: "Backlog id (e.g. FEAT-02) or a description of the problem"
---
Use the **write-intent** skill.

Topic: ${input:topic:Backlog id or problem description}

If a backlog id was given, start from its entry in `docs/ai-sdlc/FEATURE-BACKLOG.md`, but treat it as the
originator's first words — still ask the clarifying questions. Ask at most two questions per turn.
When the idea is concrete, write `intent/<ID>-<slug>/intent.md` from the template (Status: draft) and stop.
Do not design the solution and do not touch source code.
