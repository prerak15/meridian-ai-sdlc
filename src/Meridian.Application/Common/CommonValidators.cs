using FluentValidation;

namespace Meridian.Application.Common;

public sealed class AddressDtoValidator : AbstractValidator<AddressDto>
{
    public AddressDtoValidator()
    {
        RuleFor(a => a.Line1).NotEmpty().MaximumLength(200);
        RuleFor(a => a.Line2).MaximumLength(200);
        RuleFor(a => a.City).NotEmpty().MaximumLength(100);
        RuleFor(a => a.State).NotEmpty().Length(2).WithMessage("State must be a 2-letter code.");
        RuleFor(a => a.PostalCode).NotEmpty().Matches(@"^\d{5}(-\d{4})?$").WithMessage("Postal code must be a valid US ZIP code.");
        RuleFor(a => a.Country).NotEmpty().Length(2);
    }
}
