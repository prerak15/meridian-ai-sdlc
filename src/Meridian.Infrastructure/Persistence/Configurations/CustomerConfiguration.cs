using Meridian.Domain.Customers;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Meridian.Infrastructure.Persistence.Configurations;

internal sealed class CustomerConfiguration : IEntityTypeConfiguration<Customer>
{
    public void Configure(EntityTypeBuilder<Customer> builder)
    {
        builder.ToTable("Customers");
        builder.HasKey(c => c.Id);
        builder.Property(c => c.CustomerNumber).HasMaxLength(20).IsRequired();
        builder.HasIndex(c => c.CustomerNumber).IsUnique();
        builder.Property(c => c.FirstName).HasMaxLength(100).IsRequired();
        builder.Property(c => c.LastName).HasMaxLength(100).IsRequired();
        builder.Property(c => c.Email).HasMaxLength(256).IsRequired();
        builder.HasIndex(c => c.Email).IsUnique();
        builder.HasIndex(c => new { c.LastName, c.FirstName });
        builder.Property(c => c.Phone).HasMaxLength(30);
        builder.Ignore(c => c.FullName);
        builder.OwnsOne(c => c.Address, a => a.ConfigureAddress("Address"));
        builder.ConfigureAuditable();
    }
}
