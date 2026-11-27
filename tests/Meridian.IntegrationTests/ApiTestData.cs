namespace Meridian.IntegrationTests;

internal static class ApiTestData
{
    public static DateOnly Today => DateOnly.FromDateTime(DateTime.UtcNow);

    public static object Customer(string? email = null) => new
    {
        firstName = "Grace",
        lastName = "Hopper",
        email = email ?? $"grace.{Guid.NewGuid():N}@example.com",
        phone = "(512) 555-0199",
        dateOfBirth = "1980-12-09",
        address = new { line1 = "500 Congress Ave", city = "Austin", state = "TX", postalCode = "78701", country = "US" },
    };

    public static object AutoQuote(Guid customerId) => new
    {
        customerId,
        productLine = "Auto",
        effectiveDate = Today.ToString("yyyy-MM-dd"),
        termMonths = 12,
        coverages = new object[]
        {
            new { type = "BodilyInjuryLiability", limit = 250_000, deductible = 0 },
            new { type = "PropertyDamageLiability", limit = 100_000, deductible = 0 },
            new { type = "Collision", limit = 30_000, deductible = 500 },
        },
        vehicle = new { vin = "1HGCM82633A004352", make = "Honda", model = "Accord", year = 2022, marketValue = 30_000, annualMileage = 12_000 },
    };
}
