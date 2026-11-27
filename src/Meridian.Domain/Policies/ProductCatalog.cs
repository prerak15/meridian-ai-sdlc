namespace Meridian.Domain.Policies;

/// <summary>Static product definition: which coverages each line of business offers and which are mandatory.</summary>
public static class ProductCatalog
{
    private static readonly Dictionary<ProductLine, CoverageType[]> Allowed = new()
    {
        [ProductLine.Auto] =
        [
            CoverageType.BodilyInjuryLiability, CoverageType.PropertyDamageLiability,
            CoverageType.Collision, CoverageType.Comprehensive, CoverageType.UninsuredMotorist,
        ],
        [ProductLine.Homeowners] =
        [
            CoverageType.Dwelling, CoverageType.PersonalProperty, CoverageType.PersonalLiability, CoverageType.LossOfUse,
        ],
    };

    private static readonly Dictionary<ProductLine, CoverageType[]> Mandatory = new()
    {
        [ProductLine.Auto] = [CoverageType.BodilyInjuryLiability, CoverageType.PropertyDamageLiability],
        [ProductLine.Homeowners] = [CoverageType.Dwelling, CoverageType.PersonalLiability],
    };

    public static IReadOnlyList<int> AllowedTermMonths { get; } = [6, 12];

    public static IReadOnlyList<CoverageType> AllowedCoverages(ProductLine line) => Allowed[line];

    public static IReadOnlyList<CoverageType> MandatoryCoverages(ProductLine line) => Mandatory[line];

    public static bool IsAllowed(ProductLine line, CoverageType coverage) => Allowed[line].Contains(coverage);

    public static string Code(ProductLine line) => line switch
    {
        ProductLine.Auto => "AU",
        ProductLine.Homeowners => "HO",
        _ => throw new ArgumentOutOfRangeException(nameof(line), line, "Unknown product line."),
    };
}
