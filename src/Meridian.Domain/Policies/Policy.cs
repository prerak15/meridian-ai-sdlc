using Meridian.Domain.Common;
using Meridian.Domain.Customers;
using Meridian.Domain.Rating;

namespace Meridian.Domain.Policies;

/// <summary>
/// Policy aggregate root. Lifecycle: Quoted → Active → (Cancelled | Expired).
/// All state transitions go through methods on this class so business rules are enforced in one place.
/// </summary>
public sealed class Policy : AuditableEntity
{
    public const int QuoteValidityDays = 30;
    public const int MaxDaysEffectiveInFuture = 60;

    private readonly List<Coverage> _coverages = [];

    private Policy() { } // EF Core

    public string PolicyNumber { get; private set; } = string.Empty;
    public Guid CustomerId { get; private set; }
    public Customer? Customer { get; private set; }
    public ProductLine ProductLine { get; private set; }
    public PolicyStatus Status { get; private set; }
    public DateOnly EffectiveDate { get; private set; }
    public DateOnly ExpirationDate { get; private set; }
    public int TermMonths { get; private set; }

    /// <summary>Written premium for the term, before fees and taxes.</summary>
    public decimal Premium { get; private set; }
    public decimal Fees { get; private set; }
    public decimal Taxes { get; private set; }
    public decimal TotalPremium { get; private set; }

    public DateTimeOffset QuotedAt { get; private set; }
    public DateTimeOffset? IssuedAt { get; private set; }
    public DateOnly? CancellationDate { get; private set; }
    public CancellationReason? CancellationReason { get; private set; }
    public decimal? RefundAmount { get; private set; }

    public InsuredVehicle? Vehicle { get; private set; }
    public InsuredProperty? Property { get; private set; }

    public IReadOnlyCollection<Coverage> Coverages => _coverages.AsReadOnly();

    public static Policy CreateQuote(
        string policyNumber,
        Customer customer,
        ProductLine productLine,
        DateOnly effectiveDate,
        int termMonths,
        PremiumBreakdown premium,
        InsuredVehicle? vehicle,
        InsuredProperty? property,
        DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(customer);
        ArgumentNullException.ThrowIfNull(premium);

        var today = DateOnly.FromDateTime(now.UtcDateTime);
        if (effectiveDate < today)
        {
            throw new BusinessRuleException("effective_date_in_past", "Effective date cannot be in the past.");
        }

        if (effectiveDate > today.AddDays(MaxDaysEffectiveInFuture))
        {
            throw new BusinessRuleException("effective_date_too_far", $"Effective date cannot be more than {MaxDaysEffectiveInFuture} days in the future.");
        }

        if (!ProductCatalog.AllowedTermMonths.Contains(termMonths))
        {
            throw new BusinessRuleException("invalid_term", $"Term must be one of: {string.Join(", ", ProductCatalog.AllowedTermMonths)} months.");
        }

        switch (productLine)
        {
            case ProductLine.Auto when vehicle is null:
                throw new BusinessRuleException("vehicle_required", "Auto policies require vehicle details.");
            case ProductLine.Homeowners when property is null:
                throw new BusinessRuleException("property_required", "Homeowners policies require property details.");
        }

        var coverages = premium.Coverages.Select(c => new Coverage(c.Type, c.Limit, c.Deductible, c.Premium)).ToList();
        ValidateCoverages(productLine, coverages);

        var policy = new Policy
        {
            PolicyNumber = Guard.NotBlank(policyNumber, "Policy number"),
            CustomerId = customer.Id,
            Customer = customer,
            ProductLine = productLine,
            Status = PolicyStatus.Quoted,
            EffectiveDate = effectiveDate,
            ExpirationDate = effectiveDate.AddMonths(termMonths),
            TermMonths = termMonths,
            Premium = premium.Premium,
            Fees = premium.Fees,
            Taxes = premium.Taxes,
            TotalPremium = premium.Total,
            QuotedAt = now,
            Vehicle = productLine == ProductLine.Auto ? vehicle : null,
            Property = productLine == ProductLine.Homeowners ? property : null,
        };
        policy._coverages.AddRange(coverages);
        return policy;
    }

