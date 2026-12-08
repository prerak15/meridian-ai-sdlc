using Meridian.Application.Abstractions;
using Meridian.Application.Common;
using Meridian.Application.Features.Claims;
using Meridian.Application.Security;
using Meridian.Domain.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Meridian.Api.Controllers;

public sealed record AssignClaimRequest(string Adjuster);

public sealed record ApproveClaimRequest(decimal AssessedLoss, string? Note);

public sealed record DenyClaimRequest(string Reason);

public sealed record AddNoteRequest(string Text);

public sealed record SetReserveRequest(decimal Amount, string Reason);

public sealed class ClaimsController(IDispatcher dispatcher) : ApiControllerBase(dispatcher)
{
    [HttpGet]
    public async Task<ActionResult<PagedResult<ClaimSummaryDto>>> List(
        [FromQuery] string? search,
        [FromQuery] ClaimStatus? status,
        [FromQuery] Guid? policyId,
        [FromQuery] string? assignedAdjuster,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken ct = default) =>
        Ok(await Dispatcher.Send(new ListClaimsQuery(search, status, policyId, assignedAdjuster, page, pageSize), ct));

    [HttpGet("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ClaimDto>> Get(Guid id, CancellationToken ct) =>
        Ok(await Dispatcher.Send(new GetClaimQuery(id), ct));

    /// <summary>First Notice of Loss.</summary>
    [HttpPost]
    [Authorize(Policy = Policies.ReportClaims)]
    [ProducesResponseType(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<ClaimDto>> Report(ReportClaimCommand command, CancellationToken ct)
    {
        var claim = await Dispatcher.Send(command, ct);
        return CreatedAtAction(nameof(Get), new { id = claim.Id, version = "1" }, claim);
    }

    [HttpPost("{id:guid}/assign")]
    [Authorize(Policy = Policies.HandleClaims)]
    public async Task<ActionResult<ClaimDto>> Assign(Guid id, AssignClaimRequest request, CancellationToken ct) =>
        Ok(await Dispatcher.Send(new AssignClaimCommand(id, request.Adjuster), ct));

    [HttpPost("{id:guid}/approve")]
    [Authorize(Policy = Policies.HandleClaims)]
    [ProducesResponseType(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<ClaimDto>> Approve(Guid id, ApproveClaimRequest request, CancellationToken ct) =>
        Ok(await Dispatcher.Send(new ApproveClaimCommand(id, request.AssessedLoss, request.Note), ct));

    [HttpPost("{id:guid}/deny")]
    [Authorize(Policy = Policies.HandleClaims)]
    [ProducesResponseType(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<ClaimDto>> Deny(Guid id, DenyClaimRequest request, CancellationToken ct) =>
        Ok(await Dispatcher.Send(new DenyClaimCommand(id, request.Reason), ct));

    [HttpPost("{id:guid}/pay")]
    [Authorize(Policy = Policies.HandleClaims)]
    [ProducesResponseType(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<ClaimDto>> Pay(Guid id, CancellationToken ct) =>
        Ok(await Dispatcher.Send(new PayClaimCommand(id), ct));

    [HttpPost("{id:guid}/close")]
    [Authorize(Policy = Policies.HandleClaims)]
    [ProducesResponseType(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<ClaimDto>> Close(Guid id, CancellationToken ct) =>
        Ok(await Dispatcher.Send(new CloseClaimCommand(id), ct));

    /// <summary>Sets the claim's reserve (estimated amount still to be paid). Appends to the reserve history.</summary>
    [HttpPost("{id:guid}/reserves")]
    [Authorize(Policy = Policies.HandleClaims)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<ClaimDto>> SetReserve(Guid id, SetReserveRequest request, CancellationToken ct) =>
        Ok(await Dispatcher.Send(new SetClaimReserveCommand(id, request.Amount, request.Reason), ct));

    [HttpPost("{id:guid}/notes")]
    [Authorize(Policy = Policies.ReportClaims)]
    public async Task<ActionResult<ClaimNoteDto>> AddNote(Guid id, AddNoteRequest request, CancellationToken ct) =>
        Ok(await Dispatcher.Send(new AddClaimNoteCommand(id, request.Text), ct));
}
