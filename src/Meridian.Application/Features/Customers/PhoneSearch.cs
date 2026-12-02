namespace Meridian.Application.Features.Customers;

/// <summary>
/// Phone matching for customer search. Stored phones and search terms are compared as digits only, so
/// "(512) 555-0141", "5125550141" and "555-0141" all find the same customer. The stored value is normalised
/// inside the query (portable REPLACE on SQL Server and SQLite) rather than persisted; see FEAT-01 spec.md.
/// </summary>
public static class PhoneSearch
{
    /// <summary>Fewer digits than this are not treated as a phone search (avoids "CUS-1" matching every phone).</summary>
    public const int MinimumDigits = 4;

    public static string Digits(string? value) =>
        string.IsNullOrEmpty(value) ? string.Empty : new string([.. value.Where(char.IsAsciiDigit)]);

    public static bool IsPhoneTerm(string digits) => digits.Length >= MinimumDigits;
}
