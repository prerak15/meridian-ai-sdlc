using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;

namespace Meridian.IntegrationTests;

/// <summary>
/// Boots the real API (full middleware, auth, validation, EF Core) against an isolated in-memory SQLite database.
/// One database per factory instance; xUnit shares the factory across tests in a class via IClassFixture.
/// </summary>
public sealed class MeridianApiFactory : WebApplicationFactory<Program>
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };

    private readonly string _connectionString = $"Data Source=file:meridian-tests-{Guid.NewGuid():N}?mode=memory&cache=shared";
    private readonly SqliteConnection _keepAlive;

    public MeridianApiFactory()
    {
        // An in-memory shared-cache DB lives as long as one connection is open.
        _keepAlive = new SqliteConnection(_connectionString);
        _keepAlive.Open();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:Meridian", _connectionString);
        builder.UseSetting("Database:Provider", "Sqlite");
        builder.UseSetting("Database:SeedDemoData", "false");
        builder.UseSetting("Database:InitializeOnStartup", "true");
        builder.UseSetting("Auth:EnableDevTokens", "true");
        builder.UseSetting("Auth:Jwt:Issuer", "meridian-tests");
        builder.UseSetting("Auth:Jwt:SigningKey", "TEST-ONLY-signing-key-for-integration-tests-0123456789");
        builder.UseSetting("RateLimiting:PermitLimitPerMinute", "100000");
        builder.UseSetting("Serilog:MinimumLevel:Default", "Warning");
    }

    /// <summary>Creates an HTTP client authenticated as one of the dev personas (agent, underwriter, adjuster, manager, admin).</summary>
    public async Task<HttpClient> CreateClientAsAsync(string userName)
    {
        var client = CreateClient();
        var response = await client.PostAsJsonAsync("/api/v1/auth/dev-token", new { userName }, TestContext.Current.CancellationToken);
        response.EnsureSuccessStatusCode();
        var token = await response.Content.ReadFromJsonAsync<JsonElement>(Json, TestContext.Current.CancellationToken);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token.GetProperty("accessToken").GetString());
        return client;
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _keepAlive.Dispose();
        }

        base.Dispose(disposing);
    }
}
