using FluentValidation;
using Meridian.Application.Abstractions;
using Meridian.Application.Common;
using Meridian.Domain.Common;
using Meridian.Domain.Customers;
using Microsoft.EntityFrameworkCore;

namespace Meridian.Application.Features.Customers;

public sealed record CreateCustomerCommand(
    string FirstName,
    string LastName,
    string Email,
    string? Phone,
    DateOnly DateOfBirth,
    AddressDto Address) : IRequest<CustomerDto>, ICustomerInput;

public sealed class CreateCustomerValidator : AbstractValidator<CreateCustomerCommand>
{
    public CreateCustomerValidator(TimeProvider clock) => CustomerInputRules.Apply(this, clock);
}

internal sealed class CreateCustomerHandler(IApplicationDbContext db, IDocumentNumberGenerator numbers, TimeProvider clock)
    : IRequestHandler<CreateCustomerCommand, CustomerDto>
{
    public async Task<CustomerDto> Handle(CreateCustomerCommand request, CancellationToken cancellationToken)
    {
        var email = request.Email.Trim().ToLowerInvariant();
        if (await db.Customers.AnyAsync(c => c.Email == email, cancellationToken))
        {
            throw new BusinessRuleException("duplicate_email", $"A customer with email '{email}' already exists.");
        }

        var number = await numbers.NextAsync("CUS", cancellationToken);
        var customer = new Customer(
            number, request.FirstName, request.LastName, email, request.Phone, request.DateOfBirth,
            request.Address.ToDomain(), DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime));

        db.Customers.Add(customer);
        await db.SaveChangesAsync(cancellationToken);
        return CustomerDto.From(customer, ActivePolicyTotals.None); // a new customer has no policies
    }
}
