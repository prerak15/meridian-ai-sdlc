namespace Meridian.Domain.Common;

/// <summary>Base type for all aggregate roots and child entities.</summary>
public abstract class Entity
{
    public Guid Id { get; protected set; } = Guid.CreateVersion7();
}

/// <summary>
/// Entity whose creation/modification metadata is stamped automatically by the persistence layer
/// and whose changes are written to the audit trail.
/// </summary>
public abstract class AuditableEntity : Entity
{
    public DateTimeOffset CreatedAt { get; set; }
    public string CreatedBy { get; set; } = string.Empty;
    public DateTimeOffset? ModifiedAt { get; set; }
    public string? ModifiedBy { get; set; }

    /// <summary>Optimistic concurrency token (provider-agnostic; regenerated on every save).</summary>
    public Guid ConcurrencyStamp { get; set; } = Guid.NewGuid();
}
