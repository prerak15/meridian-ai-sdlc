using Meridian.Application.Abstractions;
using Meridian.Domain.Claims;
using Meridian.Domain.Common;
using Meridian.Domain.Policies;
using Microsoft.EntityFrameworkCore;

namespace Meridian.Application.Features.Dashboard;

public sealed record CountByKey(string Key, int Count);

public sealed record DashboardSummaryDto(
    int TotalCustomers,
    int ActivePolicies,
    int OpenQuotes,
    int OpenClaims,
    decimal GrossWrittenPremium,
    decimal PaidLosses,
    decimal LossRatio,
    decimal OutstandingReserves,
    IReadOnlyList<CountByKey> PoliciesByProductLine,
    IReadOnlyList<CountByKey> ClaimsByStatus);

public sealed record GetDashboardSummaryQuery : IRequest<DashboardSummaryDto>;

internal sealed class GetDashboardSummaryHandler(IApplicationDbContext db) : IRequestHandler<GetDashboardSummaryQuery, DashboardSummaryDto>
{
    private static readonly ClaimStatus[] OpenClaimStatuses = [ClaimStatus.Submitted, ClaimStatus.UnderReview, ClaimStatus.Approved];
    private static readonly PolicyStatus[] WrittenStatuses = [PolicyStatus.Active, PolicyStatus.Expired, PolicyStatus.Cancelled];

    public async Task<DashboardSummaryDto> Handle(GetDashboardSummaryQuery request, CancellationToken cancellationToken)
    {
        var customers = await db.Customers.CountAsync(cancellationToken);

        var policyCounts = await db.Policies
            .GroupBy(p => new { p.Status, p.ProductLine })
            .Select(g => new { g.Key.Status, g.Key.ProductLine, Count = g.Count() })
            .ToListAsync(cancellationToken);

        var claimCounts = await db.Claims
            .GroupBy(c => c.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(cancellationToken);

        // Premium/loss totals: project amounts then aggregate in memory so the query is
        // portable across SQL Server and SQLite (SQLite has no native decimal type).
        var writtenPremiums = await db.Policies
            .Where(p => WrittenStatuses.Contains(p.Status))
            .Select(p => p.Premium)
            .ToListAsync(cancellationToken);
        var paidLosses = await db.Claims
            .Where(c => c.PaidAmount != null)
            .Select(c => c.PaidAmount!.Value)
            .ToListAsync(cancellationToken);

        var openReserves = await db.Claims
            .Where(c => OpenClaimStatuses.Contains(c.Status) && c.CurrentReserve != null)
            .Select(c => c.CurrentReserve!.Value)
            .ToListAsync(cancellationToken);

        var gwp = writtenPremiums.Sum();
        var paid = paidLosses.Sum();

        return new DashboardSummaryDto(
            customers,
            policyCounts.Where(p => p.Status == PolicyStatus.Active).Sum(p => p.Count),
            policyCounts.Where(p => p.Status == PolicyStatus.Quoted).Sum(p => p.Count),
            claimCounts.Where(c => OpenClaimStatuses.Contains(c.Status)).Sum(c => c.Count),
            gwp,
            paid,
            gwp == 0 ? 0 : Math.Round(paid / gwp, 4),
            Money.Round(openReserves.Sum()),
            [.. policyCounts.GroupBy(p => p.ProductLine).Select(g => new CountByKey(g.Key.ToString(), g.Sum(x => x.Count))).OrderBy(c => c.Key)],
            [.. claimCounts.OrderBy(c => c.Status).Select(c => new CountByKey(c.Status.ToString(), c.Count))]);
    }
}
