using System.ComponentModel.DataAnnotations;

namespace Meridian.Api.Security;

public sealed class JwtOptions
{
    public const string SectionName = "Auth:Jwt";

    /// <summary>
    /// When set (e.g. https://login.microsoftonline.com/{tenant}/v2.0) tokens are validated against the
    /// identity provider's published keys and <see cref="SigningKey"/> is ignored. Use this in every shared environment.
    /// </summary>
    public string? Authority { get; set; }

    [Required]
    public string Issuer { get; set; } = "meridian-dev";

    [Required]
    public string Audience { get; set; } = "meridian-api";

    /// <summary>Symmetric key for locally issued development tokens (≥ 32 chars). Never use in production.</summary>
    public string? SigningKey { get; set; }

    [Range(5, 1440)]
    public int TokenLifetimeMinutes { get; set; } = 480;
}

public sealed class AuthOptions
{
    public const string SectionName = "Auth";

    /// <summary>Enables POST /api/v1/auth/dev-token (persona login). MUST be false outside Development/Testing.</summary>
    public bool EnableDevTokens { get; set; }
}
