using Meridian.Domain.Common;

namespace Meridian.Domain.Policies;

public sealed class Coverage : Entity
{
    private Coverage() { } // EF Core

    public Coverage(CoverageType type, decimal limit, decimal deductible, decimal premium)
    {
        Type = type;
        Limit = Guard.Positive(limit, "Coverage limit");
        Deductible = Guard.NotNegative(deductible, "Deductible");
        Premium = Money.Round(Guard.NotNegative(premium, "Coverage premium"));

        if (deductible >= limit)
        {
            throw new BusinessRuleException("deductible_exceeds_limit", $"Deductible for {type} must be lower than its limit.");
        }
    }

    public Guid PolicyId { get; private set; }
    public CoverageType Type { get; private set; }
    public decimal Limit { get; private set; }
    public decimal Deductible { get; private set; }
    public decimal Premium { get; private set; }
}
