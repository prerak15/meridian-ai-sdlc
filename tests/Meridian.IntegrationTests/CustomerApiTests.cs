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

    [Theory]
    [InlineData("5127770141")]
    [InlineData("777-0141")]
    [InlineData("(512) 777-0141")]
    public async Task Search_by_phone_ignores_punctuation(string term)
    {
        var client = await factory.CreateClientAsAsync("agent");
        var id = await CreateCustomerAsync(client, "(512) 777-0141");

        var page = await (await client.Get($"/api/v1/customers?search={Uri.EscapeDataString(term)}")).ShouldBeStatus(HttpStatusCode.OK);

        page.GetProperty("items").EnumerateArray().Select(c => c.GetProperty("id").GetGuid()).ShouldContain(id);
    }

    [Fact]
    public async Task Search_with_fewer_than_four_digits_does_not_match_on_phone()
    {
        var client = await factory.CreateClientAsAsync("agent");
        var id = await CreateCustomerAsync(client, "(512) 888-0141");

        var page = await (await client.Get("/api/v1/customers?search=(888)")).ShouldBeStatus(HttpStatusCode.OK);

        page.GetProperty("items").EnumerateArray().Select(c => c.GetProperty("id").GetGuid()).ShouldNotContain(id);
    }

    [Fact]
    public async Task List_and_detail_show_active_policy_count_and_total_premium()
    {
        var agent = await factory.CreateClientAsAsync("agent");
        var underwriter = await factory.CreateClientAsAsync("underwriter");
        var id = await CreateCustomerAsync(agent, "(512) 999-0141");
        var issuedQuote = await (await agent.PostJson("/api/v1/policies", ApiTestData.AutoQuote(id))).ShouldBeStatus(HttpStatusCode.Created);
        var active = await (await underwriter.PostJson($"/api/v1/policies/{issuedQuote.GetProperty("id").GetGuid()}/issue")).ShouldBeStatus(HttpStatusCode.OK);
        await (await agent.PostJson("/api/v1/policies", ApiTestData.AutoQuote(id))).ShouldBeStatus(HttpStatusCode.Created); // stays Quoted
        var toCancel = await (await agent.PostJson("/api/v1/policies", ApiTestData.AutoQuote(id))).ShouldBeStatus(HttpStatusCode.Created);
        var toCancelId = toCancel.GetProperty("id").GetGuid();
        await (await underwriter.PostJson($"/api/v1/policies/{toCancelId}/issue")).ShouldBeStatus(HttpStatusCode.OK);
        await (await underwriter.PostJson($"/api/v1/policies/{toCancelId}/cancel", new
        {
            cancellationDate = ApiTestData.Today.ToString("yyyy-MM-dd"),
            reason = "CustomerRequest",
        })).ShouldBeStatus(HttpStatusCode.OK);
        var expectedTotal = active.GetProperty("totalPremium").GetDecimal();

        var page = await (await agent.Get("/api/v1/customers?search=5129990141")).ShouldBeStatus(HttpStatusCode.OK);
        var row = page.GetProperty("items").EnumerateArray().Single(c => c.GetProperty("id").GetGuid() == id);
        var detail = await (await agent.Get($"/api/v1/customers/{id}")).ShouldBeStatus(HttpStatusCode.OK);

        row.GetProperty("policyCount").GetInt32().ShouldBe(3);
        row.GetProperty("activePolicyCount").GetInt32().ShouldBe(1);
        row.GetProperty("activeTotalPremium").GetDecimal().ShouldBe(expectedTotal);
        detail.GetProperty("activePolicyCount").GetInt32().ShouldBe(1);
        detail.GetProperty("activeTotalPremium").GetDecimal().ShouldBe(expectedTotal);
    }

    private static async Task<Guid> CreateCustomerAsync(HttpClient client, string phone)
    {
        var body = new
        {
            firstName = "Grace",
            lastName = "Hopper",
            email = $"grace.{Guid.NewGuid():N}@example.com",
            phone,
            dateOfBirth = "1980-12-09",
            address = new { line1 = "500 Congress Ave", city = "Austin", state = "TX", postalCode = "78701", country = "US" },
        };
        return (await (await client.PostJson("/api/v1/customers", body)).ShouldBeStatus(HttpStatusCode.Created)).GetProperty("id").GetGuid();
    }

    [Fact]
    public async Task Claims_adjuster_cannot_create_customers()
    {
        var client = await factory.CreateClientAsAsync("adjuster");

        var response = await client.PostJson("/api/v1/customers", ApiTestData.Customer());

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }
}
