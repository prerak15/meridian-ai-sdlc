using System.Net;
using System.Text.Json;
using Meridian.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Meridian.IntegrationTests;

/// <summary>Claim reserves (FEAT-06): its own database, so the dashboard baseline is not shared with other classes.</summary>
public sealed class ClaimReserveApiTests(MeridianApiFactory factory) : IClassFixture<MeridianApiFactory>
{
    private const decimal CollisionLimit = 30_000m; // ApiTestData.AutoQuote

    private async Task<Guid> CreateActivePolicyAsync()
    {
        var agent = await factory.CreateClientAsAsync("agent");
        var underwriter = await factory.CreateClientAsAsync("underwriter");
        var customerId = (await (await agent.PostJson("/api/v1/customers", ApiTestData.Customer())).ShouldBeStatus(HttpStatusCode.Created))
            .GetProperty("id").GetGuid();
        var quote = await (await agent.PostJson("/api/v1/policies", ApiTestData.AutoQuote(customerId))).ShouldBeStatus(HttpStatusCode.Created);
        var policy = await (await underwriter.PostJson($"/api/v1/policies/{quote.GetProperty("id").GetGuid()}/issue")).ShouldBeStatus(HttpStatusCode.OK);
        return policy.GetProperty("id").GetGuid();
    }

    private async Task<Guid> CreateClaimAsync(string coverageType = "Collision", decimal amount = 5_000m)
    {
        var policyId = await CreateActivePolicyAsync();
        var agent = await factory.CreateClientAsAsync("agent");
        var claim = await (await agent.PostJson("/api/v1/claims", new
        {
            policyId,
            coverageType,
            lossType = "Collision",
            lossDate = ApiTestData.Today.ToString("yyyy-MM-dd"),
            description = "Rear-ended at a red light; bumper and trunk damage.",
            claimedAmount = amount,
        })).ShouldBeStatus(HttpStatusCode.Created);
        return claim.GetProperty("id").GetGuid();
    }

    private async Task<Guid> ClaimUnderReviewAsync()
    {
        var claimId = await CreateClaimAsync();
        var adjuster = await factory.CreateClientAsAsync("adjuster");
        await (await adjuster.PostJson($"/api/v1/claims/{claimId}/assign", new { adjuster = "adjuster" })).ShouldBeStatus(HttpStatusCode.OK);
        return claimId;
    }

    private static Task<HttpResponseMessage> SetReserve(HttpClient client, Guid claimId, decimal amount, string reason = "Repair estimate received.") =>
        client.PostJson($"/api/v1/claims/{claimId}/reserves", new { amount, reason });

    private async Task<JsonElement> GetClaimAsync(Guid claimId)
    {
        var agent = await factory.CreateClientAsAsync("agent");
        return await (await agent.Get($"/api/v1/claims/{claimId}")).ShouldBeStatus(HttpStatusCode.OK);
    }

    private async Task<decimal> OutstandingReservesAsync()
    {
        var agent = await factory.CreateClientAsAsync("agent");
        var summary = await (await agent.Get("/api/v1/dashboard/summary")).ShouldBeStatus(HttpStatusCode.OK);
        return summary.GetProperty("outstandingReserves").GetDecimal();
    }

    [Theory]
    [InlineData("adjuster")]
    [InlineData("manager")]
    [InlineData("admin")]
    public async Task Set_reserve_succeeds_for_claims_roles(string userName)
    {
        var claimId = await CreateClaimAsync();
        var client = await factory.CreateClientAsAsync(userName);

        var claim = await (await SetReserve(client, claimId, 1_234.56m, "Initial estimate from photos.")).ShouldBeStatus(HttpStatusCode.OK);

        claim.GetProperty("currentReserve").GetDecimal().ShouldBe(1_234.56m);
        var entry = claim.GetProperty("reserveHistory").EnumerateArray().ShouldHaveSingleItem();
        entry.GetProperty("amount").GetDecimal().ShouldBe(1_234.56m);
        entry.GetProperty("reason").GetString().ShouldBe("Initial estimate from photos.");
        entry.GetProperty("kind").GetString().ShouldBe("Manual");
        entry.GetProperty("setBy").GetString().ShouldBe(userName);
    }

