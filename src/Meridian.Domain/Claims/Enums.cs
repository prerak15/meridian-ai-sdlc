namespace Meridian.Domain.Claims;

public enum ClaimStatus
{
    Submitted = 1,
    UnderReview = 2,
    Approved = 3,
    Denied = 4,
    Paid = 5,
    Closed = 6,
}

public enum LossType
{
    Collision = 1,
    Theft = 2,
    Vandalism = 3,
    Fire = 4,
    WaterDamage = 5,
    Weather = 6,
    Liability = 7,
    Other = 99,
}

public enum ReserveChangeKind
{
    Manual = 1,
    ReleasedOnPayment = 2,
    ReleasedOnDenial = 3,
}
