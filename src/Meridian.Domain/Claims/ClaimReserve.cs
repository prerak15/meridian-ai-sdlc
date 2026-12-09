using Meridian.Domain.Common;

namespace Meridian.Domain.Claims;

/// <summary>
/// One entry in a claim's reserve history: the estimated amount still to be paid on the claim.
/// Entries are immutable once created; a new estimate is a new entry.
/// </summary>
public sealed class ClaimReserve : AuditableEntity
{
    private ClaimReserve() { } // EF Core

    internal ClaimReserve(decimal amount, string reason, ReserveChangeKind kind, string setBy, DateTimeOffset setAt)
    {
        Amount = amount;
        Reason = Guard.NotBlank(reason, "Reserve reason");
        Kind = kind;
        SetBy = Guard.NotBlank(setBy, "Set by");
        SetAt = setAt;
    }

    public Guid ClaimId { get; private set; }
    public decimal Amount { get; private set; }
    public string Reason { get; private set; } = string.Empty;
    public ReserveChangeKind Kind { get; private set; }
    public string SetBy { get; private set; } = string.Empty;
    public DateTimeOffset SetAt { get; private set; }
}
