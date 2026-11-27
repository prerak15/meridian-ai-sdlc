using Meridian.Domain.Common;
using Meridian.Domain.Policies;
using Meridian.Domain.Rating;

namespace Meridian.UnitTests.Domain;

public sealed class RatingEngineTests
{
    private readonly RatingEngine _engine = TestData.RatingEngine;

    [Fact]
    public void Auto_premium_is_sum_of_coverages_plus_fees_and_taxes()
    {
        var result = _engine.Rate(TestData.AutoRequest());

        result.Premium.ShouldBe(result.Coverages.Sum(c => c.Premium));
        result.Fees.ShouldBe(RatingTables.PolicyFee);
        result.Taxes.ShouldBe(Money.Round((result.Premium + result.Fees) * RatingTables.PremiumTaxRate("TX")));
        result.Total.ShouldBe(result.Premium + result.Fees + result.Taxes);
        result.Coverages.Count.ShouldBe(3);
    }

    [Fact]
    public void Young_driver_pays_more_than_middle_aged_driver()
    {
        var young = _engine.Rate(TestData.AutoRequest(dob: TestData.Today.AddYears(-22)));
        var middleAged = _engine.Rate(TestData.AutoRequest(dob: TestData.Today.AddYears(-45)));

        young.Premium.ShouldBeGreaterThan(middleAged.Premium);
        young.Factors.ShouldContain(f => f.Name == "DriverAge" && f.Multiplier == 1.60m);
    }

    [Fact]
    public void Higher_deductible_lowers_premium()
    {
        var low = _engine.Rate(TestData.AutoRequest(coverages: TestData.AutoCoverages(collisionDeductible: 250m)));
        var high = _engine.Rate(TestData.AutoRequest(coverages: TestData.AutoCoverages(collisionDeductible: 2_500m)));

        high.Premium.ShouldBeLessThan(low.Premium);
    }

    [Fact]
    public void Six_month_term_costs_half_of_annual_premium()
    {
        var annual = _engine.Rate(TestData.AutoRequest());
        var sixMonth = _engine.Rate(TestData.AutoRequest() with { TermMonths = 6 });

        sixMonth.Premium.ShouldBe(annual.Premium / 2, tolerance: 0.05m);
    }

    [Fact]
    public void Minimum_premium_is_applied_to_very_cheap_risks()
    {
        var request = TestData.AutoRequest(
            coverages: [new(CoverageType.BodilyInjuryLiability, 1_000m, 0m), new(CoverageType.PropertyDamageLiability, 1_000m, 0m)],
            vehicle: TestData.Vehicle(year: 2000, value: 1_000m, mileage: 2_000));

        var result = _engine.Rate(request);

        result.Premium.ShouldBe(RatingTables.MinimumAnnualPremium, tolerance: 0.05m);
        result.Factors.ShouldContain(f => f.Name == "MinimumPremium");
    }

    [Fact]
    public void Coverage_not_offered_for_product_line_is_rejected()
    {
        var request = TestData.AutoRequest(coverages: [new(CoverageType.Dwelling, 100_000m, 0m)]);

        var ex = Should.Throw<BusinessRuleException>(() => _engine.Rate(request));
        ex.Code.ShouldBe("coverage_not_offered");
    }

    [Fact]
    public void Homeowners_dwelling_below_80_percent_of_replacement_cost_is_rejected()
    {
        var property = TestData.Property(replacementCost: 500_000m);
        var request = new RatingRequest(ProductLine.Homeowners, TestData.Today, 12, new DateOnly(1980, 1, 1), "TX",
            [new(CoverageType.Dwelling, 300_000m, 1_000m), new(CoverageType.PersonalLiability, 300_000m, 0m)], null, property);

        Should.Throw<BusinessRuleException>(() => _engine.Rate(request)).Code.ShouldBe("underinsured_dwelling");
    }

    [Fact]
    public void Homeowners_in_hurricane_state_carries_catastrophe_load()
    {
        RatingRequest Request(string state) => new(ProductLine.Homeowners, TestData.Today, 12, new DateOnly(1980, 1, 1), state,
            [new(CoverageType.Dwelling, 400_000m, 1_000m), new(CoverageType.PersonalLiability, 300_000m, 0m)], null, TestData.Property(state));

        _engine.Rate(Request("FL")).Premium.ShouldBeGreaterThan(_engine.Rate(Request("OH")).Premium);
    }
}
