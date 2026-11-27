using FluentValidation;
using Meridian.Application.Abstractions;
using Meridian.Domain.Rating;
using Microsoft.Extensions.DependencyInjection;

namespace Meridian.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        var assembly = typeof(DependencyInjection).Assembly;

        services.AddScoped<IDispatcher, Dispatcher>();
        services.AddValidatorsFromAssembly(assembly, includeInternalTypes: true);
        services.AddSingleton(TimeProvider.System);

        // Register every IRequestHandler<,> implementation in this assembly.
        var handlerTypes = assembly.GetTypes()
            .Where(t => t is { IsAbstract: false, IsInterface: false })
            .SelectMany(t => t.GetInterfaces()
                .Where(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(IRequestHandler<,>))
                .Select(i => (Service: i, Implementation: t)));

        foreach (var (service, implementation) in handlerTypes)
        {
            services.AddScoped(service, implementation);
        }

        // Rating engine: add a calculator here when introducing a new product line.
        services.AddSingleton<IPremiumCalculator, AutoPremiumCalculator>();
        services.AddSingleton<IPremiumCalculator, HomeownersPremiumCalculator>();
        services.AddSingleton<RatingEngine>();

        return services;
    }
}
