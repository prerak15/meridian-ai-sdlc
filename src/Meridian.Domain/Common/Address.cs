namespace Meridian.Domain.Common;

/// <summary>Postal address value object (US-centric for this sample).</summary>
public sealed record Address
{
    public Address(string line1, string? line2, string city, string state, string postalCode, string country = "US")
    {
        Line1 = Guard.NotBlank(line1, "Address line 1");
        Line2 = string.IsNullOrWhiteSpace(line2) ? null : line2.Trim();
        City = Guard.NotBlank(city, "City");
        State = Guard.NotBlank(state, "State").ToUpperInvariant();
        PostalCode = Guard.NotBlank(postalCode, "Postal code");
        Country = Guard.NotBlank(country, "Country").ToUpperInvariant();
    }

    public string Line1 { get; private set; }
    public string? Line2 { get; private set; }
    public string City { get; private set; }
    public string State { get; private set; }
    public string PostalCode { get; private set; }
    public string Country { get; private set; }

    public override string ToString() =>
        string.Join(", ", new[] { Line1, Line2, City, $"{State} {PostalCode}", Country }.Where(p => !string.IsNullOrWhiteSpace(p)));
}
