using System.Globalization;
using Meridian.Domain.Common;
using Meridian.Domain.Policies;

namespace Meridian.Domain.Claims;

/// <summary>
/// Claim aggregate root. Workflow:
/// Submitted → UnderReview → (Approved → Paid | Denied) → Closed.
/// </summary>
public sealed class Claim : AuditableEntity
{
    /// <summary>Settlements above this amount require a Claims Manager.</summary>
    public const decimal AdjusterAuthorityLimit = 25_000m;

    public const int ReserveReasonMaxLength = 1000;

    private const string ReleasedOnPaymentReason = "Reserve released: claim paid.";
    private const string ReleasedOnDenialReason = "Reserve released: claim denied.";

    private static readonly ClaimStatus[] ReservableStatuses = [ClaimStatus.Submitted, ClaimStatus.UnderReview, ClaimStatus.Approved];

    private readonly List<ClaimNote> _notes = [];
    private readonly List<ClaimReserve> _reserves = [];

    private Claim() { } // EF Core

    public string ClaimNumber { get; private set; } = string.Empty;
    public Guid PolicyId { get; private set; }
    public Policy? Policy { get; private set; }
    public CoverageType CoverageType { get; private set; }
    public LossType LossType { get; private set; }
    public DateOnly LossDate { get; private set; }
    public DateTimeOffset ReportedAt { get; private set; }
    public string Description { get; private set; } = string.Empty;
    public decimal ClaimedAmount { get; private set; }

    /// <summary>Coverage limit and deductible snapshotted at first notice of loss.</summary>
    public decimal CoverageLimit { get; private set; }
    public decimal Deductible { get; private set; }

    public ClaimStatus Status { get; private set; }
    public string? AssignedAdjuster { get; private set; }
    public decimal? ApprovedAmount { get; private set; }
    public decimal? PaidAmount { get; private set; }
    public DateTimeOffset? PaidAt { get; private set; }
    public string? DenialReason { get; private set; }
    public DateTimeOffset? ClosedAt { get; private set; }

    /// <summary>The newest reserve amount; null when no reserve has ever been set.</summary>
    public decimal? CurrentReserve { get; private set; }

    public IReadOnlyCollection<ClaimNote> Notes => _notes.AsReadOnly();

    /// <summary>Reserve history, oldest first. Entries are only ever appended.</summary>
    public IReadOnlyCollection<ClaimReserve> Reserves => _reserves.AsReadOnly();

    /// <summary>First Notice of Loss (FNOL).</summary>
    public static Claim Report(
        string claimNumber,
        Policy policy,
        CoverageType coverageType,
        LossType lossType,
        DateOnly lossDate,
        string description,
        decimal claimedAmount,
        DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(policy);

        if (lossDate > DateOnly.FromDateTime(now.UtcDateTime))
        {
            throw new BusinessRuleException("loss_date_in_future", "Loss date cannot be in the future.");
        }

        if (!policy.IsInForceOn(lossDate))
        {
            throw new BusinessRuleException("policy_not_in_force", $"Policy {policy.PolicyNumber} was not in force on {lossDate:yyyy-MM-dd}.");
        }

        var coverage = policy.GetCoverage(coverageType)
            ?? throw new BusinessRuleException("coverage_not_on_policy", $"Policy {policy.PolicyNumber} does not include {coverageType} coverage.");

        return new Claim
        {
            ClaimNumber = Guard.NotBlank(claimNumber, "Claim number"),
            PolicyId = policy.Id,
            Policy = policy,
            CoverageType = coverageType,
            LossType = lossType,
            LossDate = lossDate,
            ReportedAt = now,
            Description = Guard.NotBlank(description, "Description"),
            ClaimedAmount = Money.Round(Guard.Positive(claimedAmount, "Claimed amount")),
            CoverageLimit = coverage.Limit,
            Deductible = coverage.Deductible,
            Status = ClaimStatus.Submitted,
        };
    }

    public void AssignTo(string adjuster)
    {
        EnsureStatus("assign", ClaimStatus.Submitted, ClaimStatus.UnderReview);
        AssignedAdjuster = Guard.NotBlank(adjuster, "Adjuster");
        Status = ClaimStatus.UnderReview;
    }

