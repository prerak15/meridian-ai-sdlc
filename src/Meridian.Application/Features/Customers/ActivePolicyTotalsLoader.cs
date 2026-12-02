using Meridian.Application.Abstractions;
using Meridian.Domain.Common;
using Meridian.Domain.Policies;
using Microsoft.EntityFrameworkCore;

namespace Meridian.Application.Features.Customers;

internal static class ActivePolicyTotalsLoader
{
    /// <summary>
    /// Active policy count and total premium per customer. Premiums are projected and summed in memory
    /// so the query is portable to SQLite (no SQL SUM over decimal).
    /// </summary>
    public static async Task<Dictionary<Guid, ActivePolicyTotals>> LoadAsync(
        IApplicationDbContext db, IReadOnlyCollection<Guid> customerIds, CancellationToken cancellationToken)
    {
        if (customerIds.Count == 0)
        {
            return [];
        }

        var rows = await db.Policies.AsNoTracking()
            .Where(p => p.Status == PolicyStatus.Active && customerIds.Contains(p.CustomerId))
            .Select(p => new { p.CustomerId, p.TotalPremium })
            .ToListAsync(cancellationToken);

        return rows
            .GroupBy(r => r.CustomerId)
            .ToDictionary(g => g.Key, g => new ActivePolicyTotals(g.Count(), Money.Round(g.Sum(r => r.TotalPremium))));
    }
}
