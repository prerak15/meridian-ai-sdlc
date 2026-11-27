namespace Meridian.Domain.Common;

public static class Money
{
    /// <summary>Insurance-standard rounding: 2 decimal places, midpoint away from zero.</summary>
    public static decimal Round(decimal amount) => Math.Round(amount, 2, MidpointRounding.AwayFromZero);
}
