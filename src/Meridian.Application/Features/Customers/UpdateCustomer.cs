using FluentValidation;
using Meridian.Application.Abstractions;
using Meridian.Application.Common;
using Meridian.Domain.Common;
using Microsoft.EntityFrameworkCore;

namespace Meridian.Application.Features.Customers;

public sealed record UpdateCustomerCommand(
    Guid Id,
    string FirstName,
    string LastName,
    string Email,
    string? Phone,
    DateOnly DateOfBirth,
    AddressDto Address,
    Guid ConcurrencyStamp) : IRequest<CustomerDto>, ICustomerInput;

public sealed class UpdateCustomerValidator : AbstractValidator<UpdateCustomerCommand>
{
    public UpdateCustomerValidator(TimeProvider clock)
    {
        RuleFor(c => c.Id).NotEmpty();
        RuleFor(c => c.ConcurrencyStamp).NotEmpty();
        CustomerInputRules.Apply(this, clock);
    }
}

internal sealed class UpdateCustomerHandler(IApplicationDbContext db, TimeProvider clock)
    : IRequestHandler<UpdateCustomerCommand, CustomerDto>
{
    public async Task<CustomerDto> Handle(UpdateCustomerCommand request, CancellationToken cancellationToken)
    {
        var customer = await db.Customers.FirstOrDefaultAsync(c => c.Id == request.Id, cancellationToken)
            ?? throw new NotFoundException("Customer", request.Id);

        if (customer.ConcurrencyStamp != request.ConcurrencyStamp)
        {
            throw new BusinessRuleException("stale_data", "This customer was modified by someone else. Reload and try again.");
        }

        var email = request.Email.Trim().ToLowerInvariant();
        if (await db.Customers.AnyAsync(c => c.Email == email && c.Id != request.Id, cancellationToken))
        {
            throw new BusinessRuleException("duplicate_email", $"A customer with email '{email}' already exists.");
        }

        customer.UpdateDetails(
            request.FirstName, request.LastName, email, request.Phone, request.DateOfBirth,
            request.Address.ToDomain(), DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime));

        await db.SaveChangesAsync(cancellationToken);
        var totals = await ActivePolicyTotalsLoader.LoadAsync(db, [customer.Id], cancellationToken);
        return CustomerDto.From(customer, totals.GetValueOrDefault(customer.Id, ActivePolicyTotals.None));
    }
}
