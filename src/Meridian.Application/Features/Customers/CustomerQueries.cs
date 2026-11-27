using Meridian.Application.Abstractions;
using Meridian.Application.Common;
using Microsoft.EntityFrameworkCore;

namespace Meridian.Application.Features.Customers;

public sealed record GetCustomerQuery(Guid Id) : IRequest<CustomerDto>;

internal sealed class GetCustomerHandler(IApplicationDbContext db) : IRequestHandler<GetCustomerQuery, CustomerDto>
{
    public async Task<CustomerDto> Handle(GetCustomerQuery request, CancellationToken cancellationToken)
    {
        var customer = await db.Customers.AsNoTracking().FirstOrDefaultAsync(c => c.Id == request.Id, cancellationToken)
            ?? throw new NotFoundException("Customer", request.Id);
        return CustomerDto.From(customer);
    }
}

public sealed record ListCustomersQuery(string? Search, int Page = 1, int PageSize = 20) : IRequest<PagedResult<CustomerSummaryDto>>;

internal sealed class ListCustomersHandler(IApplicationDbContext db) : IRequestHandler<ListCustomersQuery, PagedResult<CustomerSummaryDto>>
{
    public Task<PagedResult<CustomerSummaryDto>> Handle(ListCustomersQuery request, CancellationToken cancellationToken)
    {
        var query = db.Customers.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim().ToLower();
            query = query.Where(c =>
                c.FirstName.ToLower().Contains(term) ||
                c.LastName.ToLower().Contains(term) ||
                c.Email.Contains(term) ||
                c.CustomerNumber.ToLower().Contains(term));
        }

        return query
            .OrderBy(c => c.LastName).ThenBy(c => c.FirstName)
            .Select(c => new CustomerSummaryDto(
                c.Id, c.CustomerNumber, c.FirstName + " " + c.LastName, c.Email, c.Phone, c.Address.State,
                db.Policies.Count(p => p.CustomerId == c.Id)))
            .ToPagedResultAsync(request.Page, request.PageSize, cancellationToken);
    }
}
