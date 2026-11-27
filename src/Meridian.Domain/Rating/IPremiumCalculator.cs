using Meridian.Domain.Policies;

namespace Meridian.Domain.Rating;

/// <summary>Strategy interface: one implementation per line of business.</summary>
public interface IPremiumCalculator
{
    ProductLine ProductLine { get; }

    PremiumBreakdown Calculate(RatingRequest request);
}
