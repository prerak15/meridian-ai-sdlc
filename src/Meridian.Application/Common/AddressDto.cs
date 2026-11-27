using Meridian.Domain.Common;

namespace Meridian.Application.Common;

public sealed record AddressDto(string Line1, string? Line2, string City, string State, string PostalCode, string Country = "US")
{
    public static AddressDto From(Address a) => new(a.Line1, a.Line2, a.City, a.State, a.PostalCode, a.Country);

    public Address ToDomain() => new(Line1, Line2, City, State, PostalCode, Country);
}
