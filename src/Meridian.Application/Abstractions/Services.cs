using Meridian.Domain.Auditing;
using Meridian.Domain.Claims;
using Meridian.Domain.Customers;
using Meridian.Domain.Policies;
using Microsoft.EntityFrameworkCore;

namespace Meridian.Application.Abstractions;

public interface IApplicationDbContext
{
    DbSet<Customer> Customers { get; }
    DbSet<Policy> Policies { get; }
    DbSet<Claim> Claims { get; }
    DbSet<AuditEntry> AuditEntries { get; }

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}

/// <summary>The authenticated caller.</summary>
public interface ICurrentUser
{
    string UserName { get; }
    bool IsAuthenticated { get; }
    bool IsInRole(string role);
}

/// <summary>Generates human-readable, gap-tolerant business identifiers.</summary>
public interface IDocumentNumberGenerator
{
    /// <summary>Returns e.g. "POL-AU-2026-000042" for prefix "POL-AU-2026".</summary>
    Task<string> NextAsync(string prefix, CancellationToken cancellationToken);
}
