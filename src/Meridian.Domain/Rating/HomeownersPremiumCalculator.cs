using Meridian.Domain.Common;
using Meridian.Domain.Policies;

namespace Meridian.Domain.Rating;

public sealed class HomeownersPremiumCalculator : IPremiumCalculator
{
    public ProductLine ProductLine => ProductLine.Homeowners;

    public PremiumBreakdown Calculate(RatingRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        RatingTables.EnsureLine(request, ProductLine.Homeowners);
        var property = request.Property ?? throw new BusinessRuleException("property_required", "Homeowners rating requires property details.");

        var dwelling = request.Coverages.FirstOrDefault(c => c.Type == CoverageType.Dwelling);
        if (dwelling is not null && dwelling.Limit < property.ReplacementCost * 0.8m)
        {
            throw new BusinessRuleException(
                "underinsured_dwelling",
                "Dwelling limit must be at least 80% of the replacement cost (coinsurance requirement).");
        }

        var coverageBase = request.Coverages
            .Select(c => (c, BaseRate(c) * RatingTables.DeductibleCredit(c.Deductible)))
            .ToList();

        var factors = new List<RatingFactor>();

        var constructionFactor = property.ConstructionType switch
        {
            ConstructionType.Frame => 1.15m,
            ConstructionType.Masonry => 1.00m,
            ConstructionType.FireResistive => 0.85m,
            _ => 1.00m,
        };
        factors.Add(new RatingFactor("Construction", $"{property.ConstructionType} construction", constructionFactor));

        var homeAge = request.EffectiveDate.Year - property.YearBuilt;
        var ageFactor = homeAge switch
        {
            <= 10 => 0.90m,
            <= 25 => 1.00m,
            <= 50 => 1.12m,
            _ => 1.25m,
        };
        factors.Add(new RatingFactor("HomeAge", $"Home built {property.YearBuilt} ({homeAge} years)", ageFactor));

        var catFactor = property.Address.State switch
        {
            "FL" or "LA" => 1.45m, // hurricane exposure
            "CA" => 1.30m,         // wildfire / earthquake exposure
            "TX" or "OK" => 1.20m, // hail / tornado exposure
            _ => 1.00m,
        };
        factors.Add(new RatingFactor("Catastrophe", $"Catastrophe zone {property.Address.State}", catFactor));

        return RatingTables.Finalize(request, coverageBase, factors);
    }

    private static decimal BaseRate(CoverageSelection coverage) => coverage.Type switch
    {
        CoverageType.Dwelling => coverage.Limit * 0.0035m,
        CoverageType.PersonalProperty => coverage.Limit * 0.0020m,
        CoverageType.PersonalLiability => 35m + coverage.Limit * 0.0001m,
        CoverageType.LossOfUse => coverage.Limit * 0.0010m,
        _ => throw new BusinessRuleException("coverage_not_offered", $"{coverage.Type} is not a Homeowners coverage."),
    };
}