    /// <summary>
    /// Approves a settlement. The payable amount is the assessed loss less the deductible, capped at the coverage limit.
    /// </summary>
    /// <returns>The net settlement amount.</returns>
    public decimal Approve(decimal assessedLoss, bool hasManagerAuthority)
    {
        EnsureStatus("approve", ClaimStatus.UnderReview);
        Guard.Positive(assessedLoss, "Assessed loss");

        var settlement = Money.Round(Math.Min(Math.Max(assessedLoss - Deductible, 0m), CoverageLimit));
        if (settlement <= 0)
        {
            throw new BusinessRuleException("below_deductible", $"Assessed loss does not exceed the {Deductible:C} deductible; deny the claim instead.");
        }

        if (settlement > AdjusterAuthorityLimit && !hasManagerAuthority)
        {
            throw new BusinessRuleException(
                "exceeds_authority",
                $"Settlements above {AdjusterAuthorityLimit:C0} require Claims Manager approval.");
        }

        ApprovedAmount = settlement;
        Status = ClaimStatus.Approved;
        return settlement;
    }

    public void Deny(string reason, string actor, DateTimeOffset now)
    {
        EnsureStatus("deny", ClaimStatus.UnderReview);
        DenialReason = Guard.NotBlank(reason, "Denial reason");
        Status = ClaimStatus.Denied;
        ReleaseReserve(ReserveChangeKind.ReleasedOnDenial, ReleasedOnDenialReason, actor, now);
    }

    public void RecordPayment(DateTimeOffset now, string actor)
    {
        EnsureStatus("pay", ClaimStatus.Approved);
        PaidAmount = ApprovedAmount;
        PaidAt = now;
        Status = ClaimStatus.Paid;
        ReleaseReserve(ReserveChangeKind.ReleasedOnPayment, ReleasedOnPaymentReason, actor, now);
    }

    public void Close(DateTimeOffset now)
    {
        EnsureStatus("close", ClaimStatus.Paid, ClaimStatus.Denied);
        ClosedAt = now;
        Status = ClaimStatus.Closed;
    }

    public ClaimNote AddNote(string text, string author, DateTimeOffset now)
    {
        if (Status == ClaimStatus.Closed)
        {
            throw new BusinessRuleException("claim_closed", "Notes cannot be added to a closed claim.");
        }

        var note = new ClaimNote(text, author, now);
        _notes.Add(note);
        return note;
    }

    /// <summary>
    /// Sets the claim's reserve: the estimate of what will still be paid on it. Allowed while the claim is open,
    /// from $0.00 up to and including the coverage limit.
    /// </summary>
    public ClaimReserve SetReserve(decimal amount, string reason, string setBy, DateTimeOffset now)
    {
        if (!ReservableStatuses.Contains(Status))
        {
            throw new BusinessRuleException(
                "reserve_not_allowed",
                "A reserve can only be set on a claim that is submitted, under review or approved.");
        }

        var rounded = Money.Round(Guard.NotNegative(amount, "Reserve"));
        if (rounded > CoverageLimit)
        {
            throw new BusinessRuleException(
                "reserve_exceeds_limit",
                string.Create(CultureInfo.GetCultureInfo("en-US"), $"A reserve cannot be more than the claim's coverage limit of {CoverageLimit:C}."));
        }

        var entry = new ClaimReserve(rounded, reason, ReserveChangeKind.Manual, setBy, now);
        _reserves.Add(entry);
        CurrentReserve = rounded;
        return entry;
    }

    /// <summary>Releases a positive reserve to $0.00 when the claim is settled (paid or denied).</summary>
    private void ReleaseReserve(ReserveChangeKind kind, string reason, string actor, DateTimeOffset now)
    {
        if (CurrentReserve is not > 0m)
        {
            return;
        }

        _reserves.Add(new ClaimReserve(0m, reason, kind, actor, now));
        CurrentReserve = 0m;
    }

    private void EnsureStatus(string action, params ClaimStatus[] allowed)
    {
        if (!allowed.Contains(Status))
        {
            throw new BusinessRuleException(
                "invalid_status_transition",
                $"Cannot {action} a claim in status {Status}. Allowed: {string.Join(", ", allowed)}.");
        }
    }
}
