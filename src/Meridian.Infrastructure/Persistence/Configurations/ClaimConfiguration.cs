using Meridian.Domain.Claims;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Meridian.Infrastructure.Persistence.Configurations;

internal sealed class ClaimConfiguration : IEntityTypeConfiguration<Claim>
{
    public void Configure(EntityTypeBuilder<Claim> builder)
    {
        builder.ToTable("Claims");
        builder.HasKey(c => c.Id);
        builder.Property(c => c.ClaimNumber).HasMaxLength(30).IsRequired();
        builder.HasIndex(c => c.ClaimNumber).IsUnique();
        builder.HasIndex(c => c.Status);
        builder.HasIndex(c => c.AssignedAdjuster);
        builder.Property(c => c.Description).HasMaxLength(4000).IsRequired();
        builder.Property(c => c.AssignedAdjuster).HasMaxLength(256);
        builder.Property(c => c.DenialReason).HasMaxLength(2000);

        builder.HasOne(c => c.Policy).WithMany().HasForeignKey(c => c.PolicyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasMany(c => c.Notes).WithOne().HasForeignKey(n => n.ClaimId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(c => c.Notes).UsePropertyAccessMode(PropertyAccessMode.Field);

        // Reserve history is a financial record: claims are never hard-deleted, so entries are never cascaded away.
        builder.HasMany(c => c.Reserves).WithOne().HasForeignKey(r => r.ClaimId).OnDelete(DeleteBehavior.Restrict);
        builder.Navigation(c => c.Reserves).UsePropertyAccessMode(PropertyAccessMode.Field);

        builder.ConfigureAuditable();
    }
}

internal sealed class ClaimNoteConfiguration : IEntityTypeConfiguration<ClaimNote>
{
    public void Configure(EntityTypeBuilder<ClaimNote> builder)
    {
        builder.ToTable("ClaimNotes");
        builder.HasKey(n => n.Id);
        builder.Property(n => n.Text).HasMaxLength(4000).IsRequired();
        builder.Property(n => n.Author).HasMaxLength(256).IsRequired();
    }
}

internal sealed class ClaimReserveConfiguration : IEntityTypeConfiguration<ClaimReserve>
{
    public void Configure(EntityTypeBuilder<ClaimReserve> builder)
    {
        builder.ToTable("ClaimReserves");
        builder.HasKey(r => r.Id);
        builder.Property(r => r.Reason).HasMaxLength(Claim.ReserveReasonMaxLength).IsRequired();
        builder.Property(r => r.Kind).HasMaxLength(30);
        builder.Property(r => r.SetBy).HasMaxLength(256).IsRequired();

        builder.ConfigureAuditable();
    }
}
