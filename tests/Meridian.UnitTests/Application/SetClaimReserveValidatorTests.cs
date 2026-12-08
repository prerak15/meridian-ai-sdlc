using Meridian.Application.Features.Claims;

namespace Meridian.UnitTests.Application;

public sealed class SetClaimReserveValidatorTests
{
    private static readonly SetClaimReserveValidator Validator = new();

    private static SetClaimReserveCommand Command(decimal amount = 1_234.56m, string reason = "Repair estimate received.") =>
        new(Guid.NewGuid(), amount, reason);

    [Theory]
    [InlineData(0)]
    [InlineData(1234.56)]
    public void Valid_reserve_passes(decimal amount)
    {
        Validator.Validate(Command(amount)).IsValid.ShouldBeTrue();
    }

    [Fact]
    public void Negative_amount_fails_on_Amount()
    {
        Validator.Validate(Command(-0.01m)).Errors.ShouldContain(e => e.PropertyName == "Amount");
    }

    [Fact]
    public void Amount_with_three_decimals_fails_on_Amount()
    {
        Validator.Validate(Command(100.123m)).Errors.ShouldContain(e => e.PropertyName == "Amount");
    }

    [Fact]
    public void Amount_with_trailing_zeros_passes()
    {
        Validator.Validate(Command(100.100m)).IsValid.ShouldBeTrue();
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void Blank_reason_fails_on_Reason(string reason)
    {
        Validator.Validate(Command(reason: reason)).Errors.ShouldContain(e => e.PropertyName == "Reason");
    }

    [Fact]
    public void Reason_of_1001_characters_fails_and_1000_passes()
    {
        Validator.Validate(Command(reason: new string('a', 1001))).Errors.ShouldContain(e => e.PropertyName == "Reason");
        Validator.Validate(Command(reason: new string('a', 1000))).IsValid.ShouldBeTrue();
    }
}
