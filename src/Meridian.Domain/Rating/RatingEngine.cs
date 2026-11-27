using Meridian.Domain.Common;
using Meridian.Domain.Policies;

namespace Meridian.Domain.Rating;

/// <summary>Dispatches a rating request to the calculator registered for its product line.</summary>
public sealed class RatingEngine(IEnumerable<IPremiumCalculator> calculators)
{
    private readonly Dictionary<ProductLine, IPremiumCalculator> _calculators = calculators.ToDictionary(c => c.ProductLine);

    public PremiumBreakdown Rate(RatingRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);

        if (!_calculators.TryGetValue(request.ProductLine, out var calculator))
        {
            throw new BusinessRuleException("product_not_rated", $"No rating calculator registered for {request.ProductLine}.");
        }

        foreach (var coverage in request.Coverages)
        {
            if (!ProductCatalog.IsAllowed(request.ProductLine, coverage.Type))
            {
                throw new BusinessRuleException("coverage_not_offered", $"{coverage.Type} is not offered for {request.ProductLine}.");
            }
        }

        return calculator.Calculate(request);
    }
}
