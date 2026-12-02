using Meridian.Application.Features.Customers;

namespace Meridian.UnitTests.Application;

public sealed class PhoneSearchTests
{
    [Theory]
    [InlineData("(512) 555-0141", "5125550141")]
    [InlineData("555-0141", "5550141")]
    [InlineData("512.555.0141", "5125550141")]
    [InlineData("+1 512 555 0141", "15125550141")]
    public void Digits_strips_punctuation_and_spaces(string input, string expected)
    {
        PhoneSearch.Digits(input).ShouldBe(expected);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("Olivia")]
    public void Digits_of_null_or_text_is_empty(string? input)
    {
        PhoneSearch.Digits(input).ShouldBeEmpty();
    }

    [Theory]
    [InlineData("555-0141", true)]
    [InlineData("CUS-1", false)]
    [InlineData("jo2", false)]
    public void Only_terms_with_at_least_four_digits_search_phone(string term, bool expected)
    {
        PhoneSearch.IsPhoneTerm(PhoneSearch.Digits(term)).ShouldBe(expected);
    }
}