    public bool IsQuoteExpired(DateTimeOffset now) =>
        Status == PolicyStatus.Quoted && now > QuotedAt.AddDays(QuoteValidityDays);

    /// <summary>Binds the quote and puts the policy in force.</summary>
    public void Issue(DateTimeOffset now)
    {
        if (Status != PolicyStatus.Quoted)
        {
            throw new BusinessRuleException("invalid_status_transition", $"Only quoted policies can be issued (current status: {Status}).");
        }

        if (IsQuoteExpired(now))
        {
            throw new BusinessRuleException("quote_expired", $"Quote expired after {QuoteValidityDays} days. Please re-quote.");
        }

        if (EffectiveDate < DateOnly.FromDateTime(now.UtcDateTime))
        {
            throw new BusinessRuleException("effective_date_in_past", "Cannot issue a policy whose effective date has passed. Please re-quote.");
        }

        Status = PolicyStatus.Active;
        IssuedAt = now;
    }

    /// <summary>Cancels an in-force policy and calculates a pro-rata return premium.</summary>
    public void Cancel(DateOnly cancellationDate, CancellationReason reason)
    {
        if (Status != PolicyStatus.Active)
        {
            throw new BusinessRuleException("invalid_status_transition", $"Only active policies can be cancelled (current status: {Status}).");
        }

        if (cancellationDate < EffectiveDate || cancellationDate >= ExpirationDate)
        {
            throw new BusinessRuleException("cancellation_date_out_of_term", "Cancellation date must fall within the policy term.");
        }

        var termDays = ExpirationDate.DayNumber - EffectiveDate.DayNumber;
        var unusedDays = ExpirationDate.DayNumber - cancellationDate.DayNumber;

        // Pro-rata return of written premium; fees and taxes are fully earned.
        RefundAmount = Money.Round(Premium * unusedDays / termDays);
        CancellationDate = cancellationDate;
        CancellationReason = reason;
        Status = PolicyStatus.Cancelled;
    }

    /// <summary>Marks an active policy as expired once its term has ended.</summary>
    public void Expire(DateOnly today)
    {
        if (Status != PolicyStatus.Active || today < ExpirationDate)
        {
            throw new BusinessRuleException("invalid_status_transition", "Only active policies past their expiration date can be expired.");
        }

        Status = PolicyStatus.Expired;
    }

    /// <summary>True if the policy provided cover on the given date (used for claims validation).</summary>
    public bool IsInForceOn(DateOnly date) => Status switch
    {
        PolicyStatus.Active or PolicyStatus.Expired => date >= EffectiveDate && date < ExpirationDate,
        PolicyStatus.Cancelled => date >= EffectiveDate && date < CancellationDate,
        _ => false,
    };

    public Coverage? GetCoverage(CoverageType type) => _coverages.FirstOrDefault(c => c.Type == type);

    private static void ValidateCoverages(ProductLine line, List<Coverage> coverages)
    {
        if (coverages.Count == 0)
        {
            throw new BusinessRuleException("coverages_required", "At least one coverage is required.");
        }

        var invalid = coverages.Where(c => !ProductCatalog.IsAllowed(line, c.Type)).Select(c => c.Type).ToList();
        if (invalid.Count > 0)
        {
            throw new BusinessRuleException("coverage_not_offered", $"Coverage(s) not offered for {line}: {string.Join(", ", invalid)}.");
        }

        var duplicates = coverages.GroupBy(c => c.Type).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
        if (duplicates.Count > 0)
        {
            throw new BusinessRuleException("duplicate_coverage", $"Duplicate coverage(s): {string.Join(", ", duplicates)}.");
        }

        var missing = ProductCatalog.MandatoryCoverages(line).Except(coverages.Select(c => c.Type)).ToList();
        if (missing.Count > 0)
        {
            throw new BusinessRuleException("mandatory_coverage_missing", $"Mandatory coverage(s) missing for {line}: {string.Join(", ", missing)}.");
        }
    }
}
