using Meridian.Application.Common;
using Meridian.Domain.Policies;
using Meridian.Domain.Rating;

namespace Meridian.Application.Features.Policies;

public sealed record CoverageSelectionDto(CoverageType Type, decimal Limit, decimal Deductible);

public sealed record VehicleDto(string Vin, string Make, string Model, int Year, decimal MarketValue, int AnnualMileage)
{
    public static VehicleDto From(InsuredVehicle v) => new(v.Vin, v.Make, v.Model, v.Year, v.MarketValue, v.AnnualMileage);

    public InsuredVehicle ToDomain() => new(Vin, Make, Model, Year, MarketValue, AnnualMileage);
}

public sealed record PropertyDto(AddressDto Address, int YearBuilt, ConstructionType ConstructionType, int SquareFeet, decimal ReplacementCost)
{
    public static PropertyDto From(InsuredProperty p) => new(AddressDto.From(p.Address), p.YearBuilt, p.ConstructionType, p.SquareFeet, p.ReplacementCost);

    public InsuredProperty ToDomain() => new(Address.ToDomain(), YearBuilt, ConstructionType, SquareFeet, ReplacementCost);
}

public sealed record CoverageDto(CoverageType Type, decimal Limit, decimal Deductible, decimal Premium);

public sealed record RatingFactorDto(string Name, string Description, decimal Multiplier);

public sealed record PremiumQuoteDto(
    IReadOnlyList<CoverageDto> Coverages,
    IReadOnlyList<RatingFactorDto> Factors,
    decimal Premium,
    decimal Fees,
    decimal Taxes,
    decimal Total)
{
    public static PremiumQuoteDto From(PremiumBreakdown b) => new(
        [.. b.Coverages.Select(c => new CoverageDto(c.Type, c.Limit, c.Deductible, c.Premium))],
        [.. b.Factors.Select(f => new RatingFactorDto(f.Name, f.Description, f.Multiplier))],
        b.Premium, b.Fees, b.Taxes, b.Total);
}

public sealed record PolicyDto(
    Guid Id,
    string PolicyNumber,
    Guid CustomerId,
    string CustomerName,
    ProductLine ProductLine,
    PolicyStatus Status,
    DateOnly EffectiveDate,
    DateOnly ExpirationDate,
    int TermMonths,
    decimal Premium,
    decimal Fees,
    decimal Taxes,
    decimal TotalPremium,
    DateTimeOffset QuotedAt,
    DateTimeOffset QuoteExpiresAt,
    DateTimeOffset? IssuedAt,
    DateOnly? CancellationDate,
    CancellationReason? CancellationReason,
    decimal? RefundAmount,
    VehicleDto? Vehicle,
    PropertyDto? Property,
    IReadOnlyList<CoverageDto> Coverages,
    string CreatedBy)
{
    public static PolicyDto From(Policy p) => new(
        p.Id, p.PolicyNumber, p.CustomerId, p.Customer?.FullName ?? string.Empty, p.ProductLine, p.Status,
        p.EffectiveDate, p.ExpirationDate, p.TermMonths, p.Premium, p.Fees, p.Taxes, p.TotalPremium,
        p.QuotedAt, p.QuotedAt.AddDays(Policy.QuoteValidityDays), p.IssuedAt, p.CancellationDate, p.CancellationReason, p.RefundAmount,
        p.Vehicle is null ? null : VehicleDto.From(p.Vehicle),
        p.Property is null ? null : PropertyDto.From(p.Property),
        [.. p.Coverages.OrderBy(c => c.Type).Select(c => new CoverageDto(c.Type, c.Limit, c.Deductible, c.Premium))],
        p.CreatedBy);
}

public sealed record PolicySummaryDto(
    Guid Id,
    string PolicyNumber,
    Guid CustomerId,
    string CustomerName,
    ProductLine ProductLine,
    PolicyStatus Status,
    DateOnly EffectiveDate,
    DateOnly ExpirationDate,
    decimal TotalPremium);
