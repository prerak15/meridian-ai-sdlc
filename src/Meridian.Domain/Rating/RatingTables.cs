using Meridian.Domain.Common;
using Meridian.Domain.Policies;

namespace Meridian.Domain.Rating;

/// <summary>
/// Shared rating tables. In a real carrier these come from filed rate manuals per state;
/// they are hard-coded here to keep the sample self-contained.
/// </summary>
public static class RatingTables
{
    public const decimal PolicyFee = 25m;
    public const decimal MinimumAnnualPremium = 250m;

    /// <summary>Premium tax by state (fraction of premium + fees). Default applies to unlisted states.</summary>
    public static decimal PremiumTaxRate(string state) => state.ToUpperInvariant() switch
    {
        "FL" => 0.0175m,
        "TX" => 0.0185m,
        "NY" => 0.0200m,
        "CA" => 0.0235m,
        _ => 0.0200m,
    };

    /// <summary>Credit applied for higher deductibles (higher deductible ⇒ lower premium).</summary>
    public static decimal DeductibleCredit(decimal deductible) => deductible switch
    {
        <= 0m => 1.00m,
        <= 250m => 0.95m,
        <= 500m => 0.90m,
        <= 1000m => 0.80m,
        <= 2500m => 0.72m,
        _ => 0.65m,
    };

    /// <summary>Applies factors, term pro-ration, minimum premium, fees and taxes to raw coverage premiums.</summary>
    public static PremiumBreakdown Finalize(
        RatingRequest request,
        IReadOnlyList<(CoverageSelection Selection, decimal BaseAnnualPremium)> coverageBase,
        IReadOnlyList<RatingFactor> factors)
    {
        var combinedFactor = factors.Aggregate(1m, (acc, f) => acc * f.Multiplier);
        var termRatio = request.TermMonths / 12m;

        var annualTotal = coverageBase.Sum(c => c.BaseAnnualPremium) * combinedFactor;
        var minimumUplift = annualTotal < MinimumAnnualPremium && annualTotal > 0 ? MinimumAnnualPremium / annualTotal : 1m;

        var coverages = coverageBase
            .Select(c => new CoveragePremium(
                c.Selection.Type,
                c.Selection.Limit,
                c.Selection.Deductible,
                Money.Round(c.BaseAnnualPremium * combinedFactor * minimumUplift * termRatio)))
            .ToList();

        var allFactors = minimumUplift > 1m
            ? factors.Append(new RatingFactor("MinimumPremium", $"Minimum annual premium {MinimumAnnualPremium:C0} applied", Math.Round(minimumUplift, 4))).ToList()
            : factors.ToList();

        var premium = coverages.Sum(c => c.Premium);
        var fees = PolicyFee;
        var taxes = Money.Round((premium + fees) * PremiumTaxRate(request.RiskState));
        return new PremiumBreakdown(coverages, allFactors, premium, fees, taxes, premium + fees + taxes);
    }

    public static int AgeOn(DateOnly dateOfBirth, DateOnly date)
    {
        var age = date.Year - dateOfBirth.Year;
        return dateOfBirth > date.AddYears(-age) ? age - 1 : age;
    }

    public static void EnsureLine(RatingRequest request, ProductLine expected)
    {
        if (request.ProductLine != expected)
        {
            throw new BusinessRuleException("wrong_calculator", $"Calculator for {expected} cannot rate {request.ProductLine}.");
        }
    }
}
