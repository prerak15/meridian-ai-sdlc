using Meridian.Application.Abstractions;
using Meridian.Application.Common;
using Meridian.Application.Features.Policies;
using Meridian.Application.Security;
using Meridian.Domain.Policies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Meridian.Api.Controllers;

public sealed record CancelPolicyRequest(DateOnly CancellationDate, CancellationReason Reason);

public sealed class PoliciesController(IDispatcher dispatcher) : ApiControllerBase(dispatcher)
{
    [HttpGet]
    public async Task<ActionResult<PagedResult<PolicySummaryDto>>> List(
        [FromQuery] string? search,
        [FromQuery] PolicyStatus? status,
        [FromQuery] ProductLine? productLine,
        [FromQuery] Guid? customerId,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken ct = default) =>
        Ok(await Dispatcher.Send(new ListPoliciesQuery(search, status, productLine, customerId, page, pageSize), ct));

    [HttpGet("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<PolicyDto>> Get(Guid id, CancellationToken ct) =>
        Ok(await Dispatcher.Send(new GetPolicyQuery(id), ct));

    /// <summary>Rates a prospective policy without saving it.</summary>
    [HttpPost("quote-preview")]
    [Authorize(Policy = Policies.QuotePolicies)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<PremiumQuoteDto>> PreviewQuote(PreviewQuoteQuery query, CancellationToken ct) =>
        Ok(await Dispatcher.Send(query, ct));

    /// <summary>Creates a policy in Quoted status.</summary>
    [HttpPost]
    [Authorize(Policy = Policies.QuotePolicies)]
    [ProducesResponseType(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<PolicyDto>> CreateQuote(CreateQuoteCommand command, CancellationToken ct)
    {
        var policy = await Dispatcher.Send(command, ct);
        return CreatedAtAction(nameof(Get), new { id = policy.Id, version = "1" }, policy);
    }

    /// <summary>Binds a quote and puts the policy in force.</summary>
    [HttpPost("{id:guid}/issue")]
    [Authorize(Policy = Policies.Underwrite)]
    [ProducesResponseType(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<PolicyDto>> Issue(Guid id, CancellationToken ct) =>
        Ok(await Dispatcher.Send(new IssuePolicyCommand(id), ct));

    [HttpPost("{id:guid}/cancel")]
    [Authorize(Policy = Policies.Underwrite)]
    [ProducesResponseType(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<PolicyDto>> Cancel(Guid id, CancelPolicyRequest request, CancellationToken ct) =>
        Ok(await Dispatcher.Send(new CancelPolicyCommand(id, request.CancellationDate, request.Reason), ct));
}
