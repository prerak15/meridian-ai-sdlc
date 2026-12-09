using Meridian.Domain.Claims;
using Meridian.Domain.Common;
using Meridian.Domain.Policies;

namespace Meridian.UnitTests.Domain;

public sealed class ClaimTests
{
    private static Claim NewClaim(Policy? policy = null, decimal amount = 5_000m) =>
        Claim.Report("CLM-2026-000001", policy ?? TestData.ActiveAutoPolicy(), CoverageType.Collision, LossType.Collision,
            TestData.Today, "Rear-ended at a red light, bumper damage.", amount, TestData.Now);

    private static Claim ClaimUnderReview()
    {
        var claim = NewClaim();
        claim.AssignTo("adjuster");
        return claim;
    }

    [Fact]
    public void Report_snapshots_coverage_limit_and_deductible()
    {
        var claim = NewClaim();

        claim.Status.ShouldBe(ClaimStatus.Submitted);
        claim.CoverageLimit.ShouldBe(25_000m);
        claim.Deductible.ShouldBe(500m);
    }

    [Fact]
    public void Report_on_policy_not_in_force_is_rejected()
    {
        Should.Throw<BusinessRuleException>(() => NewClaim(TestData.QuotedAutoPolicy())).Code.ShouldBe("policy_not_in_force");
    }

    [Fact]
    public void Report_for_coverage_not_on_policy_is_rejected()
    {
        Should.Throw<BusinessRuleException>(() => Claim.Report("CLM-1", TestData.ActiveAutoPolicy(), CoverageType.Comprehensive,
                LossType.Theft, TestData.Today, "Vehicle stolen from driveway.", 1_000m, TestData.Now))
            .Code.ShouldBe("coverage_not_on_policy");
    }

    [Fact]
    public void Report_with_future_loss_date_is_rejected()
    {
        Should.Throw<BusinessRuleException>(() => Claim.Report("CLM-1", TestData.ActiveAutoPolicy(), CoverageType.Collision,
                LossType.Collision, TestData.Today.AddDays(1), "Future loss should fail.", 1_000m, TestData.Now))
            .Code.ShouldBe("loss_date_in_future");
    }

    [Fact]
    public void Approve_settles_assessed_loss_less_deductible()
    {
        var claim = ClaimUnderReview();

        var settlement = claim.Approve(4_000m, hasManagerAuthority: false);

        settlement.ShouldBe(3_500m);
        claim.ApprovedAmount.ShouldBe(3_500m);
        claim.Status.ShouldBe(ClaimStatus.Approved);
    }

    [Fact]
    public void Approve_caps_settlement_at_coverage_limit()
    {
        var claim = ClaimUnderReview();

        claim.Approve(60_000m, hasManagerAuthority: true).ShouldBe(25_000m);
    }

    [Fact]
    public void Adjuster_cannot_approve_above_authority_limit()
    {
        var policy = TestData.ActiveAutoPolicy();
        var claim = Claim.Report("CLM-1", policy, CoverageType.BodilyInjuryLiability, LossType.Liability, TestData.Today,
            "Third party injured in intersection collision.", 40_000m, TestData.Now);
        claim.AssignTo("adjuster");

        Should.Throw<BusinessRuleException>(() => claim.Approve(40_000m, hasManagerAuthority: false)).Code.ShouldBe("exceeds_authority");
        claim.Approve(40_000m, hasManagerAuthority: true).ShouldBe(40_000m);
    }

    [Fact]
    public void Loss_below_deductible_cannot_be_approved()
    {
        Should.Throw<BusinessRuleException>(() => ClaimUnderReview().Approve(400m, false)).Code.ShouldBe("below_deductible");
    }

    [Fact]
    public void Cannot_approve_before_assignment()
    {
        Should.Throw<BusinessRuleException>(() => NewClaim().Approve(1_000m, true)).Code.ShouldBe("invalid_status_transition");
    }

    [Fact]
    public void Full_happy_path_ends_closed_with_payment_recorded()
    {
        var claim = ClaimUnderReview();
        claim.Approve(2_000m, false);
        claim.RecordPayment(TestData.Now, "adjuster");
        claim.Close(TestData.Now);

        claim.Status.ShouldBe(ClaimStatus.Closed);
        claim.PaidAmount.ShouldBe(1_500m);
    }

