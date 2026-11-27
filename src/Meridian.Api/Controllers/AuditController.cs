using Meridian.Application.Abstractions;
using Meridian.Application.Common;
using Meridian.Application.Features.Audit;
using Meridian.Application.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Meridian.Api.Controllers;

[Authorize(Policy = Policies.Administer)]
public sealed class AuditController(IDispatcher dispatcher) : ApiControllerBase(dispatcher)
{
    [HttpGet]
    public async Task<ActionResult<PagedResult<AuditEntryDto>>> List(
        [FromQuery] string? entityName, [FromQuery] string? entityId, [FromQuery] int page = 1, [FromQuery] int pageSize = 50, CancellationToken ct = default) =>
        Ok(await Dispatcher.Send(new ListAuditEntriesQuery(entityName, entityId, page, pageSize), ct));
}
