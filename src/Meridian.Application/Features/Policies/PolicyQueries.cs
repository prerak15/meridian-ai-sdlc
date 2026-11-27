using Meridian.Application.Abstractions;
using Meridian.Application.Common;
using Meridian.Domain.Policies;
using Microsoft.EntityFrameworkCore;

namespace Meridian.Application.Features.Policies;

public sealed record GetPolicyQuery(Guid Id) : IRequest<PolicyDto>;

internal sealed class GetPolicyHandler(IApplicationDbContext db) : IRequestHandler<GetPolicyQuery, PolicyDto>
{
    public async Task<PolicyDto> Handle(GetPolicyQuery request, CancellationToken cancellationToken) =>
        PolicyDto.From(await db.Policies.AsNoTracking().LoadAggregateAsync(request.Id, cancellationToken));
}

public sealed record ListPoliciesQuery(
    string? Search,
    PolicyStatus? Status,
    ProductLine? ProductLine,
    Guid? CustomerId,
    int Page = 1,
    int PageSize = 20) : IRequest<PagedResult<PolicySummaryDto>>;

internal sealed class ListPoliciesHandler(IApplicationDbContext db) : IRequestHandler<ListPoliciesQuery, PagedResult<PolicySummaryDto>>
{
    public Task<PagedResult<PolicySummaryDto>> Handle(ListPoliciesQuery request, CancellationToken cancellationToken)
    {
        var query = db.Policies.AsNoTracking();

        if (request.Status is { } status)
        {
            query = query.Where(p => p.Status == status);
        }

        if (request.ProductLine is { } line)
        {
            query = query.Where(p => p.ProductLine == line);
        }

        if (request.CustomerId is { } customerId)
        {
            query = query.Where(p => p.CustomerId == customerId);
        }

        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim().ToLower();
            query = query.Where(p =>
                p.PolicyNumber.ToLower().Contains(term) ||
                p.Customer!.FirstName.ToLower().Contains(term) ||
                p.Customer!.LastName.ToLower().Contains(term));
        }

        return query
            .OrderByDescending(p => p.QuotedAt)
            .Select(p => new PolicySummaryDto(
                p.Id, p.PolicyNumber, p.CustomerId, p.Customer!.FirstName + " " + p.Customer!.LastName,
                p.ProductLine, p.Status, p.EffectiveDate, p.ExpirationDate, p.TotalPremium))
            .ToPagedResultAsync(request.Page, request.PageSize, cancellationToken);
    }
}
