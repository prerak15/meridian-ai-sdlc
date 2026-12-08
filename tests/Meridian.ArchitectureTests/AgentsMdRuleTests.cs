using System.Reflection;
using System.Text.RegularExpressions;
using Meridian.Api.Controllers;
using Meridian.Application.Abstractions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc.Routing;

namespace Meridian.ArchitectureTests;

/// <summary>
/// The "Things Claude gets wrong" rules in AGENTS.md that a machine can check, enforced as tests so verify fails on
/// them. Source scans read the repository files; the rest use reflection.
/// </summary>
public sealed partial class AgentsMdRuleTests
{
    private static readonly Assembly Application = typeof(IDispatcher).Assembly;
    private static readonly Assembly Api = typeof(ApiControllerBase).Assembly;

    [Fact]
    public void Domain_and_Application_do_not_read_the_system_clock()
    {
        var hits = Scan(["src/Meridian.Domain", "src/Meridian.Application"], ["*.cs"], SystemClock());

        hits.ShouldBeEmpty("Time comes from TimeProvider (AGENTS.md).");
    }

    [Fact]
    public void No_raw_sql()
    {
        var hits = Scan(["src"], ["*.cs"], RawSql());

        hits.ShouldBeEmpty("Queries must also run on SQLite: no raw SQL (AGENTS.md).");
    }

    [Fact]
    public void No_personal_data_in_logs()
    {
        var csharp = Scan(["src"], ["*.cs"], CSharpLogLine()).Where(h => PersonalData().IsMatch(h));
        var client = Scan(["client/src"], ["*.ts", "*.vue"], ConsoleLine()).Where(h => PersonalData().IsMatch(h));

        csharp.Concat(client).ToList().ShouldBeEmpty("Never log PII: names, emails, dates of birth, VINs, phones (AGENTS.md).");
    }

    [Fact]
    public void No_warning_suppressions()
    {
        // Suppressions a person reviewed. Adding one here is a reviewable change; generated migrations are skipped.
        string[] allowed = ["src/Meridian.Application/Abstractions/Messaging.cs: #pragma warning disable CA1040"];

        var hits = Scan(["src"], ["*.cs"], CSharpSuppression())
            .Where(h => !allowed.Any(a => h.StartsWith(a, StringComparison.Ordinal)))
            .ToList();

        hits.ShouldBeEmpty("Warnings are errors: fix the cause instead of suppressing it (AGENTS.md).");
    }

    [Fact]
    public void State_changing_endpoints_require_a_policy()
    {
        // Anonymous on purpose: the development sign-in that issues the token.
        string[] anonymous = ["AuthController.DevToken"];

        var offenders = Api.GetTypes()
            .Where(t => typeof(ApiControllerBase).IsAssignableFrom(t) && !t.IsAbstract)
            .SelectMany(t => t.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly).Select(m => (Controller: t, Action: m)))
            .Where(x => x.Action.GetCustomAttributes<HttpMethodAttribute>().Any(a => a.HttpMethods.Any(IsStateChanging)))
            .Where(x => !HasPolicy(x.Controller, x.Action))
            .Select(x => $"{x.Controller.Name}.{x.Action.Name}")
            .Where(name => !anonymous.Contains(name))
            .ToList();

