using Meridian.Domain.Common;
using Meridian.Domain.Policies;
using Meridian.Domain.Rating;

namespace Meridian.UnitTests.Domain;

public sealed class PolicyTests
{
    [Fact]
    public void New_quote_starts_in_quoted_status_with_twelve_month_term()
    {
        var policy = TestData.QuotedAutoPolicy();

        policy.Status.ShouldBe(PolicyStatus.Quoted);
        policy.ExpirationDate.ShouldBe(policy.EffectiveDate.AddMonths(12));
        policy.Coverages.Count.ShouldBe(3);
        policy.TotalPremium.ShouldBe(policy.Premium + policy.Fees + policy.Taxes);
    }

    [Fact]
    public void Quote_with_effective_date_in_the_past_is_rejected()
    {
        Should.Throw<BusinessRuleException>(() => TestData.QuotedAutoPolicy(effective: TestData.Today.AddDays(-1)))
            .Code.ShouldBe("effective_date_in_past");
    }

    [Fact]
    public void Quote_missing_mandatory_coverage_is_rejected()
    {
        var premium = TestData.RatingEngine.Rate(TestData.AutoRequest(coverages: [new(CoverageType.BodilyInjuryLiability, 100_000m, 0m)]));

        Should.Throw<BusinessRuleException>(() => Policy.CreateQuote("POL-1", TestData.Customer(), ProductLine.Auto, TestData.Today, 12,
                premium, TestData.Vehicle(), null, TestData.Now))
            .Code.ShouldBe("mandatory_coverage_missing");
    }

    [Fact]
    public void Auto_quote_without_vehicle_is_rejected()
    {
        var premium = TestData.RatingEngine.Rate(TestData.AutoRequest());

        Should.Throw<BusinessRuleException>(() => Policy.CreateQuote("POL-1", TestData.Customer(), ProductLine.Auto, TestData.Today, 12,
                premium, null, null, TestData.Now))
            .Code.ShouldBe("vehicle_required");
    }

    [Fact]
    public void Issue_activates_a_quoted_policy()
    {
        var policy = TestData.QuotedAutoPolicy();

        policy.Issue(TestData.Now);

        policy.Status.ShouldBe(PolicyStatus.Active);
        policy.IssuedAt.ShouldBe(TestData.Now);
    }

    [Fact]
    public void Issue_fails_once_the_quote_has_expired()
    {
        var policy = TestData.QuotedAutoPolicy(effective: TestData.Today.AddDays(45));

        Should.Throw<BusinessRuleException>(() => policy.Issue(TestData.Now.AddDays(Policy.QuoteValidityDays + 1)))
            .Code.ShouldBe("quote_expired");
    }

    [Fact]
    public void Issuing_twice_is_an_invalid_transition()
    {
        var policy = TestData.ActiveAutoPolicy();

        Should.Throw<BusinessRuleException>(() => policy.Issue(TestData.Now)).Code.ShouldBe("invalid_status_transition");
    }

    [Fact]
    public void Cancel_mid_term_refunds_unused_premium_pro_rata()
    {
        var policy = TestData.ActiveAutoPolicy();
        var termDays = policy.ExpirationDate.DayNumber - policy.EffectiveDate.DayNumber;
        var cancelOn = policy.EffectiveDate.AddDays(termDays / 2);

        policy.Cancel(cancelOn, CancellationReason.CustomerRequest);

        policy.Status.ShouldBe(PolicyStatus.Cancelled);
        var expected = Money.Round(policy.Premium * (policy.ExpirationDate.DayNumber - cancelOn.DayNumber) / termDays);
        policy.RefundAmount.ShouldBe(expected);
        policy.RefundAmount!.Value.ShouldBe(policy.Premium / 2, tolerance: policy.Premium * 0.01m);
    }

    [Fact]
    public void Cancelled_policy_is_not_in_force_after_cancellation_date()
    {
        var policy = TestData.ActiveAutoPolicy();
        var cancelOn = policy.EffectiveDate.AddDays(30);
        policy.Cancel(cancelOn, CancellationReason.NonPayment);

        policy.IsInForceOn(cancelOn.AddDays(-1)).ShouldBeTrue();
        policy.IsInForceOn(cancelOn).ShouldBeFalse();
    }

    [Fact]
    public void Quoted_policy_is_never_in_force()
    {
        TestData.QuotedAutoPolicy().IsInForceOn(TestData.Today).ShouldBeFalse();
    }

    [Fact]
    public void Expire_requires_the_term_to_have_ended()
    {
        var policy = TestData.ActiveAutoPolicy();

        Should.Throw<BusinessRuleException>(() => policy.Expire(policy.ExpirationDate.AddDays(-1)));
        policy.Expire(policy.ExpirationDate);
        policy.Status.ShouldBe(PolicyStatus.Expired);
    }
}
