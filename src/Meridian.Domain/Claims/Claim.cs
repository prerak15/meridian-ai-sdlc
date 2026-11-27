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

    private readonly List<ClaimNote> _notes = [];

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

    public IReadOnlyCollection<ClaimNote> Notes => _notes.AsReadOnly();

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

    public void Deny(string reason)
    {
        EnsureStatus("deny", ClaimStatus.UnderReview);
        DenialReason = Guard.NotBlank(reason, "Denial reason");
        Status = ClaimStatus.Denied;
    }

    public void RecordPayment(DateTimeOffset now)
    {
        EnsureStatus("pay", ClaimStatus.Approved);
        PaidAmount = ApprovedAmount;
        PaidAt = now;
        Status = ClaimStatus.Paid;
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
