using Meridian.Application.Abstractions;
using Meridian.Application.Common;
using Meridian.Application.Features.Customers;
using Meridian.Application.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Meridian.Api.Controllers;

public sealed record UpdateCustomerRequest(
    string FirstName, string LastName, string Email, string? Phone, DateOnly DateOfBirth, AddressDto Address, Guid ConcurrencyStamp);

public sealed class CustomersController(IDispatcher dispatcher) : ApiControllerBase(dispatcher)
{
    [HttpGet]
    public async Task<ActionResult<PagedResult<CustomerSummaryDto>>> List(
        [FromQuery] string? search, [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken ct = default) =>
        Ok(await Dispatcher.Send(new ListCustomersQuery(search, page, pageSize), ct));

    [HttpGet("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<CustomerDto>> Get(Guid id, CancellationToken ct) =>
        Ok(await Dispatcher.Send(new GetCustomerQuery(id), ct));

    [HttpPost]
    [Authorize(Policy = Policies.ManageCustomers)]
    [ProducesResponseType(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<CustomerDto>> Create(CreateCustomerCommand command, CancellationToken ct)
    {
        var customer = await Dispatcher.Send(command, ct);
        return CreatedAtAction(nameof(Get), new { id = customer.Id, version = "1" }, customer);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = Policies.ManageCustomers)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<CustomerDto>> Update(Guid id, UpdateCustomerRequest request, CancellationToken ct) =>
        Ok(await Dispatcher.Send(
            new UpdateCustomerCommand(id, request.FirstName, request.LastName, request.Email, request.Phone, request.DateOfBirth, request.Address, request.ConcurrencyStamp),
            ct));
}
