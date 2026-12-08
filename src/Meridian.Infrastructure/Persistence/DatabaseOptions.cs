using System.ComponentModel.DataAnnotations;

namespace Meridian.Infrastructure.Persistence;

public sealed class DatabaseOptions
{
    public const string SectionName = "Database";

    /// <summary>"SqlServer" (default; LocalDB in development) or "Sqlite" (in-memory, integration tests only).</summary>
    [Required]
    [RegularExpression("^(SqlServer|Sqlite)$")]
    public string Provider { get; set; } = DatabaseProviders.SqlServer;

    /// <summary>Seeds demo customers, policies and claims when the database is empty.</summary>
    public bool SeedDemoData { get; set; }

    /// <summary>Apply EF migrations (SQL Server) / create schema (SQLite) at startup. Disable in production; use a pipeline step.</summary>
    public bool InitializeOnStartup { get; set; } = true;
}

public static class DatabaseProviders
{
    public const string SqlServer = "SqlServer";
    public const string Sqlite = "Sqlite";
}
