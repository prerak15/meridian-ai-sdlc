using System.Diagnostics;
using System.Text.Json;
using Meridian.Application.Abstractions;
using Meridian.Domain.Auditing;
using Meridian.Domain.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace Meridian.Infrastructure.Persistence.Interceptors;

/// <summary>
/// Stamps created/modified metadata, rotates concurrency tokens and writes an <see cref="AuditEntry"/>
/// for every change to an <see cref="AuditableEntity"/> — in the same transaction as the change itself.
/// </summary>
internal sealed class AuditingInterceptor(ICurrentUser currentUser, TimeProvider clock) : SaveChangesInterceptor
{
    private static readonly JsonSerializerOptions JsonOptions = new() { WriteIndented = false };

    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        Apply(eventData.Context);
        return base.SavingChanges(eventData, result);
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        Apply(eventData.Context);
        return base.SavingChangesAsync(eventData, result, cancellationToken);
    }

    private void Apply(DbContext? context)
    {
        if (context is null)
        {
            return;
        }

        context.ChangeTracker.DetectChanges();
        var now = clock.GetUtcNow();
        var user = currentUser.IsAuthenticated ? currentUser.UserName : "system";
        var correlationId = Activity.Current?.TraceId.ToString();
        var audits = new List<AuditEntry>();

        foreach (var entry in context.ChangeTracker.Entries<AuditableEntity>().ToList())
        {
            // Treat changes to owned/child entities as a modification of the aggregate root.
            if (entry.State == EntityState.Unchanged && HasChangedOwnedEntities(entry))
            {
                entry.State = EntityState.Modified;
            }

            switch (entry.State)
            {
                case EntityState.Added:
                    entry.Entity.CreatedAt = now;
                    entry.Entity.CreatedBy = user;
                    audits.Add(CreateAudit(entry, "Created", user, now, correlationId));
                    break;
                case EntityState.Modified:
                    entry.Entity.ModifiedAt = now;
                    entry.Entity.ModifiedBy = user;
                    entry.Entity.ConcurrencyStamp = Guid.NewGuid();
                    audits.Add(CreateAudit(entry, "Updated", user, now, correlationId));
                    break;
                case EntityState.Deleted:
                    audits.Add(CreateAudit(entry, "Deleted", user, now, correlationId));
                    break;
            }
        }

        if (audits.Count > 0)
        {
            context.Set<AuditEntry>().AddRange(audits);
        }
    }

    private static bool HasChangedOwnedEntities(EntityEntry entry) =>
        entry.References.Any(r => r.TargetEntry is { } t && t.Metadata.IsOwned() && t.State is EntityState.Added or EntityState.Modified);

    private static AuditEntry CreateAudit(EntityEntry<AuditableEntity> entry, string action, string user, DateTimeOffset now, string? correlationId)
    {
        var changes = new Dictionary<string, object?>();
        foreach (var property in entry.Properties)
        {
            var name = property.Metadata.Name;
            if (name is nameof(AuditableEntity.ConcurrencyStamp) or nameof(AuditableEntity.ModifiedAt) or nameof(AuditableEntity.ModifiedBy))
            {
                continue;
            }

            switch (entry.State)
            {
                case EntityState.Added:
                    changes[name] = property.CurrentValue;
                    break;
                case EntityState.Modified when property.IsModified && !Equals(property.OriginalValue, property.CurrentValue):
                    changes[name] = new { old = property.OriginalValue, @new = property.CurrentValue };
                    break;
                case EntityState.Deleted:
                    changes[name] = property.OriginalValue;
                    break;
            }
        }

        return new AuditEntry(
            entry.Metadata.ClrType.Name,
            entry.Entity.Id.ToString(),
            action,
            changes.Count == 0 ? null : JsonSerializer.Serialize(changes, JsonOptions),
            user,
            now,
            correlationId);
    }
}
