---
applyTo: "src/**/*.cs,tests/**/*.cs"
description: "Backend pointers — detailed policy lives in skills"
---
- Follow the skills `insurance-domain-rules`, `secure-api-endpoint` and `ef-core-schema-change`.
- File-scoped namespaces, primary constructors, `sealed` by default, `[LoggerMessage]` for logging.
- Warnings are errors: fix them; never add `#pragma warning disable`/`<NoWarn>` without a justified comment.
- Tests: xUnit v3 + Shouldly, behaviour-sentence names, `TestData` builders, `MeridianApiFactory.CreateClientAsAsync("<persona>")`,
  `TestContext.Current.CancellationToken`.