        offenders.ShouldBeEmpty("Every state-changing endpoint needs [Authorize(Policy = ...)] (AGENTS.md).");
    }

    [Fact]
    public void Every_dto_is_mirrored_in_the_client_types()
    {
        var interfaces = ParseInterfaces(File.ReadAllText(Path.Combine(RepoRoot, "client/src/types/api.ts")));
        var missing = new List<string>();

        foreach (var dto in Application.GetTypes().Where(t => t.IsPublic && t.Name.EndsWith("Dto", StringComparison.Ordinal)))
        {
            var name = dto.Name[..^3];
            if (!interfaces.ContainsKey(name))
            {
                missing.Add($"{dto.Name}: no 'export interface {name}' in client/src/types/api.ts");
                continue;
            }

            var properties = AllProperties(interfaces, name);
            missing.AddRange(dto.GetProperties(BindingFlags.Public | BindingFlags.Instance)
                .Select(p => char.ToLowerInvariant(p.Name[0]) + p.Name[1..])
                .Where(p => !properties.Contains(p))
                .Select(p => $"{dto.Name}.{p}: not in interface {name}"));
        }

        missing.ShouldBeEmpty("A new DTO field must be mirrored in client/src/types/api.ts (AGENTS.md).");
    }

    private static bool IsStateChanging(string method) => method is "POST" or "PUT" or "PATCH" or "DELETE";

    private static bool HasPolicy(Type controller, MethodInfo action) =>
        action.GetCustomAttributes<AuthorizeAttribute>().Concat(controller.GetCustomAttributes<AuthorizeAttribute>())
            .Any(a => !string.IsNullOrWhiteSpace(a.Policy));

    /// <summary>"export interface Name extends A, B { prop: …; prop?: … }" → name → (bases, properties).</summary>
    private static Dictionary<string, (string[] Bases, HashSet<string> Properties)> ParseInterfaces(string source) =>
        TsInterface().Matches(source).ToDictionary(
            m => m.Groups["name"].Value,
            m => (
                m.Groups["bases"].Value.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                    .Select(b => b.Split('<')[0]).ToArray(),
                TsProperty().Matches(m.Groups["body"].Value).Select(p => p.Groups[1].Value).ToHashSet()));

    private static HashSet<string> AllProperties(Dictionary<string, (string[] Bases, HashSet<string> Properties)> interfaces, string name)
    {
        var all = new HashSet<string>(interfaces[name].Properties);
        foreach (var b in interfaces[name].Bases.Where(interfaces.ContainsKey))
        {
            all.UnionWith(AllProperties(interfaces, b));
        }

        return all;
    }

    /// <summary>Lines matching <paramref name="pattern"/> as "path: line", skipping bin/, obj/, node_modules/ and Migrations/.</summary>
    private static List<string> Scan(string[] folders, string[] patterns, Regex pattern) =>
        folders
            .SelectMany(f => patterns.SelectMany(p => Directory.EnumerateFiles(Path.Combine(RepoRoot, f), p, SearchOption.AllDirectories)))
            .Select(path => Path.GetRelativePath(RepoRoot, path).Replace('\\', '/'))
            .Where(rel => !Skipped().IsMatch(rel))
            .SelectMany(rel => File.ReadLines(Path.Combine(RepoRoot, rel)).Where(l => pattern.IsMatch(l)).Select(l => $"{rel}: {l.Trim()}"))
            .ToList();

    private static string RepoRoot { get; } = FindRepoRoot();

    private static string FindRepoRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "Meridian.slnx")))
            {
                return dir.FullName;
            }
        }

        throw new InvalidOperationException("Meridian.slnx not found above " + AppContext.BaseDirectory);
    }

    [GeneratedRegex(@"(^|/)(bin|obj|node_modules|Migrations)/")]
    private static partial Regex Skipped();

    [GeneratedRegex(@"\bDateTime(Offset)?\.(Utc)?Now\b")]
    private static partial Regex SystemClock();

    [GeneratedRegex(@"\b(FromSql\w*|ExecuteSql\w*|SqlQuery\w*)\s*\(")]
    private static partial Regex RawSql();

    // Log calls and [LoggerMessage] declarations; Login/Logout are not logging.
    [GeneratedRegex(@"\b((?!Log(?:in|out))Log\w*|logger\.\w+)\s*\(|\[LoggerMessage\b")]
    private static partial Regex CSharpLogLine();

    [GeneratedRegex(@"\bconsole\.(log|info|warn|error|debug)\s*\(")]
    private static partial Regex ConsoleLine();

    [GeneratedRegex(@"\b(Email|FirstName|LastName|FullName|DateOfBirth|Vin|Phone)\b", RegexOptions.IgnoreCase)]
    private static partial Regex PersonalData();

    [GeneratedRegex(@"#pragma\s+warning\s+disable|\[(assembly:\s*)?SuppressMessage\b")]
    private static partial Regex CSharpSuppression();

    [GeneratedRegex(@"export\s+interface\s+(?<name>\w+)(?:<[^>{]*>)?(?:\s+extends\s+(?<bases>[^{]+))?\s*\{(?<body>[^}]*)\}")]
    private static partial Regex TsInterface();

    [GeneratedRegex(@"^\s*(?:readonly\s+)?(\w+)\??\s*:", RegexOptions.Multiline)]
    private static partial Regex TsProperty();
}
