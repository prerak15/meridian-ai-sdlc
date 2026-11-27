using Meridian.Application.Common;
using Meridian.Domain.Customers;

namespace Meridian.Application.Features.Customers;

public sealed record CustomerDto(
    Guid Id,
    string CustomerNumber,
    string FirstName,
    string LastName,
    string FullName,
    string Email,
    string? Phone,
    DateOnly DateOfBirth,
    AddressDto Address,
    DateTimeOffset CreatedAt,
    Guid ConcurrencyStamp)
{
    public static CustomerDto From(Customer c) => new(
        c.Id, c.CustomerNumber, c.FirstName, c.LastName, c.FullName, c.Email, c.Phone, c.DateOfBirth,
        AddressDto.From(c.Address), c.CreatedAt, c.ConcurrencyStamp);
}

public sealed record CustomerSummaryDto(Guid Id, string CustomerNumber, string FullName, string Email, string? Phone, string State, int PolicyCount);

/// <summary>Shared input shape for create/update.</summary>
public interface ICustomerInput
{
    string FirstName { get; }
    string LastName { get; }
    string Email { get; }
    string? Phone { get; }
    DateOnly DateOfBirth { get; }
    AddressDto Address { get; }
}
