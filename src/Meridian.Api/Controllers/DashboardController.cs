using Meridian.Application.Abstractions;
using Meridian.Application.Features.Dashboard;
using Microsoft.AspNetCore.Mvc;

namespace Meridian.Api.Controllers;

public sealed class DashboardController(IDispatcher dispatcher) : ApiControllerBase(dispatcher)
{
    [HttpGet("summary")]
    public async Task<ActionResult<DashboardSummaryDto>> Summary(CancellationToken ct) =>
        Ok(await Dispatcher.Send(new GetDashboardSummaryQuery(), ct));
}
