using System.Security.Claims;
using System.Text;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace Meridian.Api.Security;

public sealed record TokenResponse(string AccessToken, DateTimeOffset ExpiresAt, UserInfo User);

public sealed record UserInfo(string UserName, string DisplayName, IReadOnlyList<string> Roles);

public sealed class TokenService(IOptions<JwtOptions> options, TimeProvider clock)
{
    public TokenResponse Issue(DemoUser user)
    {
        var jwt = options.Value;
        if (string.IsNullOrWhiteSpace(jwt.SigningKey))
        {
            throw new InvalidOperationException("Auth:Jwt:SigningKey is not configured; dev tokens cannot be issued.");
        }

        var now = clock.GetUtcNow();
        var expires = now.AddMinutes(jwt.TokenLifetimeMinutes);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.UserName),
            new(JwtRegisteredClaimNames.Name, user.DisplayName),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
        };
        claims.AddRange(user.Roles.Select(r => new Claim(ClaimNames.Role, r)));

        var descriptor = new SecurityTokenDescriptor
        {
            Issuer = jwt.Issuer,
            Audience = jwt.Audience,
            Subject = new ClaimsIdentity(claims),
            IssuedAt = now.UtcDateTime,
            NotBefore = now.UtcDateTime,
            Expires = expires.UtcDateTime,
            SigningCredentials = new SigningCredentials(
                new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.SigningKey)), SecurityAlgorithms.HmacSha256),
        };

        var token = new JsonWebTokenHandler().CreateToken(descriptor);
        return new TokenResponse(token, expires, new UserInfo(user.UserName, user.DisplayName, user.Roles));
    }
}

public static class ClaimNames
{
    public const string Role = "role";
    public const string Name = "name";
    public const string Subject = "sub";
}
