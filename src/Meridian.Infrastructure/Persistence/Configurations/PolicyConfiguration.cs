using Meridian.Domain.Policies;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Meridian.Infrastructure.Persistence.Configurations;

internal sealed class PolicyConfiguration : IEntityTypeConfiguration<Policy>
{
    public void Configure(EntityTypeBuilder<Policy> builder)
    {
        builder.ToTable("Policies");
        builder.HasKey(p => p.Id);
        builder.Property(p => p.PolicyNumber).HasMaxLength(30).IsRequired();
        builder.HasIndex(p => p.PolicyNumber).IsUnique();
        builder.HasIndex(p => p.Status);
        builder.HasIndex(p => new { p.CustomerId, p.Status });

        builder.HasOne(p => p.Customer).WithMany().HasForeignKey(p => p.CustomerId).OnDelete(DeleteBehavior.Restrict);

        builder.HasMany(p => p.Coverages).WithOne().HasForeignKey(c => c.PolicyId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(p => p.Coverages).UsePropertyAccessMode(PropertyAccessMode.Field);

        builder.OwnsOne(p => p.Vehicle, v =>
        {
            v.ToTable("PolicyVehicles");
            v.WithOwner().HasForeignKey("PolicyId");
            v.Property(x => x.Vin).HasMaxLength(17).IsRequired();
            v.Property(x => x.Make).HasMaxLength(50).IsRequired();
            v.Property(x => x.Model).HasMaxLength(50).IsRequired();
            v.HasIndex(x => x.Vin);
        });

        builder.OwnsOne(p => p.Property, pr =>
        {
            pr.ToTable("PolicyProperties");
            pr.WithOwner().HasForeignKey("PolicyId");
            pr.OwnsOne(x => x.Address, a => a.ConfigureAddress(string.Empty));
        });

        builder.ConfigureAuditable();
    }
}

internal sealed class CoverageConfiguration : IEntityTypeConfiguration<Coverage>
{
    public void Configure(EntityTypeBuilder<Coverage> builder)
    {
        builder.ToTable("PolicyCoverages");
        builder.HasKey(c => c.Id);
        builder.HasIndex(c => new { c.PolicyId, c.Type }).IsUnique();
    }
}
