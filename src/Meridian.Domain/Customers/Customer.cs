using Meridian.Domain.Common;

namespace Meridian.Domain.Customers;

/// <summary>A policyholder (individual) known to Meridian Mutual.</summary>
public sealed class Customer : AuditableEntity
{
    public const int MinimumAgeYears = 18;

    private Customer() { } // EF Core

    public Customer(
        string customerNumber,
        string firstName,
        string lastName,
        string email,
        string? phone,
        DateOnly dateOfBirth,
        Address address,
        DateOnly today)
    {
        CustomerNumber = Guard.NotBlank(customerNumber, "Customer number");
        SetDetails(firstName, lastName, email, phone, dateOfBirth, address, today);
    }

    public string CustomerNumber { get; private set; } = string.Empty;
    public string FirstName { get; private set; } = string.Empty;
    public string LastName { get; private set; } = string.Empty;
    public string Email { get; private set; } = string.Empty;
    public string? Phone { get; private set; }
    public DateOnly DateOfBirth { get; private set; }
    public Address Address { get; private set; } = null!;

    public string FullName => $"{FirstName} {LastName}";

    public int AgeOn(DateOnly date)
    {
        var age = date.Year - DateOfBirth.Year;
        if (DateOfBirth > date.AddYears(-age))
        {
            age--;
        }

        return age;
    }

    public void UpdateDetails(string firstName, string lastName, string email, string? phone, DateOnly dateOfBirth, Address address, DateOnly today) =>
        SetDetails(firstName, lastName, email, phone, dateOfBirth, address, today);

    private void SetDetails(string firstName, string lastName, string email, string? phone, DateOnly dateOfBirth, Address address, DateOnly today)
    {
        FirstName = Guard.NotBlank(firstName, "First name");
        LastName = Guard.NotBlank(lastName, "Last name");
        Email = Guard.NotBlank(email, "Email").ToLowerInvariant();
        Phone = string.IsNullOrWhiteSpace(phone) ? null : phone.Trim();
        DateOfBirth = dateOfBirth;
        Address = address ?? throw new BusinessRuleException("required", "Address is required.");

        if (AgeOn(today) < MinimumAgeYears)
        {
            throw new BusinessRuleException("customer_underage", $"Policyholders must be at least {MinimumAgeYears} years old.");
        }
    }
}
