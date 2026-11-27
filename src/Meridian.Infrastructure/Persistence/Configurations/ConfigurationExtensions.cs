using Meridian.Domain.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Meridian.Infrastructure.Persistence.Configurations;

internal static class ConfigurationExtensions
{
    public static void ConfigureAuditable<T>(this EntityTypeBuilder<T> builder)
        where T : AuditableEntity
    {
        builder.Property(e => e.CreatedBy).HasMaxLength(256).IsRequired();
        builder.Property(e => e.ModifiedBy).HasMaxLength(256);
        builder.Property(e => e.ConcurrencyStamp).IsConcurrencyToken();
    }

    public static void ConfigureAddress<TOwner>(this OwnedNavigationBuilder<TOwner, Address> a, string prefix)
        where TOwner : class
    {
        a.Property(x => x.Line1).HasColumnName($"{prefix}Line1").HasMaxLength(200).IsRequired();
        a.Property(x => x.Line2).HasColumnName($"{prefix}Line2").HasMaxLength(200);
        a.Property(x => x.City).HasColumnName($"{prefix}City").HasMaxLength(100).IsRequired();
        a.Property(x => x.State).HasColumnName($"{prefix}State").HasMaxLength(2).IsRequired();
        a.Property(x => x.PostalCode).HasColumnName($"{prefix}PostalCode").HasMaxLength(10).IsRequired();
        a.Property(x => x.Country).HasColumnName($"{prefix}Country").HasMaxLength(2).IsRequired();
    }
}
