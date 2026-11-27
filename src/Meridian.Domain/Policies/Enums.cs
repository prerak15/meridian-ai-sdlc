namespace Meridian.Domain.Policies;

public enum ProductLine
{
    Auto = 1,
    Homeowners = 2,
}

public enum PolicyStatus
{
    Quoted = 1,
    Active = 2,
    Cancelled = 3,
    Expired = 4,
}

public enum CoverageType
{
    // Auto
    BodilyInjuryLiability = 10,
    PropertyDamageLiability = 11,
    Collision = 12,
    Comprehensive = 13,
    UninsuredMotorist = 14,

    // Homeowners
    Dwelling = 20,
    PersonalProperty = 21,
    PersonalLiability = 22,
    LossOfUse = 23,
}

public enum ConstructionType
{
    Frame = 1,
    Masonry = 2,
    FireResistive = 3,
}

public enum CancellationReason
{
    CustomerRequest = 1,
    NonPayment = 2,
    UnderwritingDecision = 3,
    SoldInsuredItem = 4,
    Other = 99,
}
