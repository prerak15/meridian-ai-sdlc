using FluentValidation;
using Meridian.Application.Abstractions;
using Meridian.Application.Common;
using Meridian.Domain.Claims;

namespace Meridian.Application.Features.Claims;

public sealed record SetClaimReserveCommand(Guid ClaimId, decimal Amount, string Reason) : IRequest<ClaimDto>;

public sealed class SetClaimReserveValidator : AbstractValidator<SetClaimReserveCommand>
{
    public SetClaimReserveValidator()
    {
        RuleFor(c => c.Amount).GreaterThanOrEqualTo(0).PrecisionScale(18, 2, true);
        RuleFor(c => c.Reason).NotEmpty().MaximumLength(Claim.ReserveReasonMaxLength);
    }
}

internal sealed class SetClaimReserveHandler(IApplicationDbContext db, ICurrentUser user, TimeProvider clock) : IRequestHandler<SetClaimReserveCommand, ClaimDto>
{
    public async Task<ClaimDto> Handle(SetClaimReserveCommand request, CancellationToken cancellationToken)
    {
        var claim = await db.Claims.LoadAggregateAsync(request.ClaimId, cancellationToken);
        claim.SetReserve(request.Amount, request.Reason, user.UserName, clock.GetUtcNow());
        await db.SaveChangesAsync(cancellationToken);
        return ClaimDto.From(claim);
    }
}
