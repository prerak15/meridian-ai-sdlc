using Meridian.Domain.Policies;

namespace Meridian.Domain.Rating;

public sealed record CoverageSelection(CoverageType Type, decimal Limit, decimal Deductible);

public sealed record RatingRequest(
    ProductLine ProductLine,
    DateOnly EffectiveDate,
    int TermMonths,
    DateOnly PolicyholderDateOfBirth,
    string RiskState,
    IReadOnlyList<CoverageSelection> Coverages,
    InsuredVehicle? Vehicle,
    InsuredProperty? Property);

/// <summary>A multiplicative rating factor applied to the base premium (e.g. "Driver age 22" × 1.60).</summary>
public sealed record RatingFactor(string Name, string Description, decimal Multiplier);

public sealed record CoveragePremium(CoverageType Type, decimal Limit, decimal Deductible, decimal Premium);

/// <summary>Full, explainable premium calculation result.</summary>
public sealed record PremiumBreakdown(
    IReadOnlyList<CoveragePremium> Coverages,
    IReadOnlyList<RatingFactor> Factors,
    decimal Premium,
    decimal Fees,
    decimal Taxes,
    decimal Total);
