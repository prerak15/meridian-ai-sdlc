namespace Meridian.Domain.Auditing;

/// <summary>Immutable record of a change to an auditable entity (regulatory audit trail).</summary>
public sealed class AuditEntry
{
    private AuditEntry() { } // EF Core

    public AuditEntry(string entityName, string entityId, string action, string? changes, string userName, DateTimeOffset timestamp, string? correlationId)
    {
        EntityName = entityName;
        EntityId = entityId;
        Action = action;
        Changes = changes;
        UserName = userName;
        Timestamp = timestamp;
        CorrelationId = correlationId;
    }

    public long Id { get; private set; }
    public string EntityName { get; private set; } = string.Empty;
    public string EntityId { get; private set; } = string.Empty;
    public string Action { get; private set; } = string.Empty;

    /// <summary>JSON document of changed properties: { "Prop": { "old": ..., "new": ... } }.</summary>
    public string? Changes { get; private set; }
    public string UserName { get; private set; } = string.Empty;
    public DateTimeOffset Timestamp { get; private set; }
    public string? CorrelationId { get; private set; }
}
