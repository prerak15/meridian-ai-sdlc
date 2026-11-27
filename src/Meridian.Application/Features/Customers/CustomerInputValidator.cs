using FluentValidation;
using Meridian.Application.Common;

namespace Meridian.Application.Features.Customers;

internal static class CustomerInputRules
{
    public static void Apply<T>(AbstractValidator<T> v, TimeProvider clock)
        where T : ICustomerInput
    {
        v.RuleFor(c => c.FirstName).NotEmpty().MaximumLength(100);
        v.RuleFor(c => c.LastName).NotEmpty().MaximumLength(100);
        v.RuleFor(c => c.Email).NotEmpty().EmailAddress().MaximumLength(256);
        v.RuleFor(c => c.Phone).MaximumLength(30).Matches(@"^[0-9+()\-\s.]*$").WithMessage("Phone contains invalid characters.");
        v.RuleFor(c => c.DateOfBirth)
            .Must(dob => dob <= DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime).AddYears(-18))
            .WithMessage("Policyholder must be at least 18 years old.")
            .Must(dob => dob.Year >= 1900).WithMessage("Date of birth is not valid.");
        v.RuleFor(c => c.Address).NotNull().SetValidator(new AddressDtoValidator());
    }
}
