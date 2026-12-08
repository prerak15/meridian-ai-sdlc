using Meridian.Application.Abstractions;
using Meridian.Domain.Claims;
using Meridian.Domain.Common;
using Meridian.Domain.Customers;
using Meridian.Domain.Policies;
using Meridian.Domain.Rating;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Meridian.Infrastructure.Persistence.Seed;

/// <summary>
/// Creates a realistic book of business by replaying the real domain workflows at past points in time,
/// so every seeded record satisfies the same business rules as production data.
/// </summary>
internal sealed partial class DemoDataSeeder(
    AppDbContext db,
    IDocumentNumberGenerator numbers,
    RatingEngine rating,
    TimeProvider clock,
    ILogger<DemoDataSeeder> logger)
{
    private sealed record SeedCustomer(string First, string Last, DateOnly Dob, string Phone, Address Address);

    private static readonly SeedCustomer[] SeedCustomers =
    [
        new("Olivia", "Bennett", new(1985, 4, 12), "(512) 555-0141", new("1200 Barton Springs Rd", null, "Austin", "TX", "78704")),
        new("Marcus", "Chen", new(1978, 9, 3), "(415) 555-0199", new("88 Pine St", "Apt 14B", "San Francisco", "CA", "94111")),
        new("Priya", "Raman", new(1992, 1, 27), "(212) 555-0102", new("350 W 42nd St", "Unit 9", "New York", "NY", "10036")),
        new("James", "O'Connor", new(1960, 11, 30), "(305) 555-0177", new("4521 Collins Ave", null, "Miami Beach", "FL", "33140")),
        new("Sofia", "Martinez", new(2003, 6, 18), "(602) 555-0123", new("77 E Roosevelt St", null, "Phoenix", "AZ", "85004")),
        new("Daniel", "Okafor", new(1988, 2, 9), "(312) 555-0164", new("233 S Wacker Dr", "Fl 30", "Chicago", "IL", "60606")),
        new("Emily", "Nguyen", new(1995, 8, 22), "(206) 555-0188", new("400 Broad St", null, "Seattle", "WA", "98109")),
        new("Robert", "Hughes", new(1952, 3, 14), "(617) 555-0135", new("1 Beacon St", null, "Boston", "MA", "02108")),
        new("Aisha", "Khan", new(1983, 12, 5), "(404) 555-0156", new("191 Peachtree St NE", null, "Atlanta", "GA", "30303")),
        new("Thomas", "Fischer", new(1970, 7, 1), "(303) 555-0119", new("1701 Wynkoop St", null, "Denver", "CO", "80202")),
    ];

    public async Task SeedAsync(CancellationToken cancellationToken)
    {
        if (await db.Customers.AnyAsync(cancellationToken))
        {
            return;
        }

        LogSeeding(logger);
        var now = clock.GetUtcNow();
        var today = DateOnly.FromDateTime(now.UtcDateTime);

        var customers = new List<Customer>();
        foreach (var c in SeedCustomers)
        {
            var number = await numbers.NextAsync("CUS", cancellationToken);
            var email = $"{c.First}.{c.Last}".Replace("'", string.Empty, StringComparison.Ordinal).ToLowerInvariant() + "@example.com";
            var customer = new Customer(number, c.First, c.Last, email, c.Phone, c.Dob, c.Address, today);
            db.Customers.Add(customer);
            await db.SaveChangesAsync(cancellationToken);
            customers.Add(customer);
        }

        // Auto policies (customer index, days ago issued, vehicle)
        var autoPolicies = new List<Policy>();
        (int Customer, int DaysAgo, InsuredVehicle Vehicle)[] autos =
        [
            (0, 120, new("1HGCM82633A004352", "Honda", "Accord", 2021, 24_000m, 12_000)),
            (1, 95, new("5YJ3E1EA7KF317000", "Tesla", "Model 3", 2023, 38_500m, 9_000)),
            (2, 60, new("JTDKB20U793456789", "Toyota", "Prius", 2019, 17_500m, 6_000)),
            (4, 45, new("3VWDP7AJ5DM123456", "Volkswagen", "Jetta", 2016, 9_800m, 18_000)),
            (5, 150, new("1FTFW1ET5DFC10312", "Ford", "F-150", 2022, 42_000m, 22_000)),
            (8, 30, new("WBA3A5C51CF256789", "BMW", "330i", 2020, 29_000m, 11_000)),
        ];
        foreach (var (idx, daysAgo, vehicle) in autos)
        {
            autoPolicies.Add(await CreatePolicyAsync(customers[idx], ProductLine.Auto, now.AddDays(-daysAgo), issue: true, vehicle, null, AutoCoverages(vehicle), cancellationToken));
        }

        // Homeowners policies
        var homePolicies = new List<Policy>();
        (int Customer, int DaysAgo, InsuredProperty Property)[] homes =
        [
            (0, 110, new(customers[0].Address, 2008, ConstructionType.Masonry, 2_400, 420_000m)),
            (3, 80, new(customers[3].Address, 1995, ConstructionType.FireResistive, 1_900, 610_000m)),
            (7, 200, new(customers[7].Address, 1925, ConstructionType.Frame, 3_100, 890_000m)),
            (9, 20, new(customers[9].Address, 2015, ConstructionType.Frame, 2_800, 530_000m)),
        ];
        foreach (var (idx, daysAgo, property) in homes)
        {
            homePolicies.Add(await CreatePolicyAsync(customers[idx], ProductLine.Homeowners, now.AddDays(-daysAgo), issue: true, null, property, HomeCoverages(property), cancellationToken));
        }

        // Open quotes awaiting binding
        var quoteVehicle = new InsuredVehicle("2T1BURHE0JC012345", "Toyota", "Corolla", 2018, 14_000m, 10_000);
        await CreatePolicyAsync(customers[6], ProductLine.Auto, now.AddDays(-2), issue: false, quoteVehicle, null, AutoCoverages(quoteVehicle), cancellationToken);
        var quoteHome = new InsuredProperty(customers[2].Address, 1960, ConstructionType.Masonry, 1_100, 380_000m);
        await CreatePolicyAsync(customers[2], ProductLine.Homeowners, now.AddDays(-1), issue: false, null, quoteHome, HomeCoverages(quoteHome), cancellationToken);

        // A cancelled policy (customer sold the vehicle)
        autoPolicies[3].Cancel(DateOnly.FromDateTime(now.AddDays(-10).UtcDateTime), CancellationReason.SoldInsuredItem);
        await db.SaveChangesAsync(cancellationToken);

        // Claims across the whole workflow
        await CreateClaimAsync(autoPolicies[0], CoverageType.Collision, LossType.Collision, now.AddDays(-40),
            "Rear-ended at a red light on Lamar Blvd. Bumper and trunk damage; other driver cited.", 4_850m,
            c =>
            {
                c.AssignTo("adjuster");
                c.Approve(4_850m, hasManagerAuthority: false);
                c.RecordPayment(now.AddDays(-25), "adjuster");
                c.Close(now.AddDays(-20));
            }, cancellationToken);

        await CreateClaimAsync(autoPolicies[1], CoverageType.Comprehensive, LossType.Vandalism, now.AddDays(-12),
            "Windows smashed and interior damaged while parked overnight in a garage downtown.", 3_200m,
            c => c.AssignTo("adjuster"), cancellationToken);

        await CreateClaimAsync(homePolicies[1], CoverageType.Dwelling, LossType.Weather, now.AddDays(-30),
            "Hurricane-force winds removed roof shingles; water intrusion into two bedrooms.", 48_000m,
            c =>
            {
                c.AssignTo("adjuster");
                c.Approve(46_500m, hasManagerAuthority: true);
            }, cancellationToken);

        await CreateClaimAsync(homePolicies[2], CoverageType.PersonalProperty, LossType.Theft, now.AddDays(-60),
            "Burglary while homeowners were travelling. Jewelry and electronics reported stolen.", 12_400m,
            c =>
            {
                c.AssignTo("adjuster");
                c.Deny("Policy excludes unscheduled jewelry above sub-limit and no police report was filed within 72 hours.", "adjuster", now.AddDays(-55));
            }, cancellationToken);

        await CreateClaimAsync(autoPolicies[4], CoverageType.PropertyDamageLiability, LossType.Liability, now.AddDays(-3),
            "Insured backed into a neighbour's fence while reversing out of the driveway.", 2_100m,
            null, cancellationToken);

        await CreateClaimAsync(homePolicies[0], CoverageType.Dwelling, LossType.WaterDamage, now.AddDays(-5),
            "Burst supply line under kitchen sink caused flooring and cabinet damage.", 9_750m,
            null, cancellationToken);
    }

    private async Task<Policy> CreatePolicyAsync(
        Customer customer, ProductLine line, DateTimeOffset asOf, bool issue,
        InsuredVehicle? vehicle, InsuredProperty? property, List<CoverageSelection> coverages, CancellationToken cancellationToken)
    {
        var effective = DateOnly.FromDateTime(asOf.UtcDateTime).AddDays(issue ? 0 : 14);
        var request = new RatingRequest(line, effective, 12, customer.DateOfBirth, property?.Address.State ?? customer.Address.State, coverages, vehicle, property);
        var premium = rating.Rate(request);

        var number = await numbers.NextAsync($"POL-{ProductCatalog.Code(line)}-{asOf.Year}", cancellationToken);
        var policy = Policy.CreateQuote(number, customer, line, effective, 12, premium, vehicle, property, asOf);
        if (issue)
        {
            policy.Issue(asOf);
        }

        db.Policies.Add(policy);
        await db.SaveChangesAsync(cancellationToken);
        return policy;
    }

    private async Task CreateClaimAsync(
        Policy policy, CoverageType coverage, LossType lossType, DateTimeOffset lossAt, string description, decimal amount,
        Action<Claim>? workflow, CancellationToken cancellationToken)
    {
        var reportedAt = lossAt.AddDays(1);
        var number = await numbers.NextAsync($"CLM-{reportedAt.Year}", cancellationToken);
        var claim = Claim.Report(number, policy, coverage, lossType, DateOnly.FromDateTime(lossAt.UtcDateTime), description, amount, reportedAt);
        claim.AddNote("First notice of loss received via agent portal.", "agent", reportedAt);
        workflow?.Invoke(claim);
        db.Claims.Add(claim);
        await db.SaveChangesAsync(cancellationToken);
    }

    private static List<CoverageSelection> AutoCoverages(InsuredVehicle v) =>
    [
        new(CoverageType.BodilyInjuryLiability, 100_000m, 0m),
        new(CoverageType.PropertyDamageLiability, 50_000m, 0m),
        new(CoverageType.Collision, v.MarketValue, 500m),
        new(CoverageType.Comprehensive, v.MarketValue, 250m),
    ];

    private static List<CoverageSelection> HomeCoverages(InsuredProperty p) =>
    [
        new(CoverageType.Dwelling, p.ReplacementCost, 1_000m),
        new(CoverageType.PersonalProperty, Money.Round(p.ReplacementCost * 0.5m), 1_000m),
        new(CoverageType.PersonalLiability, 300_000m, 0m),
        new(CoverageType.LossOfUse, Money.Round(p.ReplacementCost * 0.2m), 0m),
    ];

    [LoggerMessage(Level = LogLevel.Information, Message = "Seeding demo customers, policies and claims")]
    private static partial void LogSeeding(ILogger logger);
}