    [Fact]
    public void Notes_cannot_be_added_to_closed_claims()
    {
        var claim = ClaimUnderReview();
        claim.Deny("Loss excluded under wear-and-tear exclusion.", "adjuster", TestData.Now);
        claim.Close(TestData.Now);

        Should.Throw<BusinessRuleException>(() => claim.AddNote("late note", "adjuster", TestData.Now)).Code.ShouldBe("claim_closed");
    }

    private static Claim ClaimInStatus(ClaimStatus status)
    {
        var claim = NewClaim();
        if (status == ClaimStatus.Submitted)
        {
            return claim;
        }

        claim.AssignTo("adjuster");
        switch (status)
        {
            case ClaimStatus.Approved:
                claim.Approve(2_000m, false);
                break;
            case ClaimStatus.Paid:
                claim.Approve(2_000m, false);
                claim.RecordPayment(TestData.Now, "adjuster");
                break;
            case ClaimStatus.Denied:
                claim.Deny("Loss excluded under wear-and-tear exclusion.", "adjuster", TestData.Now);
                break;
            case ClaimStatus.Closed:
                claim.Deny("Loss excluded under wear-and-tear exclusion.", "adjuster", TestData.Now);
                claim.Close(TestData.Now);
                break;
        }

        return claim;
    }

    [Theory]
    [InlineData(ClaimStatus.Submitted)]
    [InlineData(ClaimStatus.UnderReview)]
    [InlineData(ClaimStatus.Approved)]
    public void SetReserve_on_open_claim_adds_manual_entry_and_sets_current_reserve(ClaimStatus status)
    {
        var claim = ClaimInStatus(status);

        var entry = claim.SetReserve(1_234.56m, "  Initial estimate from photos.  ", "adjuster", TestData.Now);

        claim.CurrentReserve.ShouldBe(1_234.56m);
        claim.Reserves.ShouldHaveSingleItem().ShouldBeSameAs(entry);
        entry.Amount.ShouldBe(1_234.56m);
        entry.Reason.ShouldBe("Initial estimate from photos.");
        entry.Kind.ShouldBe(ReserveChangeKind.Manual);
        entry.SetBy.ShouldBe("adjuster");
        entry.SetAt.ShouldBe(TestData.Now);
    }

    [Fact]
    public void SetReserve_rounds_amount_to_cents()
    {
        var claim = NewClaim();

        claim.SetReserve(100.005m, "Estimate.", "adjuster", TestData.Now).Amount.ShouldBe(100.01m);
        claim.CurrentReserve.ShouldBe(100.01m);
    }

    [Fact]
    public void SetReserve_of_zero_is_allowed()
    {
        var claim = NewClaim();

        claim.SetReserve(0m, "No payment expected.", "adjuster", TestData.Now);

        claim.CurrentReserve.ShouldBe(0m);
        claim.Reserves.Count.ShouldBe(1);
    }

    [Fact]
    public void SetReserve_at_exactly_coverage_limit_is_allowed()
    {
        var claim = NewClaim();

        claim.SetReserve(claim.CoverageLimit, "Total loss expected.", "adjuster", TestData.Now);

        claim.CurrentReserve.ShouldBe(25_000m);
    }

    [Fact]
    public void SetReserve_again_appends_entry_and_keeps_earlier_entries_unchanged()
    {
        var claim = NewClaim();
        var first = claim.SetReserve(1_000m, "Initial estimate.", "adjuster", TestData.Now);

        claim.SetReserve(2_000m, "Repair quote received.", "manager", TestData.Now.AddHours(1));
        claim.SetReserve(2_000m, "Second quote confirms the figure.", "adjuster", TestData.Now.AddHours(2));

        claim.CurrentReserve.ShouldBe(2_000m);
        claim.Reserves.Count.ShouldBe(3);
        first.Amount.ShouldBe(1_000m);
        first.Reason.ShouldBe("Initial estimate.");
        first.SetBy.ShouldBe("adjuster");
        claim.Reserves.Last().Reason.ShouldBe("Second quote confirms the figure.");
    }

