using Meridian.Api.Security;
using Meridian.Application.Abstractions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace Meridian.Api.Controllers;

public sealed record DevTokenRequest(string UserName);

public sealed class AuthController(IDispatcher dispatcher, TokenService tokens, IOptions<AuthOptions> authOptions) : ApiControllerBase(dispatcher)
{
    /// <summary>Lists the development personas (Development/Testing only).</summary>
    [HttpGet("demo-users")]
    [AllowAnonymous]
    public ActionResult<IReadOnlyList<DemoUser>> DemoUserList() =>
        authOptions.Value.EnableDevTokens ? Ok(DemoUsers.All) : NotFound();

    /// <summary>Issues a JWT for a development persona (Development/Testing only).</summary>
    [HttpPost("dev-token")]
    [AllowAnonymous]
    [ProducesResponseType<TokenResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public ActionResult<TokenResponse> DevToken(DevTokenRequest request)
    {
        if (!authOptions.Value.EnableDevTokens)
        {
            return NotFound();
        }

        var user = DemoUsers.Find(request.UserName);
        return user is null
            ? Problem(statusCode: StatusCodes.Status400BadRequest, title: "Unknown user", detail: $"No demo user named '{request.UserName}'.")
            : Ok(tokens.Issue(user));
    }

    /// <summary>Returns the authenticated caller.</summary>
    [HttpGet("me")]
    public ActionResult<UserInfo> Me() => Ok(new UserInfo(
        User.Identity?.Name ?? string.Empty,
        User.FindFirst(ClaimNames.Name)?.Value ?? User.Identity?.Name ?? string.Empty,
        [.. User.FindAll(ClaimNames.Role).Select(c => c.Value)]));
}
