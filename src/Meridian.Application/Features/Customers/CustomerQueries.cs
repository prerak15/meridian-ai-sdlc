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
        var totals = await ActivePolicyTotalsLoader.LoadAsync(db, [customer.Id], cancellationToken);
        return CustomerDto.From(customer, totals.GetValueOrDefault(customer.Id, ActivePolicyTotals.None));
    }
}

public sealed record ListCustomersQuery(string? Search, int Page = 1, int PageSize = 20) : IRequest<PagedResult<CustomerSummaryDto>>;

internal sealed class ListCustomersHandler(IApplicationDbContext db) : IRequestHandler<ListCustomersQuery, PagedResult<CustomerSummaryDto>>
{
    public async Task<PagedResult<CustomerSummaryDto>> Handle(ListCustomersQuery request, CancellationToken cancellationToken)
    {
        var query = db.Customers.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim().ToLower();
            var digits = PhoneSearch.Digits(term);
            var searchPhone = PhoneSearch.IsPhoneTerm(digits);

            // Phone is normalised in the query with REPLACE, which translates on SQL Server and SQLite.
            // Removes the separators the customer validator allows (space, tab, - ( ) . +).
            query = query.Where(c =>
                c.FirstName.ToLower().Contains(term) ||
                c.LastName.ToLower().Contains(term) ||
                c.Email.Contains(term) ||
                c.CustomerNumber.ToLower().Contains(term) ||
                (searchPhone && c.Phone != null &&
                    c.Phone.Replace(" ", "").Replace("\t", "").Replace("-", "").Replace("(", "").Replace(")", "").Replace(".", "").Replace("+", "")
                        .Contains(digits)));
        }

        var page = await query
            .OrderBy(c => c.LastName).ThenBy(c => c.FirstName)
            .Select(c => new CustomerSummaryDto(
                c.Id, c.CustomerNumber, c.FirstName + " " + c.LastName, c.Email, c.Phone, c.Address.State,
                db.Policies.Count(p => p.CustomerId == c.Id), 0, 0m))
            .ToPagedResultAsync(request.Page, request.PageSize, cancellationToken);

        var totals = await ActivePolicyTotalsLoader.LoadAsync(db, [.. page.Items.Select(c => c.Id)], cancellationToken);
        return page with
        {
            Items = [.. page.Items.Select(c => totals.TryGetValue(c.Id, out var t)
                ? c with { ActivePolicyCount = t.Count, ActiveTotalPremium = t.TotalPremium }
                : c)],
        };
    }
}
