namespace Meridian.Domain.Common;

internal static class Guard
{
    public static string NotBlank(string? value, string field) =>
        string.IsNullOrWhiteSpace(value)
            ? throw new BusinessRuleException("required", $"{field} is required.")
            : value.Trim();

    public static decimal Positive(decimal value, string field) =>
        value <= 0 ? throw new BusinessRuleException("must_be_positive", $"{field} must be greater than zero.") : value;

    public static decimal NotNegative(decimal value, string field) =>
        value < 0 ? throw new BusinessRuleException("must_not_be_negative", $"{field} cannot be negative.") : value;
}
