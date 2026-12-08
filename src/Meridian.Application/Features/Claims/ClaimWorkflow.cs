using FluentValidation;
using Meridian.Application.Abstractions;
using Meridian.Application.Common;
using Meridian.Application.Security;
using Meridian.Domain.Claims;
using Microsoft.EntityFrameworkCore;

namespace Meridian.Application.Features.Claims;

public sealed record AssignClaimCommand(Guid ClaimId, string Adjuster) : IRequest<ClaimDto>;

public sealed class AssignClaimValidator : AbstractValidator<AssignClaimCommand>
{
    public AssignClaimValidator() => RuleFor(c => c.Adjuster).NotEmpty().MaximumLength(256);
}

internal sealed class AssignClaimHandler(IApplicationDbContext db, ICurrentUser user, TimeProvider clock) : IRequestHandler<AssignClaimCommand, ClaimDto>
{
    public async Task<ClaimDto> Handle(AssignClaimCommand request, CancellationToken cancellationToken)
    {
        var claim = await db.Claims.LoadAggregateAsync(request.ClaimId, cancellationToken);
        claim.AssignTo(request.Adjuster);
        claim.AddNote($"Claim assigned to {request.Adjuster}.", user.UserName, clock.GetUtcNow());
        await db.SaveChangesAsync(cancellationToken);
        return ClaimDto.From(claim);
    }
}

public sealed record ApproveClaimCommand(Guid ClaimId, decimal AssessedLoss, string? Note) : IRequest<ClaimDto>;

public sealed class ApproveClaimValidator : AbstractValidator<ApproveClaimCommand>
{
    public ApproveClaimValidator()
    {
        RuleFor(c => c.AssessedLoss).GreaterThan(0);
        RuleFor(c => c.Note).MaximumLength(4000);
    }
}

internal sealed class ApproveClaimHandler(IApplicationDbContext db, ICurrentUser user, TimeProvider clock) : IRequestHandler<ApproveClaimCommand, ClaimDto>
{
    public async Task<ClaimDto> Handle(ApproveClaimCommand request, CancellationToken cancellationToken)
    {
        var claim = await db.Claims.LoadAggregateAsync(request.ClaimId, cancellationToken);
        var hasManagerAuthority = user.IsInRole(Roles.ClaimsManager) || user.IsInRole(Roles.Admin);

        var settlement = claim.Approve(request.AssessedLoss, hasManagerAuthority);
        claim.AddNote(
            $"Approved. Assessed loss {request.AssessedLoss:C}, deductible {claim.Deductible:C}, settlement {settlement:C}." +
            (string.IsNullOrWhiteSpace(request.Note) ? string.Empty : $" {request.Note.Trim()}"),
            user.UserName,
            clock.GetUtcNow());

        await db.SaveChangesAsync(cancellationToken);
        return ClaimDto.From(claim);
    }
}

public sealed record DenyClaimCommand(Guid ClaimId, string Reason) : IRequest<ClaimDto>;

public sealed class DenyClaimValidator : AbstractValidator<DenyClaimCommand>
{
    public DenyClaimValidator() => RuleFor(c => c.Reason).NotEmpty().MinimumLength(10).MaximumLength(2000);
}

internal sealed class DenyClaimHandler(IApplicationDbContext db, ICurrentUser user, TimeProvider clock) : IRequestHandler<DenyClaimCommand, ClaimDto>
{
    public async Task<ClaimDto> Handle(DenyClaimCommand request, CancellationToken cancellationToken)
    {
        var claim = await db.Claims.LoadAggregateAsync(request.ClaimId, cancellationToken);
        var now = clock.GetUtcNow();
        claim.Deny(request.Reason, user.UserName, now);
        claim.AddNote($"Denied: {request.Reason}", user.UserName, now);
        await db.SaveChangesAsync(cancellationToken);
        return ClaimDto.From(claim);
    }
}

public sealed record PayClaimCommand(Guid ClaimId) : IRequest<ClaimDto>;

internal sealed class PayClaimHandler(IApplicationDbContext db, ICurrentUser user, TimeProvider clock) : IRequestHandler<PayClaimCommand, ClaimDto>
{
    public async Task<ClaimDto> Handle(PayClaimCommand request, CancellationToken cancellationToken)
    {
        var claim = await db.Claims.LoadAggregateAsync(request.ClaimId, cancellationToken);
        var now = clock.GetUtcNow();
        claim.RecordPayment(now, user.UserName);
        claim.AddNote($"Payment of {claim.PaidAmount:C} issued.", user.UserName, now);
        await db.SaveChangesAsync(cancellationToken);
        return ClaimDto.From(claim);
    }
}

public sealed record CloseClaimCommand(Guid ClaimId) : IRequest<ClaimDto>;

internal sealed class CloseClaimHandler(IApplicationDbContext db, ICurrentUser user, TimeProvider clock) : IRequestHandler<CloseClaimCommand, ClaimDto>
{
    public async Task<ClaimDto> Handle(CloseClaimCommand request, CancellationToken cancellationToken)
    {
        var claim = await db.Claims.LoadAggregateAsync(request.ClaimId, cancellationToken);
        var now = clock.GetUtcNow();
        claim.AddNote("Claim closed.", user.UserName, now);
        claim.Close(now);
        await db.SaveChangesAsync(cancellationToken);
        return ClaimDto.From(claim);
    }
}

public sealed record AddClaimNoteCommand(Guid ClaimId, string Text) : IRequest<ClaimNoteDto>;

public sealed class AddClaimNoteValidator : AbstractValidator<AddClaimNoteCommand>
{
    public AddClaimNoteValidator() => RuleFor(c => c.Text).NotEmpty().MaximumLength(4000);
}

internal sealed class AddClaimNoteHandler(IApplicationDbContext db, ICurrentUser user, TimeProvider clock) : IRequestHandler<AddClaimNoteCommand, ClaimNoteDto>
{
    public async Task<ClaimNoteDto> Handle(AddClaimNoteCommand request, CancellationToken cancellationToken)
    {
        var claim = await db.Claims.LoadAggregateAsync(request.ClaimId, cancellationToken);
        var note = claim.AddNote(request.Text, user.UserName, clock.GetUtcNow());
        await db.SaveChangesAsync(cancellationToken);
        return new ClaimNoteDto(note.Id, note.Text, note.Author, note.CreatedAt);
    }
}

internal static class ClaimLoading
{
    public static async Task<Claim> LoadAggregateAsync(this IQueryable<Claim> claims, Guid id, CancellationToken cancellationToken) =>
        await claims
            .Include(c => c.Policy).ThenInclude(p => p!.Customer)
            .Include(c => c.Notes)
            .Include(c => c.Reserves)
            .FirstOrDefaultAsync(c => c.Id == id, cancellationToken)
        ?? throw new NotFoundException("Claim", id);
}
