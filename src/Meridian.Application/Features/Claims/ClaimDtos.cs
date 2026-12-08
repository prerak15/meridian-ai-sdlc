using Meridian.Domain.Claims;
using Meridian.Domain.Policies;

namespace Meridian.Application.Features.Claims;

public sealed record ClaimNoteDto(Guid Id, string Text, string Author, DateTimeOffset CreatedAt);

public sealed record ClaimReserveDto(Guid Id, decimal Amount, string Reason, ReserveChangeKind Kind, string SetBy, DateTimeOffset SetAt);

public sealed record ClaimDto(
    Guid Id,
    string ClaimNumber,
    Guid PolicyId,
    string PolicyNumber,
    string PolicyholderName,
    CoverageType CoverageType,
    LossType LossType,
    DateOnly LossDate,
    DateTimeOffset ReportedAt,
    string Description,
    decimal ClaimedAmount,
    decimal CoverageLimit,
    decimal Deductible,
    ClaimStatus Status,
    string? AssignedAdjuster,
    decimal? ApprovedAmount,
    decimal? PaidAmount,
    DateTimeOffset? PaidAt,
    string? DenialReason,
    DateTimeOffset? ClosedAt,
    IReadOnlyList<ClaimNoteDto> Notes,
    decimal? CurrentReserve,
    IReadOnlyList<ClaimReserveDto> ReserveHistory)
{
    public static ClaimDto From(Claim c) => new(
        c.Id, c.ClaimNumber, c.PolicyId, c.Policy?.PolicyNumber ?? string.Empty, c.Policy?.Customer?.FullName ?? string.Empty,
        c.CoverageType, c.LossType, c.LossDate, c.ReportedAt, c.Description, c.ClaimedAmount, c.CoverageLimit, c.Deductible,
        c.Status, c.AssignedAdjuster, c.ApprovedAmount, c.PaidAmount, c.PaidAt, c.DenialReason, c.ClosedAt,
        [.. c.Notes.OrderByDescending(n => n.CreatedAt).Select(n => new ClaimNoteDto(n.Id, n.Text, n.Author, n.CreatedAt))],
        c.CurrentReserve,
        [.. c.Reserves
            .OrderByDescending(r => r.SetAt)
            .ThenByDescending(r => r.Id)
            .Select(r => new ClaimReserveDto(r.Id, r.Amount, r.Reason, r.Kind, r.SetBy, r.SetAt))]);
}

public sealed record ClaimSummaryDto(
    Guid Id,
    string ClaimNumber,
    string PolicyNumber,
    string PolicyholderName,
    LossType LossType,
    DateOnly LossDate,
    decimal ClaimedAmount,
    ClaimStatus Status,
    string? AssignedAdjuster);
