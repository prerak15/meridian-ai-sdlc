using Meridian.Application.Common;
using Meridian.Application.Features.Customers;
using Meridian.Application.Features.Policies;
using Meridian.Domain.Policies;
using Microsoft.Extensions.Time.Testing;

namespace Meridian.UnitTests.Application;

public sealed class ValidatorTests
{
    private static readonly FakeTimeProvider Clock = new(TestData.Now);

    private static CreateCustomerCommand ValidCustomer() => new(
        "Jane", "Doe", "jane@example.com", "(512) 555-0100", new DateOnly(1985, 1, 1),
        new AddressDto("1 Main St", null, "Austin", "TX", "78701"));

    [Fact]
    public void Valid_customer_passes()
    {
        new CreateCustomerValidator(Clock).Validate(ValidCustomer()).IsValid.ShouldBeTrue();
    }

    [Fact]
    public void Customer_with_bad_email_and_zip_fails_with_both_errors()
    {
        var command = ValidCustomer() with { Email = "not-an-email", Address = ValidCustomer().Address with { PostalCode = "ABC" } };

        var result = new CreateCustomerValidator(Clock).Validate(command);

        result.Errors.Select(e => e.PropertyName).ShouldBe(["Email", "Address.PostalCode"], ignoreOrder: true);
    }

    [Fact]
    public void Auto_quote_requires_vehicle_with_valid_vin()
    {
        var command = new CreateQuoteCommand(Guid.NewGuid(), ProductLine.Auto, TestData.Today, 12,
            [new(CoverageType.BodilyInjuryLiability, 100_000m, 0m)],
            new VehicleDto("SHORTVIN", "Honda", "Civic", 2020, 20_000m, 10_000), null);

        var result = new CreateQuoteValidator(Clock).Validate(command);

        result.Errors.ShouldContain(e => e.PropertyName == "Vehicle.Vin");
    }

    [Fact]
    public void Quote_term_must_be_6_or_12_months()
    {
        var command = new CreateQuoteCommand(Guid.NewGuid(), ProductLine.Auto, TestData.Today, 9,
            [new(CoverageType.BodilyInjuryLiability, 100_000m, 0m)],
            new VehicleDto("1HGCM82633A004352", "Honda", "Civic", 2020, 20_000m, 10_000), null);

        new CreateQuoteValidator(Clock).Validate(command).Errors.ShouldContain(e => e.PropertyName == "TermMonths");
    }
}
