using Meridian.Application.Abstractions;
using Meridian.Application.Common;
using Meridian.Domain.Claims;
using Microsoft.EntityFrameworkCore;

namespace Meridian.Application.Features.Claims;

public sealed record GetClaimQuery(Guid Id) : IRequest<ClaimDto>;

internal sealed class GetClaimHandler(IApplicationDbContext db) : IRequestHandler<GetClaimQuery, ClaimDto>
{
    public async Task<ClaimDto> Handle(GetClaimQuery request, CancellationToken cancellationToken) =>
        ClaimDto.From(await db.Claims.AsNoTracking().LoadAggregateAsync(request.Id, cancellationToken));
}

public sealed record ListClaimsQuery(
    string? Search,
    ClaimStatus? Status,
    Guid? PolicyId,
    string? AssignedAdjuster,
    int Page = 1,
    int PageSize = 20) : IRequest<PagedResult<ClaimSummaryDto>>;

internal sealed class ListClaimsHandler(IApplicationDbContext db) : IRequestHandler<ListClaimsQuery, PagedResult<ClaimSummaryDto>>
{
    public Task<PagedResult<ClaimSummaryDto>> Handle(ListClaimsQuery request, CancellationToken cancellationToken)
    {
        var query = db.Claims.AsNoTracking();

        if (request.Status is { } status)
        {
            query = query.Where(c => c.Status == status);
        }

        if (request.PolicyId is { } policyId)
        {
            query = query.Where(c => c.PolicyId == policyId);
        }

        if (!string.IsNullOrWhiteSpace(request.AssignedAdjuster))
        {
            query = query.Where(c => c.AssignedAdjuster == request.AssignedAdjuster);
        }

        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim().ToLower();
            query = query.Where(c =>
                c.ClaimNumber.ToLower().Contains(term) ||
                c.Policy!.PolicyNumber.ToLower().Contains(term) ||
                c.Policy!.Customer!.LastName.ToLower().Contains(term));
        }

        return query
            .OrderByDescending(c => c.ReportedAt)
            .Select(c => new ClaimSummaryDto(
                c.Id, c.ClaimNumber, c.Policy!.PolicyNumber, c.Policy!.Customer!.FirstName + " " + c.Policy!.Customer!.LastName,
                c.LossType, c.LossDate, c.ClaimedAmount, c.Status, c.AssignedAdjuster))
            .ToPagedResultAsync(request.Page, request.PageSize, cancellationToken);
    }
}
