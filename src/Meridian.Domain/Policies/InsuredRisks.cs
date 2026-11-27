using Meridian.Domain.Common;

namespace Meridian.Domain.Policies;

/// <summary>Vehicle insured under an Auto policy.</summary>
public sealed class InsuredVehicle
{
    private InsuredVehicle() { } // EF Core

    public InsuredVehicle(string vin, string make, string model, int year, decimal marketValue, int annualMileage)
    {
        Vin = Guard.NotBlank(vin, "VIN").ToUpperInvariant();
        if (Vin.Length != 17)
        {
            throw new BusinessRuleException("invalid_vin", "VIN must be exactly 17 characters.");
        }

        Make = Guard.NotBlank(make, "Make");
        Model = Guard.NotBlank(model, "Model");
        Year = year;
        MarketValue = Guard.Positive(marketValue, "Market value");
        AnnualMileage = annualMileage < 0 ? throw new BusinessRuleException("must_not_be_negative", "Annual mileage cannot be negative.") : annualMileage;
    }

    public string Vin { get; private set; } = string.Empty;
    public string Make { get; private set; } = string.Empty;
    public string Model { get; private set; } = string.Empty;
    public int Year { get; private set; }
    public decimal MarketValue { get; private set; }
    public int AnnualMileage { get; private set; }
}

/// <summary>Dwelling insured under a Homeowners policy.</summary>
public sealed class InsuredProperty
{
    private InsuredProperty() { } // EF Core

    public InsuredProperty(Address address, int yearBuilt, ConstructionType constructionType, int squareFeet, decimal replacementCost)
    {
        Address = address;
        YearBuilt = yearBuilt;
        ConstructionType = constructionType;
        SquareFeet = squareFeet <= 0 ? throw new BusinessRuleException("must_be_positive", "Square feet must be greater than zero.") : squareFeet;
        ReplacementCost = Guard.Positive(replacementCost, "Replacement cost");
    }

    public Address Address { get; private set; } = null!;
    public int YearBuilt { get; private set; }
    public ConstructionType ConstructionType { get; private set; }
    public int SquareFeet { get; private set; }
    public decimal ReplacementCost { get; private set; }
}
