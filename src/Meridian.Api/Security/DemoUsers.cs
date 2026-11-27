using Meridian.Application.Security;

namespace Meridian.Api.Security;

public sealed record DemoUser(string UserName, string DisplayName, string Title, IReadOnlyList<string> Roles);

/// <summary>Development personas. In shared environments users and roles come from Microsoft Entra ID.</summary>
public static class DemoUsers
{
    public static IReadOnlyList<DemoUser> All { get; } =
    [
        new("agent", "Alex Agent", "Insurance Agent", [Roles.Agent]),
        new("underwriter", "Uma Underwriter", "Senior Underwriter", [Roles.Underwriter]),
        new("adjuster", "Adam Adjuster", "Claims Adjuster", [Roles.ClaimsAdjuster]),
        new("adjuster2", "Ava Adjuster", "Claims Adjuster", [Roles.ClaimsAdjuster]),
        new("manager", "Maria Manager", "Claims Manager", [Roles.ClaimsManager]),
        new("admin", "Ada Admin", "Platform Administrator", [Roles.Admin]),
    ];

    public static DemoUser? Find(string userName) =>
        All.FirstOrDefault(u => string.Equals(u.UserName, userName, StringComparison.OrdinalIgnoreCase));
}
