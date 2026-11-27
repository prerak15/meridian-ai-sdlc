using System.Net;
using System.Text.Json;

namespace Meridian.IntegrationTests;

public sealed class PolicyAndClaimLifecycleTests(MeridianApiFactory factory) : IClassFixture<MeridianApiFactory>
{
    private async Task<Guid> CreateCustomerAsync(HttpClient agent) =>
        (await (await agent.PostJson("/api/v1/customers", ApiTestData.Customer())).ShouldBeStatus(HttpStatusCode.Created))
        .GetProperty("id").GetGuid();

    private async Task<JsonElement> CreateActivePolicyAsync()
    {
        var agent = await factory.CreateClientAsAsync("agent");
        var underwriter = await factory.CreateClientAsAsync("underwriter");
        var customerId = await CreateCustomerAsync(agent);
        var quote = await (await agent.PostJson("/api/v1/policies", ApiTestData.AutoQuote(customerId))).ShouldBeStatus(HttpStatusCode.Created);
        return await (await underwriter.PostJson($"/api/v1/policies/{quote.GetProperty("id").GetGuid()}/issue")).ShouldBeStatus(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Quote_preview_returns_explainable_premium_without_saving()
    {
        var agent = await factory.CreateClientAsAsync("agent");
        var customerId = await CreateCustomerAsync(agent);

        var preview = await (await agent.PostJson("/api/v1/policies/quote-preview", ApiTestData.AutoQuote(customerId))).ShouldBeStatus(HttpStatusCode.OK);

        preview.GetProperty("total").GetDecimal().ShouldBeGreaterThan(0);
        preview.GetProperty("coverages").GetArrayLength().ShouldBe(3);
        preview.GetProperty("factors").EnumerateArray().Select(f => f.GetProperty("name").GetString()).ShouldContain("DriverAge");

        var list = await (await agent.Get($"/api/v1/policies?customerId={customerId}")).ShouldBeStatus(HttpStatusCode.OK);
        list.GetProperty("totalCount").GetInt32().ShouldBe(0);
    }

    [Fact]
    public async Task Agent_quotes_and_underwriter_issues_policy()
    {
        var policy = await CreateActivePolicyAsync();

        policy.GetProperty("status").GetString().ShouldBe("Active");
        policy.GetProperty("policyNumber").GetString()!.ShouldStartWith("POL-AU-");
        policy.GetProperty("vehicle").GetProperty("vin").GetString().ShouldBe("1HGCM82633A004352");
    }

    [Fact]
    public async Task Agent_cannot_issue_policy()
    {
        var agent = await factory.CreateClientAsAsync("agent");
        var customerId = await CreateCustomerAsync(agent);
        var quote = await (await agent.PostJson("/api/v1/policies", ApiTestData.AutoQuote(customerId))).ShouldBeStatus(HttpStatusCode.Created);

        var response = await agent.PostJson($"/api/v1/policies/{quote.GetProperty("id").GetGuid()}/issue");

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Cancelling_an_active_policy_returns_pro_rata_refund()
    {
        var policy = await CreateActivePolicyAsync();
        var underwriter = await factory.CreateClientAsAsync("underwriter");

        var cancelled = await (await underwriter.PostJson($"/api/v1/policies/{policy.GetProperty("id").GetGuid()}/cancel", new
        {
            cancellationDate = ApiTestData.Today.ToString("yyyy-MM-dd"),
            reason = "CustomerRequest",
        })).ShouldBeStatus(HttpStatusCode.OK);

        cancelled.GetProperty("status").GetString().ShouldBe("Cancelled");
        cancelled.GetProperty("refundAmount").GetDecimal().ShouldBe(policy.GetProperty("premium").GetDecimal());
    }

    [Fact]
    public async Task Claim_flows_from_fnol_to_closed_with_authority_limits_and_audit_trail()
    {
        var policy = await CreateActivePolicyAsync();
        var policyId = policy.GetProperty("id").GetGuid();
        var agent = await factory.CreateClientAsAsync("agent");
        var adjuster = await factory.CreateClientAsAsync("adjuster");
        var manager = await factory.CreateClientAsAsync("manager");
        var admin = await factory.CreateClientAsAsync("admin");

        // FNOL
        var claim = await (await agent.PostJson("/api/v1/claims", new
        {
            policyId,
            coverageType = "BodilyInjuryLiability",
            lossType = "Liability",
            lossDate = ApiTestData.Today.ToString("yyyy-MM-dd"),
            description = "Pedestrian injured in a parking lot incident; ambulance attended.",
            claimedAmount = 60_000,
        })).ShouldBeStatus(HttpStatusCode.Created);
        var claimId = claim.GetProperty("id").GetGuid();
        claim.GetProperty("status").GetString().ShouldBe("Submitted");

        await (await adjuster.PostJson($"/api/v1/claims/{claimId}/assign", new { adjuster = "adjuster" })).ShouldBeStatus(HttpStatusCode.OK);

        // Adjuster exceeds authority → 422; manager can approve.
        var denied = await (await adjuster.PostJson($"/api/v1/claims/{claimId}/approve", new { assessedLoss = 40_000 }))
            .ShouldBeStatus(HttpStatusCode.UnprocessableEntity);
        denied.GetProperty("code").GetString().ShouldBe("exceeds_authority");

        var approved = await (await manager.PostJson($"/api/v1/claims/{claimId}/approve", new { assessedLoss = 40_000, note = "Medical bills verified." }))
            .ShouldBeStatus(HttpStatusCode.OK);
        approved.GetProperty("approvedAmount").GetDecimal().ShouldBe(40_000m);

        await (await adjuster.PostJson($"/api/v1/claims/{claimId}/pay")).ShouldBeStatus(HttpStatusCode.OK);
        var closed = await (await adjuster.PostJson($"/api/v1/claims/{claimId}/close")).ShouldBeStatus(HttpStatusCode.OK);

        closed.GetProperty("status").GetString().ShouldBe("Closed");
        closed.GetProperty("paidAmount").GetDecimal().ShouldBe(40_000m);
        closed.GetProperty("notes").GetArrayLength().ShouldBeGreaterThanOrEqualTo(4);

        // Every state change is in the audit log, attributed to the right user.
        var audit = await (await admin.Get($"/api/v1/audit?entityName=Claim&entityId={claimId}")).ShouldBeStatus(HttpStatusCode.OK);
        var users = audit.GetProperty("items").EnumerateArray().Select(a => a.GetProperty("userName").GetString()).ToList();
        users.ShouldContain("agent");
        users.ShouldContain("manager");
        users.ShouldContain("adjuster");
    }

    [Fact]
    public async Task Claim_for_coverage_not_on_policy_is_rejected()
    {
        var policy = await CreateActivePolicyAsync();
        var agent = await factory.CreateClientAsAsync("agent");

        var body = await (await agent.PostJson("/api/v1/claims", new
        {
            policyId = policy.GetProperty("id").GetGuid(),
            coverageType = "Comprehensive",
            lossType = "Theft",
            lossDate = ApiTestData.Today.ToString("yyyy-MM-dd"),
            description = "Vehicle stolen from apartment complex parking.",
            claimedAmount = 25_000,
        })).ShouldBeStatus(HttpStatusCode.UnprocessableEntity);

        body.GetProperty("code").GetString().ShouldBe("coverage_not_on_policy");
    }

    [Fact]
    public async Task Dashboard_reflects_book_of_business()
    {
        await CreateActivePolicyAsync();
        var agent = await factory.CreateClientAsAsync("agent");

        var summary = await (await agent.Get("/api/v1/dashboard/summary")).ShouldBeStatus(HttpStatusCode.OK);

        summary.GetProperty("activePolicies").GetInt32().ShouldBeGreaterThanOrEqualTo(1);
        summary.GetProperty("grossWrittenPremium").GetDecimal().ShouldBeGreaterThan(0);
    }
}
