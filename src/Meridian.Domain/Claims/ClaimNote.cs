using Meridian.Domain.Common;

namespace Meridian.Domain.Claims;

public sealed class ClaimNote : Entity
{
    private ClaimNote() { } // EF Core

    internal ClaimNote(string text, string author, DateTimeOffset createdAt)
    {
        Text = Guard.NotBlank(text, "Note text");
        Author = Guard.NotBlank(author, "Author");
        CreatedAt = createdAt;
    }

    public Guid ClaimId { get; private set; }
    public string Text { get; private set; } = string.Empty;
    public string Author { get; private set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; private set; }
}
