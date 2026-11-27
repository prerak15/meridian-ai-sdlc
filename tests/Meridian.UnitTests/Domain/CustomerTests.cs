using Meridian.Domain.Common;

namespace Meridian.UnitTests.Domain;

public sealed class CustomerTests
{
    [Fact]
    public void Underage_policyholder_is_rejected()
    {
        Should.Throw<BusinessRuleException>(() => TestData.Customer(dob: TestData.Today.AddYears(-17)))
            .Code.ShouldBe("customer_underage");
    }

    [Fact]
    public void Email_is_normalised_to_lower_case()
    {
        var customer = new Meridian.Domain.Customers.Customer("CUS-1", "Jo", "Bloggs", "Jo.Bloggs@Example.COM", null,
            new DateOnly(1990, 5, 5), TestData.Address(), TestData.Today);

        customer.Email.ShouldBe("jo.bloggs@example.com");
    }

    [Theory]
    [InlineData(1990, 6, 15, 36)]
    [InlineData(1990, 6, 16, 35)]
    public void Age_is_calculated_correctly_around_birthday(int year, int month, int day, int expectedAge)
    {
        TestData.Customer(dob: new DateOnly(year, month, day)).AgeOn(TestData.Today).ShouldBe(expectedAge);
    }
}