    [Fact]
    public async Task Adjusting_reserve_appends_history_newest_first()
    {
        var claimId = await CreateClaimAsync();
        var adjuster = await factory.CreateClientAsAsync("adjuster");
        await (await SetReserve(adjuster, claimId, 1_000m, "Initial estimate.")).ShouldBeStatus(HttpStatusCode.OK);
        await (await SetReserve(adjuster, claimId, 2_000m, "Repair quote received.")).ShouldBeStatus(HttpStatusCode.OK);

        var claim = await GetClaimAsync(claimId);

        claim.GetProperty("currentReserve").GetDecimal().ShouldBe(2_000m);
        var history = claim.GetProperty("reserveHistory").EnumerateArray().ToList();
        history.Count.ShouldBe(2);
        history[0].GetProperty("amount").GetDecimal().ShouldBe(2_000m);
        history[0].GetProperty("reason").GetString().ShouldBe("Repair quote received.");
        history[1].GetProperty("amount").GetDecimal().ShouldBe(1_000m);
        history[1].GetProperty("reason").GetString().ShouldBe("Initial estimate.");
    }

    [Fact]
    public async Task Reserve_equal_to_coverage_limit_succeeds()
    {
        var claimId = await CreateClaimAsync();
        var adjuster = await factory.CreateClientAsAsync("adjuster");

        var claim = await (await SetReserve(adjuster, claimId, CollisionLimit)).ShouldBeStatus(HttpStatusCode.OK);

        claim.GetProperty("currentReserve").GetDecimal().ShouldBe(CollisionLimit);
    }

    [Fact]
    public async Task Reserve_above_coverage_limit_returns_422()
    {
        var claimId = await CreateClaimAsync();
        var adjuster = await factory.CreateClientAsAsync("adjuster");

        var problem = await (await SetReserve(adjuster, claimId, CollisionLimit + 0.01m)).ShouldBeStatus(HttpStatusCode.UnprocessableEntity);

        problem.GetProperty("code").GetString().ShouldBe("reserve_exceeds_limit");
        problem.GetProperty("detail").GetString()!.ShouldContain("$30,000.00");
        var claim = await GetClaimAsync(claimId);
        claim.GetProperty("reserveHistory").GetArrayLength().ShouldBe(0);
        claim.GetProperty("currentReserve").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Fact]
    public async Task Reserve_on_paid_claim_returns_422()
    {
        var claimId = await ClaimUnderReviewAsync();
        var adjuster = await factory.CreateClientAsAsync("adjuster");
        await (await adjuster.PostJson($"/api/v1/claims/{claimId}/approve", new { assessedLoss = 2_000 })).ShouldBeStatus(HttpStatusCode.OK);
        await (await adjuster.PostJson($"/api/v1/claims/{claimId}/pay")).ShouldBeStatus(HttpStatusCode.OK);

        var problem = await (await SetReserve(adjuster, claimId, 100m)).ShouldBeStatus(HttpStatusCode.UnprocessableEntity);

        problem.GetProperty("code").GetString().ShouldBe("reserve_not_allowed");
        (await GetClaimAsync(claimId)).GetProperty("reserveHistory").GetArrayLength().ShouldBe(0);
    }

    [Theory]
    [InlineData(-1, "Estimate.", "amount")]
    [InlineData(100.123, "Estimate.", "amount")]
    [InlineData(100, "", "reason")]
    [InlineData(100, null, "reason")] // reason of 1,001 characters
    public async Task Invalid_reserve_returns_400_with_field_error(decimal amount, string? reason, string field)
    {
        var claimId = await CreateClaimAsync();
        var adjuster = await factory.CreateClientAsAsync("adjuster");

        var problem = await (await SetReserve(adjuster, claimId, amount, reason ?? new string('a', 1001))).ShouldBeStatus(HttpStatusCode.BadRequest);

        problem.GetProperty("errors").TryGetProperty(field, out _).ShouldBeTrue();
        (await GetClaimAsync(claimId)).GetProperty("reserveHistory").GetArrayLength().ShouldBe(0);
    }

