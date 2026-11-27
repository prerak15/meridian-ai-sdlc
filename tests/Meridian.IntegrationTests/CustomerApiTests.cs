using System.Net;

namespace Meridian.IntegrationTests;

public sealed class CustomerApiTests(MeridianApiFactory factory) : IClassFixture<MeridianApiFactory>
{
    [Fact]
    public async Task Agent_can_create_and_fetch_customer()
    {
        var client = await factory.CreateClientAsAsync("agent");

        var created = await (await client.PostJson("/api/v1/customers", ApiTestData.Customer())).ShouldBeStatus(HttpStatusCode.Created);
        var id = created.GetProperty("id").GetGuid();

        var fetched = await (await client.Get($"/api/v1/customers/{id}")).ShouldBeStatus(HttpStatusCode.OK);
        fetched.GetProperty("customerNumber").GetString()!.ShouldStartWith("CUS-");
        fetched.GetProperty("fullName").GetString().ShouldBe("Grace Hopper");
    }

    [Fact]
    public async Task Invalid_customer_returns_400_with_field_errors()
    {
        var client = await factory.CreateClientAsAsync("agent");

        var body = await (await client.PostJson("/api/v1/customers", new
        {
            firstName = "",
            lastName = "X",
            email = "nope",
            dateOfBirth = "2020-01-01",
            address = new { line1 = "1 St", city = "Austin", state = "Texas", postalCode = "1", country = "US" },
        })).ShouldBeStatus(HttpStatusCode.BadRequest);

        var errors = body.GetProperty("errors");
        errors.TryGetProperty("firstName", out _).ShouldBeTrue();
        errors.TryGetProperty("email", out _).ShouldBeTrue();
        errors.TryGetProperty("address.postalCode", out _).ShouldBeTrue();
    }

    [Fact]
    public async Task Duplicate_email_is_a_business_rule_violation()
    {
        var client = await factory.CreateClientAsAsync("agent");
        var email = $"dup.{Guid.NewGuid():N}@example.com";
        await (await client.PostJson("/api/v1/customers", ApiTestData.Customer(email))).ShouldBeStatus(HttpStatusCode.Created);

        var body = await (await client.PostJson("/api/v1/customers", ApiTestData.Customer(email))).ShouldBeStatus(HttpStatusCode.UnprocessableEntity);

        body.GetProperty("code").GetString().ShouldBe("duplicate_email");
    }

    [Fact]
    public async Task Claims_adjuster_cannot_create_customers()
    {
        var client = await factory.CreateClientAsAsync("adjuster");

        var response = await client.PostJson("/api/v1/customers", ApiTestData.Customer());

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }
}
