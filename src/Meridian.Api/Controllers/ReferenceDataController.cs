using Meridian.Api.Security;
using Meridian.Application.Abstractions;
using Meridian.Application.Security;
using Meridian.Domain.Claims;
using Meridian.Domain.Policies;
using Microsoft.AspNetCore.Mvc;

namespace Meridian.Api.Controllers;

public sealed record ProductDefinitionDto(ProductLine ProductLine, IReadOnlyList<CoverageType> Coverages, IReadOnlyList<CoverageType> MandatoryCoverages);

public sealed record ReferenceDataDto(
    IReadOnlyList<ProductDefinitionDto> Products,
    IReadOnlyList<int> TermMonths,
    IReadOnlyList<LossType> LossTypes,
    IReadOnlyList<CancellationReason> CancellationReasons,
    IReadOnlyList<ConstructionType> ConstructionTypes,
    IReadOnlyList<string> Adjusters,
    decimal AdjusterAuthorityLimit);

/// <summary>Lookup data for UI drop-downs, served from the same source of truth as the business rules.</summary>
[Route("api/v{version:apiVersion}/reference-data")]
public sealed class ReferenceDataController(IDispatcher dispatcher) : ApiControllerBase(dispatcher)
{
    [HttpGet]
    public ActionResult<ReferenceDataDto> Get() => Ok(new ReferenceDataDto(
        [.. Enum.GetValues<ProductLine>().Select(l => new ProductDefinitionDto(l, ProductCatalog.AllowedCoverages(l), ProductCatalog.MandatoryCoverages(l)))],
        ProductCatalog.AllowedTermMonths,
        Enum.GetValues<LossType>(),
        Enum.GetValues<CancellationReason>(),
        Enum.GetValues<ConstructionType>(),
        [.. DemoUsers.All.Where(u => u.Roles.Contains(Roles.ClaimsAdjuster) || u.Roles.Contains(Roles.ClaimsManager)).Select(u => u.UserName)],
        Claim.AdjusterAuthorityLimit));
}
