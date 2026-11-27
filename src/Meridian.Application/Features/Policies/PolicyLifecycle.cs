using FluentValidation;
using Meridian.Application.Abstractions;
using Meridian.Application.Common;
using Meridian.Domain.Policies;
using Microsoft.EntityFrameworkCore;

namespace Meridian.Application.Features.Policies;

public sealed record IssuePolicyCommand(Guid PolicyId) : IRequest<PolicyDto>;

internal sealed class IssuePolicyHandler(IApplicationDbContext db, TimeProvider clock) : IRequestHandler<IssuePolicyCommand, PolicyDto>
{
    public async Task<PolicyDto> Handle(IssuePolicyCommand request, CancellationToken cancellationToken)
    {
        var policy = await db.Policies.LoadAggregateAsync(request.PolicyId, cancellationToken);
        policy.Issue(clock.GetUtcNow());
        await db.SaveChangesAsync(cancellationToken);
        return PolicyDto.From(policy);
    }
}

public sealed record CancelPolicyCommand(Guid PolicyId, DateOnly CancellationDate, CancellationReason Reason) : IRequest<PolicyDto>;

public sealed class CancelPolicyValidator : AbstractValidator<CancelPolicyCommand>
{
    public CancelPolicyValidator()
    {
        RuleFor(c => c.PolicyId).NotEmpty();
        RuleFor(c => c.Reason).IsInEnum();
    }
}

internal sealed class CancelPolicyHandler(IApplicationDbContext db) : IRequestHandler<CancelPolicyCommand, PolicyDto>
{
    public async Task<PolicyDto> Handle(CancelPolicyCommand request, CancellationToken cancellationToken)
    {
        var policy = await db.Policies.LoadAggregateAsync(request.PolicyId, cancellationToken);
        policy.Cancel(request.CancellationDate, request.Reason);
        await db.SaveChangesAsync(cancellationToken);
        return PolicyDto.From(policy);
    }
}

internal static class PolicyLoading
{
    public static async Task<Policy> LoadAggregateAsync(this IQueryable<Policy> policies, Guid id, CancellationToken cancellationToken) =>
        await policies
            .Include(p => p.Customer)
            .Include(p => p.Coverages)
            .FirstOrDefaultAsync(p => p.Id == id, cancellationToken)
        ?? throw new NotFoundException("Policy", id);
}
