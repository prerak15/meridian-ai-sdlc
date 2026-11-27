using System.Net;

namespace Meridian.IntegrationTests;

public sealed class PlatformTests(MeridianApiFactory factory) : IClassFixture<MeridianApiFactory>
{
    [Theory]
    [InlineData("/health/live")]
    [InlineData("/health/ready")]
    public async Task Health_endpoints_are_anonymous_and_healthy(string url)
    {
        var response = await factory.CreateClient().Get(url);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Api_requires_authentication()
    {
        var response = await factory.CreateClient().Get("/api/v1/policies");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Responses_carry_security_headers_and_correlation_id()
    {
        var client = await factory.CreateClientAsAsync("agent");

        var response = await client.Get("/api/v1/reference-data");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Headers.GetValues("X-Content-Type-Options").ShouldContain("nosniff");
        response.Headers.Contains("X-Correlation-Id").ShouldBeTrue();
    }

    [Fact]
    public async Task Unknown_resource_returns_problem_details_404()
    {
        var client = await factory.CreateClientAsAsync("agent");

        var body = await (await client.Get($"/api/v1/customers/{Guid.NewGuid()}")).ShouldBeStatus(HttpStatusCode.NotFound);

        body.GetProperty("title").GetString().ShouldBe("Resource not found");
        body.TryGetProperty("traceId", out _).ShouldBeTrue();
    }
}
