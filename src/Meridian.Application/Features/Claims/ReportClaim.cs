using FluentValidation;
using Meridian.Application.Abstractions;
using Meridian.Application.Common;
using Meridian.Domain.Claims;
using Meridian.Domain.Policies;
using Microsoft.EntityFrameworkCore;

namespace Meridian.Application.Features.Claims;

/// <summary>First Notice of Loss.</summary>
public sealed record ReportClaimCommand(
    Guid PolicyId,
    CoverageType CoverageType,
    LossType LossType,
    DateOnly LossDate,
    string Description,
    decimal ClaimedAmount) : IRequest<ClaimDto>;

public sealed class ReportClaimValidator : AbstractValidator<ReportClaimCommand>
{
    public ReportClaimValidator(TimeProvider clock)
    {
        RuleFor(c => c.PolicyId).NotEmpty();
        RuleFor(c => c.CoverageType).IsInEnum();
        RuleFor(c => c.LossType).IsInEnum();
        RuleFor(c => c.LossDate).LessThanOrEqualTo(_ => DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime))
            .WithMessage("Loss date cannot be in the future.");
        RuleFor(c => c.Description).NotEmpty().MinimumLength(10).MaximumLength(4000);
        RuleFor(c => c.ClaimedAmount).GreaterThan(0).LessThanOrEqualTo(10_000_000);
    }
}

internal sealed class ReportClaimHandler(IApplicationDbContext db, IDocumentNumberGenerator numbers, TimeProvider clock)
    : IRequestHandler<ReportClaimCommand, ClaimDto>
{
    public async Task<ClaimDto> Handle(ReportClaimCommand request, CancellationToken cancellationToken)
    {
        var policy = await db.Policies
            .Include(p => p.Customer)
            .Include(p => p.Coverages)
            .FirstOrDefaultAsync(p => p.Id == request.PolicyId, cancellationToken)
            ?? throw new NotFoundException("Policy", request.PolicyId);

        var now = clock.GetUtcNow();
        var number = await numbers.NextAsync($"CLM-{now.Year}", cancellationToken);
        var claim = Claim.Report(number, policy, request.CoverageType, request.LossType, request.LossDate, request.Description, request.ClaimedAmount, now);

        db.Claims.Add(claim);
        await db.SaveChangesAsync(cancellationToken);
        return ClaimDto.From(claim);
    }
}
