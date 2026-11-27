using Meridian.Domain.Common;
using Meridian.Domain.Policies;

namespace Meridian.Domain.Rating;

public sealed class AutoPremiumCalculator : IPremiumCalculator
{
    public ProductLine ProductLine => ProductLine.Auto;

    public PremiumBreakdown Calculate(RatingRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        RatingTables.EnsureLine(request, ProductLine.Auto);
        var vehicle = request.Vehicle ?? throw new BusinessRuleException("vehicle_required", "Auto rating requires vehicle details.");

        var coverageBase = request.Coverages
            .Select(c => (c, BaseRate(c, vehicle) * RatingTables.DeductibleCredit(c.Deductible)))
            .ToList();

        var factors = new List<RatingFactor>();

        var driverAge = RatingTables.AgeOn(request.PolicyholderDateOfBirth, request.EffectiveDate);
        var ageFactor = driverAge switch
        {
            < 21 => 1.85m,
            < 25 => 1.60m,
            < 30 => 1.15m,
            < 65 => 1.00m,
            < 75 => 1.10m,
            _ => 1.30m,
        };
        factors.Add(new RatingFactor("DriverAge", $"Primary driver age {driverAge}", ageFactor));

        var vehicleAge = request.EffectiveDate.Year - vehicle.Year;
        var vehicleFactor = vehicleAge switch
        {
            <= 2 => 1.10m,
            <= 7 => 1.00m,
            <= 15 => 0.92m,
            _ => 0.85m,
        };
        factors.Add(new RatingFactor("VehicleAge", $"Vehicle age {vehicleAge} years", vehicleFactor));

        var mileageFactor = vehicle.AnnualMileage switch
        {
            <= 7_500 => 0.90m,
            <= 15_000 => 1.00m,
            <= 25_000 => 1.12m,
            _ => 1.25m,
        };
        factors.Add(new RatingFactor("AnnualMileage", $"{vehicle.AnnualMileage:N0} miles/year", mileageFactor));

        return RatingTables.Finalize(request, coverageBase, factors);
    }

    private static decimal BaseRate(CoverageSelection coverage, InsuredVehicle vehicle) => coverage.Type switch
    {
        // Liability coverages rated on limit; physical damage rated on vehicle value.
        CoverageType.BodilyInjuryLiability => 180m + coverage.Limit * 0.0012m,
        CoverageType.PropertyDamageLiability => 120m + coverage.Limit * 0.0015m,
        CoverageType.UninsuredMotorist => 40m + coverage.Limit * 0.0006m,
        CoverageType.Collision => vehicle.MarketValue * 0.022m,
        CoverageType.Comprehensive => vehicle.MarketValue * 0.009m,
        _ => throw new BusinessRuleException("coverage_not_offered", $"{coverage.Type} is not an Auto coverage."),
    };
}