    [Fact]
    public void SetReserve_above_coverage_limit_is_rejected_with_en_US_message()
    {
        var claim = NewClaim();

        var ex = Should.Throw<BusinessRuleException>(() => claim.SetReserve(25_000.01m, "Too much.", "adjuster", TestData.Now));

        ex.Code.ShouldBe("reserve_exceeds_limit");
        ex.Message.ShouldContain("$25,000.00");
        claim.Reserves.ShouldBeEmpty();
        claim.CurrentReserve.ShouldBeNull();
    }

    [Theory]
    [InlineData(ClaimStatus.Paid)]
    [InlineData(ClaimStatus.Denied)]
    [InlineData(ClaimStatus.Closed)]
    public void SetReserve_on_settled_claim_is_rejected(ClaimStatus status)
    {
        var claim = ClaimInStatus(status);

        Should.Throw<BusinessRuleException>(() => claim.SetReserve(100m, "Late estimate.", "adjuster", TestData.Now))
            .Code.ShouldBe("reserve_not_allowed");
        claim.Reserves.ShouldBeEmpty();
        claim.CurrentReserve.ShouldBeNull();
    }

    [Fact]
    public void SetReserve_negative_or_blank_reason_is_rejected()
    {
        var claim = NewClaim();

        Should.Throw<BusinessRuleException>(() => claim.SetReserve(-1m, "Estimate.", "adjuster", TestData.Now))
            .Code.ShouldBe("must_not_be_negative");
        Should.Throw<BusinessRuleException>(() => claim.SetReserve(100m, "   ", "adjuster", TestData.Now))
            .Code.ShouldBe("required");
        claim.Reserves.ShouldBeEmpty();
        claim.CurrentReserve.ShouldBeNull();
    }

    [Fact]
    public void RecordPayment_releases_positive_reserve_to_zero()
    {
        var claim = ClaimUnderReview();
        claim.SetReserve(1_000m, "Estimate.", "adjuster", TestData.Now);
        claim.Approve(2_000m, false);

        claim.RecordPayment(TestData.Now.AddDays(1), "manager");

        claim.CurrentReserve.ShouldBe(0m);
        claim.Reserves.Count.ShouldBe(2);
        var release = claim.Reserves.Last();
        release.Amount.ShouldBe(0m);
        release.Kind.ShouldBe(ReserveChangeKind.ReleasedOnPayment);
        release.Reason.ShouldBe("Reserve released: claim paid.");
        release.SetBy.ShouldBe("manager");
        release.SetAt.ShouldBe(TestData.Now.AddDays(1));
        claim.Status.ShouldBe(ClaimStatus.Paid);
        claim.PaidAmount.ShouldBe(1_500m);
    }

    [Fact]
    public void Deny_releases_positive_reserve_to_zero()
    {
        var claim = ClaimUnderReview();
        claim.SetReserve(1_000m, "Estimate.", "adjuster", TestData.Now);

        claim.Deny("Loss excluded under wear-and-tear exclusion.", "manager", TestData.Now.AddDays(1));

        claim.CurrentReserve.ShouldBe(0m);
        var release = claim.Reserves.Last();
        release.Amount.ShouldBe(0m);
        release.Kind.ShouldBe(ReserveChangeKind.ReleasedOnDenial);
        release.Reason.ShouldBe("Reserve released: claim denied.");
        release.SetBy.ShouldBe("manager");
        claim.Status.ShouldBe(ClaimStatus.Denied);
    }

    [Theory]
    [InlineData(null, true)]
    [InlineData(null, false)]
    [InlineData(0, true)]
    [InlineData(0, false)]
    public void Pay_or_deny_without_reserve_or_with_zero_reserve_adds_no_release_entry(int? reserve, bool pay)
    {
        var claim = ClaimUnderReview();
        if (reserve is not null)
        {
            claim.SetReserve(reserve.Value, "No payment expected.", "adjuster", TestData.Now);
        }

        var entriesBefore = claim.Reserves.Count;
        if (pay)
        {
            claim.Approve(2_000m, false);
            claim.RecordPayment(TestData.Now, "adjuster");
        }
        else
        {
            claim.Deny("Loss excluded under wear-and-tear exclusion.", "adjuster", TestData.Now);
        }

        claim.Reserves.Count.ShouldBe(entriesBefore);
        claim.CurrentReserve.ShouldBe(reserve is null ? null : 0m);
    }
}
