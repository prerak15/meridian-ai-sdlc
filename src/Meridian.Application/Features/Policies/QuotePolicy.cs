using FluentValidation;
using Meridian.Application.Abstractions;
using Meridian.Application.Common;
using Meridian.Domain.Policies;
using Meridian.Domain.Rating;
using Microsoft.EntityFrameworkCore;

namespace Meridian.Application.Features.Policies;

/// <summary>Rates a policy without saving anything (used by the quote wizard for live pricing).</summary>
public sealed record PreviewQuoteQuery(
    Guid CustomerId,
    ProductLine ProductLine,
    DateOnly EffectiveDate,
    int TermMonths,
    IReadOnlyList<CoverageSelectionDto> Coverages,
    VehicleDto? Vehicle,
    PropertyDto? Property) : IRequest<PremiumQuoteDto>, IQuoteInput;

public sealed class PreviewQuoteValidator : AbstractValidator<PreviewQuoteQuery>
{
    public PreviewQuoteValidator(TimeProvider clock) => QuoteInputRules.Apply(this, clock);
}

internal sealed class PreviewQuoteHandler(IApplicationDbContext db, RatingEngine rating) : IRequestHandler<PreviewQuoteQuery, PremiumQuoteDto>
{
    public async Task<PremiumQuoteDto> Handle(PreviewQuoteQuery request, CancellationToken cancellationToken)
    {
        var customer = await db.Customers.AsNoTracking().FirstOrDefaultAsync(c => c.Id == request.CustomerId, cancellationToken)
            ?? throw new NotFoundException("Customer", request.CustomerId);

        var ratingRequest = RatingRequestFactory.Create(request, customer, request.Vehicle?.ToDomain(), request.Property?.ToDomain());
        return PremiumQuoteDto.From(rating.Rate(ratingRequest));
    }
}

/// <summary>Rates and saves a new policy in <see cref="PolicyStatus.Quoted"/> status.</summary>
public sealed record CreateQuoteCommand(
    Guid CustomerId,
    ProductLine ProductLine,
    DateOnly EffectiveDate,
    int TermMonths,
    IReadOnlyList<CoverageSelectionDto> Coverages,
    VehicleDto? Vehicle,
    PropertyDto? Property) : IRequest<PolicyDto>, IQuoteInput;

public sealed class CreateQuoteValidator : AbstractValidator<CreateQuoteCommand>
{
    public CreateQuoteValidator(TimeProvider clock) => QuoteInputRules.Apply(this, clock);
}

internal sealed class CreateQuoteHandler(IApplicationDbContext db, RatingEngine rating, IDocumentNumberGenerator numbers, TimeProvider clock)
    : IRequestHandler<CreateQuoteCommand, PolicyDto>
{
    public async Task<PolicyDto> Handle(CreateQuoteCommand request, CancellationToken cancellationToken)
    {
        var customer = await db.Customers.FirstOrDefaultAsync(c => c.Id == request.CustomerId, cancellationToken)
            ?? throw new NotFoundException("Customer", request.CustomerId);

        var vehicle = request.Vehicle?.ToDomain();
        var property = request.Property?.ToDomain();
        var premium = rating.Rate(RatingRequestFactory.Create(request, customer, vehicle, property));

        var now = clock.GetUtcNow();
        var number = await numbers.NextAsync($"POL-{ProductCatalog.Code(request.ProductLine)}-{now.Year}", cancellationToken);

        var policy = Policy.CreateQuote(number, customer, request.ProductLine, request.EffectiveDate, request.TermMonths, premium, vehicle, property, now);
        db.Policies.Add(policy);
        await db.SaveChangesAsync(cancellationToken);
        return PolicyDto.From(policy);
    }
}
