using Meridian.Domain.Common;
using Meridian.Domain.Customers;
using Meridian.Domain.Policies;
using Meridian.Domain.Rating;

namespace Meridian.UnitTests;

/// <summary>Builders for valid domain objects. Tests override only what they care about.</summary>
internal static class TestData
{
    public static readonly DateTimeOffset Now = new(2026, 6, 15, 10, 0, 0, TimeSpan.Zero);
    public static DateOnly Today => DateOnly.FromDateTime(Now.UtcDateTime);

    public static RatingEngine RatingEngine { get; } = new([new AutoPremiumCalculator(), new HomeownersPremiumCalculator()]);

    public static Address Address(string state = "TX") => new("1 Main St", null, "Austin", state, "78701");

    public static Customer Customer(DateOnly? dob = null, string state = "TX") =>
        new("CUS-000001", "Jane", "Doe", "jane@example.com", "555-0100", dob ?? new DateOnly(1985, 1, 1), Address(state), Today);

    public static InsuredVehicle Vehicle(int year = 2020, decimal value = 25_000m, int mileage = 12_000) =>
        new("1HGCM82633A004352", "Honda", "Accord", year, value, mileage);

    public static InsuredProperty Property(string state = "TX", decimal replacementCost = 400_000m) =>
        new(Address(state), 2005, ConstructionType.Masonry, 2_000, replacementCost);

    public static List<CoverageSelection> AutoCoverages(decimal collisionDeductible = 500m) =>
    [
        new(CoverageType.BodilyInjuryLiability, 100_000m, 0m),
        new(CoverageType.PropertyDamageLiability, 50_000m, 0m),
        new(CoverageType.Collision, 25_000m, collisionDeductible),
    ];

    public static RatingRequest AutoRequest(DateOnly? dob = null, List<CoverageSelection>? coverages = null, InsuredVehicle? vehicle = null) =>
        new(ProductLine.Auto, Today, 12, dob ?? new DateOnly(1985, 1, 1), "TX", coverages ?? AutoCoverages(), vehicle ?? Vehicle(), null);

    public static Policy QuotedAutoPolicy(DateOnly? effective = null, DateTimeOffset? now = null)
    {
        var customer = Customer();
        var request = AutoRequest() with { EffectiveDate = effective ?? Today };
        return Policy.CreateQuote("POL-AU-2026-000001", customer, ProductLine.Auto, request.EffectiveDate, 12,
            RatingEngine.Rate(request), Vehicle(), null, now ?? Now);
    }

    public static Policy ActiveAutoPolicy()
    {
        var policy = QuotedAutoPolicy();
        policy.Issue(Now);
        return policy;
    }
}
