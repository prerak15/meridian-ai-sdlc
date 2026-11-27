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
        claim.RecordPayment(TestData.Now);
        claim.Close(TestData.Now);

        claim.Status.ShouldBe(ClaimStatus.Closed);
        claim.PaidAmount.ShouldBe(1_500m);
    }

    [Fact]
    public void Notes_cannot_be_added_to_closed_claims()
    {
        var claim = ClaimUnderReview();
        claim.Deny("Loss excluded under wear-and-tear exclusion.");
        claim.Close(TestData.Now);

        Should.Throw<BusinessRuleException>(() => claim.AddNote("late note", "adjuster", TestData.Now)).Code.ShouldBe("claim_closed");
    }
}
