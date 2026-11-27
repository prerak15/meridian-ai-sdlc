using FluentValidation;
using Meridian.Application.Common;
using Meridian.Domain.Customers;
using Meridian.Domain.Policies;
using Meridian.Domain.Rating;

namespace Meridian.Application.Features.Policies;

/// <summary>Everything needed to rate a policy. Shared by quote preview and quote creation.</summary>
public interface IQuoteInput
{
    Guid CustomerId { get; }
    ProductLine ProductLine { get; }
    DateOnly EffectiveDate { get; }
    int TermMonths { get; }
    IReadOnlyList<CoverageSelectionDto> Coverages { get; }
    VehicleDto? Vehicle { get; }
    PropertyDto? Property { get; }
}

internal static class QuoteInputRules
{
    public static void Apply<T>(AbstractValidator<T> v, TimeProvider clock)
        where T : IQuoteInput
    {
        var today = DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);

        v.RuleFor(q => q.CustomerId).NotEmpty();
        v.RuleFor(q => q.ProductLine).IsInEnum();
        v.RuleFor(q => q.EffectiveDate)
            .GreaterThanOrEqualTo(today).WithMessage("Effective date cannot be in the past.")
            .LessThanOrEqualTo(today.AddDays(Policy.MaxDaysEffectiveInFuture))
            .WithMessage($"Effective date cannot be more than {Policy.MaxDaysEffectiveInFuture} days in the future.");
        v.RuleFor(q => q.TermMonths).Must(t => ProductCatalog.AllowedTermMonths.Contains(t))
            .WithMessage($"Term must be one of: {string.Join(", ", ProductCatalog.AllowedTermMonths)} months.");
        v.RuleFor(q => q.Coverages).NotEmpty();
        v.RuleForEach(q => q.Coverages).ChildRules(c =>
        {
            c.RuleFor(x => x.Type).IsInEnum();
            c.RuleFor(x => x.Limit).GreaterThan(0).LessThanOrEqualTo(10_000_000);
            c.RuleFor(x => x.Deductible).GreaterThanOrEqualTo(0).LessThan(x => x.Limit);
        });

        v.When(q => q.ProductLine == ProductLine.Auto, () =>
        {
            v.RuleFor(q => q.Vehicle).NotNull().WithMessage("Vehicle details are required for Auto policies.");
            v.RuleFor(q => q.Vehicle!.Vin).Length(17).Matches("^[A-HJ-NPR-Z0-9]{17}$").WithMessage("VIN must be 17 characters (no I, O or Q).").When(q => q.Vehicle is not null);
            v.RuleFor(q => q.Vehicle!.Year).InclusiveBetween(1981, today.Year + 1).When(q => q.Vehicle is not null);
            v.RuleFor(q => q.Vehicle!.MarketValue).GreaterThan(0).When(q => q.Vehicle is not null);
            v.RuleFor(q => q.Vehicle!.AnnualMileage).InclusiveBetween(0, 200_000).When(q => q.Vehicle is not null);
        });

        v.When(q => q.ProductLine == ProductLine.Homeowners, () =>
        {
            v.RuleFor(q => q.Property).NotNull().WithMessage("Property details are required for Homeowners policies.");
            v.RuleFor(q => q.Property!.Address).SetValidator(new AddressDtoValidator()).When(q => q.Property is not null);
            v.RuleFor(q => q.Property!.YearBuilt).InclusiveBetween(1800, today.Year).When(q => q.Property is not null);
            v.RuleFor(q => q.Property!.SquareFeet).InclusiveBetween(200, 50_000).When(q => q.Property is not null);
            v.RuleFor(q => q.Property!.ReplacementCost).GreaterThan(0).When(q => q.Property is not null);
        });
    }
}

internal static class RatingRequestFactory
{
    public static RatingRequest Create(IQuoteInput input, Customer customer, InsuredVehicle? vehicle, InsuredProperty? property) => new(
        input.ProductLine,
        input.EffectiveDate,
        input.TermMonths,
        customer.DateOfBirth,
        property?.Address.State ?? customer.Address.State,
        [.. input.Coverages.Select(c => new CoverageSelection(c.Type, c.Limit, c.Deductible))],
        vehicle,
        property);
}