    [Fact]
    public async Task Set_reserve_without_user_returns_401()
    {
        var response = await SetReserve(factory.CreateClient(), Guid.NewGuid(), 100m);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Theory]
    [InlineData("agent")]
    [InlineData("underwriter")]
    public async Task Set_reserve_as_agent_or_underwriter_returns_403(string userName)
    {
        var claimId = await CreateClaimAsync();
        var client = await factory.CreateClientAsAsync(userName);

        var response = await SetReserve(client, claimId, 100m);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await GetClaimAsync(claimId)).GetProperty("reserveHistory").GetArrayLength().ShouldBe(0);
    }

    [Fact]
    public async Task Set_reserve_on_unknown_claim_returns_404()
    {
        var adjuster = await factory.CreateClientAsAsync("adjuster");

        await (await SetReserve(adjuster, Guid.NewGuid(), 100m)).ShouldBeStatus(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Paying_claim_releases_reserve()
    {
        var claimId = await ClaimUnderReviewAsync();
        var adjuster = await factory.CreateClientAsAsync("adjuster");
        var manager = await factory.CreateClientAsAsync("manager");
        await (await SetReserve(manager, claimId, 1_000m)).ShouldBeStatus(HttpStatusCode.OK);
        await (await adjuster.PostJson($"/api/v1/claims/{claimId}/approve", new { assessedLoss = 2_000 })).ShouldBeStatus(HttpStatusCode.OK);

        var claim = await (await adjuster.PostJson($"/api/v1/claims/{claimId}/pay")).ShouldBeStatus(HttpStatusCode.OK);

        claim.GetProperty("status").GetString().ShouldBe("Paid");
        claim.GetProperty("currentReserve").GetDecimal().ShouldBe(0m);
        var history = claim.GetProperty("reserveHistory").EnumerateArray().ToList();
        history.Count.ShouldBe(2);
        history[0].GetProperty("amount").GetDecimal().ShouldBe(0m);
        history[0].GetProperty("kind").GetString().ShouldBe("ReleasedOnPayment");
        history[0].GetProperty("reason").GetString().ShouldBe("Reserve released: claim paid.");
        history[0].GetProperty("setBy").GetString().ShouldBe("adjuster");
    }

    [Fact]
    public async Task Denying_claim_releases_reserve()
    {
        var claimId = await ClaimUnderReviewAsync();
        var adjuster = await factory.CreateClientAsAsync("adjuster");
        var manager = await factory.CreateClientAsAsync("manager");
        await (await SetReserve(adjuster, claimId, 1_000m)).ShouldBeStatus(HttpStatusCode.OK);

        var claim = await (await manager.PostJson($"/api/v1/claims/{claimId}/deny", new { reason = "Loss excluded under wear-and-tear exclusion." }))
            .ShouldBeStatus(HttpStatusCode.OK);

        claim.GetProperty("status").GetString().ShouldBe("Denied");
        claim.GetProperty("currentReserve").GetDecimal().ShouldBe(0m);
        var release = claim.GetProperty("reserveHistory").EnumerateArray().First();
        release.GetProperty("amount").GetDecimal().ShouldBe(0m);
        release.GetProperty("kind").GetString().ShouldBe("ReleasedOnDenial");
        release.GetProperty("reason").GetString().ShouldBe("Reserve released: claim denied.");
        release.GetProperty("setBy").GetString().ShouldBe("manager");
    }

    [Fact]
    public async Task Paying_claim_without_reserve_adds_no_history()
    {
        var claimId = await ClaimUnderReviewAsync();
        var adjuster = await factory.CreateClientAsAsync("adjuster");
        await (await adjuster.PostJson($"/api/v1/claims/{claimId}/approve", new { assessedLoss = 2_000 })).ShouldBeStatus(HttpStatusCode.OK);

        var claim = await (await adjuster.PostJson($"/api/v1/claims/{claimId}/pay")).ShouldBeStatus(HttpStatusCode.OK);

        claim.GetProperty("status").GetString().ShouldBe("Paid");
        claim.GetProperty("paidAmount").GetDecimal().ShouldBe(1_500m);
        claim.GetProperty("currentReserve").ValueKind.ShouldBe(JsonValueKind.Null);
        claim.GetProperty("reserveHistory").GetArrayLength().ShouldBe(0);
    }

    [Fact]
    public async Task Reserve_change_is_audited()
    {
        var claimId = await CreateClaimAsync();
        var adjuster = await factory.CreateClientAsAsync("adjuster");
        var admin = await factory.CreateClientAsAsync("admin");
        var claim = await (await SetReserve(adjuster, claimId, 1_234.56m)).ShouldBeStatus(HttpStatusCode.OK);
        var entryId = claim.GetProperty("reserveHistory")[0].GetProperty("id").GetGuid();

        var reserveAudit = await (await admin.Get($"/api/v1/audit?entityName=ClaimReserve&entityId={entryId}")).ShouldBeStatus(HttpStatusCode.OK);
        var created = reserveAudit.GetProperty("items").EnumerateArray().ShouldHaveSingleItem();
        created.GetProperty("action").GetString().ShouldBe("Created");
        created.GetProperty("userName").GetString().ShouldBe("adjuster");
        created.GetProperty("correlationId").GetString().ShouldNotBeNullOrWhiteSpace();

        var claimAudit = await (await admin.Get($"/api/v1/audit?entityName=Claim&entityId={claimId}")).ShouldBeStatus(HttpStatusCode.OK);
        var updated = claimAudit.GetProperty("items").EnumerateArray()
            .Where(a => a.GetProperty("action").GetString() == "Updated")
            .ShouldHaveSingleItem();
        updated.GetProperty("userName").GetString().ShouldBe("adjuster");
        var changes = JsonDocument.Parse(updated.GetProperty("changes").GetString()!).RootElement;
        var currentReserve = changes.GetProperty("CurrentReserve");
        currentReserve.GetProperty("old").ValueKind.ShouldBe(JsonValueKind.Null);
        currentReserve.GetProperty("new").GetDecimal().ShouldBe(1_234.56m);
    }

    [Fact]
    public async Task Dashboard_outstanding_reserves_counts_only_open_claims()
    {
        var baseline = await OutstandingReservesAsync();
        var adjuster = await factory.CreateClientAsAsync("adjuster");

        // Open claim with a reserve: counts.
        await (await SetReserve(adjuster, await CreateClaimAsync(), 1_234.56m)).ShouldBeStatus(HttpStatusCode.OK);

        // Open claim with no reserve: counts as $0.
        await CreateClaimAsync();

        // Reserved, then paid: released.
        var paid = await ClaimUnderReviewAsync();
        await (await SetReserve(adjuster, paid, 500m)).ShouldBeStatus(HttpStatusCode.OK);
        await (await adjuster.PostJson($"/api/v1/claims/{paid}/approve", new { assessedLoss = 2_000 })).ShouldBeStatus(HttpStatusCode.OK);
        await (await adjuster.PostJson($"/api/v1/claims/{paid}/pay")).ShouldBeStatus(HttpStatusCode.OK);

        // Reserved, then denied: released.
        var denied = await ClaimUnderReviewAsync();
        await (await SetReserve(adjuster, denied, 700m)).ShouldBeStatus(HttpStatusCode.OK);
        await (await adjuster.PostJson($"/api/v1/claims/{denied}/deny", new { reason = "Loss excluded under wear-and-tear exclusion." }))
            .ShouldBeStatus(HttpStatusCode.OK);

        // Reserved, paid and closed.
        var closed = await ClaimUnderReviewAsync();
        await (await SetReserve(adjuster, closed, 300m)).ShouldBeStatus(HttpStatusCode.OK);
        await (await adjuster.PostJson($"/api/v1/claims/{closed}/approve", new { assessedLoss = 2_000 })).ShouldBeStatus(HttpStatusCode.OK);
        await (await adjuster.PostJson($"/api/v1/claims/{closed}/pay")).ShouldBeStatus(HttpStatusCode.OK);
        await (await adjuster.PostJson($"/api/v1/claims/{closed}/close")).ShouldBeStatus(HttpStatusCode.OK);

        // OutstandingReservesAsync reads the summary as an agent: everyone sees the KPI.
        (await OutstandingReservesAsync() - baseline).ShouldBe(1_234.56m);
    }

    [Fact]
    public async Task Concurrent_reserve_changes_second_save_is_refused()
    {
        var claimId = await CreateClaimAsync();
        var now = DateTimeOffset.UtcNow;
        var ct = TestContext.Current.CancellationToken;

        using var firstScope = factory.Services.CreateScope();
        using var secondScope = factory.Services.CreateScope();
        var firstDb = firstScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var secondDb = secondScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var first = await firstDb.Claims.Include(c => c.Reserves).SingleAsync(c => c.Id == claimId, ct);
        var second = await secondDb.Claims.Include(c => c.Reserves).SingleAsync(c => c.Id == claimId, ct);

        first.SetReserve(1_000m, "First adjuster's estimate.", "adjuster", now);
        second.SetReserve(2_000m, "Second adjuster's estimate.", "manager", now);

        await firstDb.SaveChangesAsync(ct);
        await Should.ThrowAsync<DbUpdateConcurrencyException>(() => secondDb.SaveChangesAsync(ct));

        var claim = await GetClaimAsync(claimId);
        claim.GetProperty("currentReserve").GetDecimal().ShouldBe(1_000m);
        claim.GetProperty("reserveHistory").EnumerateArray().ShouldHaveSingleItem().GetProperty("reason").GetString()
            .ShouldBe("First adjuster's estimate.");
    }
}
