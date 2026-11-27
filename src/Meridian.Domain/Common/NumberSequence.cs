namespace Meridian.Domain.Common;

/// <summary>Monotonic counter used to generate human-readable business numbers (POL-AU-2026-000001).</summary>
public sealed class NumberSequence
{
    private NumberSequence() { } // EF Core

    public NumberSequence(string key) => Key = key;

    public string Key { get; private set; } = string.Empty;
    public long LastValue { get; private set; }
    public Guid ConcurrencyStamp { get; private set; } = Guid.NewGuid();

    public long Next()
    {
        LastValue++;
        ConcurrencyStamp = Guid.NewGuid();
        return LastValue;
    }
}
