namespace Meridian.Domain.Common;

/// <summary>
/// Thrown when a domain invariant or insurance business rule is violated.
/// Surfaced to API clients as HTTP 422 with the <see cref="Code"/> in the problem details.
/// </summary>
public sealed class BusinessRuleException : Exception
{
    public BusinessRuleException(string code, string message) : base(message) => Code = code;

    public BusinessRuleException() : this("business_rule", "A business rule was violated.") { }

    public BusinessRuleException(string message) : this("business_rule", message) { }

    public BusinessRuleException(string message, Exception innerException) : base(message, innerException) => Code = "business_rule";

    public string Code { get; }
}
