using Meridian.Application.Abstractions;
using Meridian.Domain.Common;
using Meridian.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Meridian.Infrastructure.Services;

/// <summary>
/// Table-backed sequence with optimistic concurrency + retry. Works on any provider.
/// NOTE: must be called BEFORE the handler adds its own entities, because it saves the context.
/// For very high throughput on SQL Server, swap for a native SEQUENCE.
/// </summary>
internal sealed class DocumentNumberGenerator(AppDbContext db) : IDocumentNumberGenerator
{
    private const int MaxAttempts = 5;

    public async Task<string> NextAsync(string prefix, CancellationToken cancellationToken)
    {
        for (var attempt = 1; ; attempt++)
        {
            var sequence = await db.NumberSequences.FirstOrDefaultAsync(s => s.Key == prefix, cancellationToken);
            if (sequence is null)
            {
                sequence = new NumberSequence(prefix);
                db.NumberSequences.Add(sequence);
            }

            var value = sequence.Next();
            try
            {
                await db.SaveChangesAsync(cancellationToken);
                return $"{prefix}-{value:D6}";
            }
            catch (DbUpdateException) when (attempt < MaxAttempts)
            {
                db.Entry(sequence).State = EntityState.Detached;
            }
        }
    }
}
