using System.Reflection;
using System.Text.RegularExpressions;
using Meridian.Application.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Infrastructure;
using Microsoft.Extensions.DependencyInjection;

namespace Meridian.IntegrationTests;

/// <summary>AGENTS.md: a new API policy must be mirrored in client/src/auth/permissions.ts, with the same roles.</summary>
public sealed partial class ClientPermissionsMirrorTests(MeridianApiFactory factory) : IClassFixture<MeridianApiFactory>
{
    [Fact]
    public async Task Every_api_policy_has_a_client_permission_with_the_same_roles()
    {
        var provider = factory.Services.GetRequiredService<IAuthorizationPolicyProvider>();
        var client = ClientPermissions();
        var mismatches = new List<string>();

        foreach (var name in typeof(Policies).GetFields(BindingFlags.Public | BindingFlags.Static).Where(f => f.IsLiteral).Select(f => (string)f.GetRawConstantValue()!))
        {
            var policy = await provider.GetPolicyAsync(name);
            if (policy is null)
            {
                mismatches.Add($"{name}: not registered in the API");
                continue;
            }

            var apiRoles = policy.Requirements.OfType<RolesAuthorizationRequirement>().SelectMany(r => r.AllowedRoles).Order().ToList();
            var key = char.ToLowerInvariant(name[0]) + name[1..];
            if (!client.TryGetValue(key, out var clientRoles))
            {
                mismatches.Add($"{name}: no '{key}' in client/src/auth/permissions.ts");
            }
            else if (!apiRoles.SequenceEqual(clientRoles.Order()))
            {
                mismatches.Add($"{name}: API roles [{string.Join(", ", apiRoles)}], client [{string.Join(", ", clientRoles)}]");
            }
        }

        mismatches.ShouldBeEmpty();
    }

    /// <summary>The <c>permissions</c> object: key → roles.</summary>
    private static Dictionary<string, List<string>> ClientPermissions()
    {
        var source = File.ReadAllText(Path.Combine(RepoRoot(), "client/src/auth/permissions.ts"));
        var block = PermissionsBlock().Match(source);
        block.Success.ShouldBeTrue("export const permissions = { … } not found in client/src/auth/permissions.ts");

        return PermissionEntry().Matches(block.Groups[1].Value).ToDictionary(
            m => m.Groups[1].Value,
            m => QuotedRole().Matches(m.Groups[2].Value).Select(r => r.Groups[1].Value).ToList());
    }

    private static string RepoRoot()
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

    [GeneratedRegex(@"export\s+const\s+permissions\s*=\s*\{([^}]*)\}")]
    private static partial Regex PermissionsBlock();

    [GeneratedRegex(@"(\w+)\s*:\s*\[([^\]]*)\]")]
    private static partial Regex PermissionEntry();

    [GeneratedRegex(@"'(\w+)'")]
    private static partial Regex QuotedRole();
}
