using Meridian.Application.Abstractions;
using Meridian.Application.Common;
using Microsoft.EntityFrameworkCore;

namespace Meridian.Application.Features.Audit;

public sealed record AuditEntryDto(long Id, string EntityName, string EntityId, string Action, string? Changes, string UserName, DateTimeOffset Timestamp, string? CorrelationId);

public sealed record ListAuditEntriesQuery(string? EntityName, string? EntityId, int Page = 1, int PageSize = 50) : IRequest<PagedResult<AuditEntryDto>>;

internal sealed class ListAuditEntriesHandler(IApplicationDbContext db) : IRequestHandler<ListAuditEntriesQuery, PagedResult<AuditEntryDto>>
{
    public Task<PagedResult<AuditEntryDto>> Handle(ListAuditEntriesQuery request, CancellationToken cancellationToken)
    {
        var query = db.AuditEntries.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(request.EntityName))
        {
            query = query.Where(a => a.EntityName == request.EntityName);
        }

        if (!string.IsNullOrWhiteSpace(request.EntityId))
        {
            query = query.Where(a => a.EntityId == request.EntityId);
        }

        return query
            .OrderByDescending(a => a.Id)
            .Select(a => new AuditEntryDto(a.Id, a.EntityName, a.EntityId, a.Action, a.Changes, a.UserName, a.Timestamp, a.CorrelationId))
            .ToPagedResultAsync(request.Page, request.PageSize, cancellationToken);
    }
}
