namespace Meridian.Application.Security;

public static class Roles
{
    public const string Agent = "Agent";
    public const string Underwriter = "Underwriter";
    public const string ClaimsAdjuster = "ClaimsAdjuster";
    public const string ClaimsManager = "ClaimsManager";
    public const string Admin = "Admin";

    public static IReadOnlyList<string> All { get; } = [Agent, Underwriter, ClaimsAdjuster, ClaimsManager, Admin];
}

/// <summary>Authorization policy names. Mapped to roles in the API layer.</summary>
public static class Policies
{
    public const string ManageCustomers = nameof(ManageCustomers);
    public const string QuotePolicies = nameof(QuotePolicies);
    public const string Underwrite = nameof(Underwrite);
    public const string ReportClaims = nameof(ReportClaims);
    public const string HandleClaims = nameof(HandleClaims);
    public const string Administer = nameof(Administer);
}
