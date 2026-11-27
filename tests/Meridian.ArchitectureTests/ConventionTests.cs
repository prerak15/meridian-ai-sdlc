using System.Reflection;
using FluentValidation;
using Meridian.Application.Abstractions;
using Meridian.Domain.Common;

namespace Meridian.ArchitectureTests;

public sealed class ConventionTests
{
    private static readonly Assembly Domain = typeof(Entity).Assembly;
    private static readonly Assembly Application = typeof(IDispatcher).Assembly;

    private static IEnumerable<Type> Handlers() => Application.GetTypes()
        .Where(t => !t.IsAbstract && t.GetInterfaces().Any(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(IRequestHandler<,>)));

    [Fact]
    public void Request_handlers_are_internal_and_sealed()
    {
        var offenders = Handlers().Where(t => t.IsPublic || !t.IsSealed).Select(t => t.Name).ToList();

        offenders.ShouldBeEmpty();
    }

    [Fact]
    public void Every_request_has_exactly_one_handler()
    {
        var requests = Application.GetTypes()
            .Where(t => !t.IsAbstract && !t.IsInterface && t.GetInterfaces().Any(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(IRequest<>)))
            .ToList();
        var handled = Handlers()
            .SelectMany(h => h.GetInterfaces().Where(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(IRequestHandler<,>)))
            .Select(i => i.GetGenericArguments()[0])
            .ToList();

        requests.Where(r => handled.Count(h => h == r) != 1).Select(r => r.Name).ToList().ShouldBeEmpty();
    }

    [Fact]
    public void Commands_have_validators()
    {
        var commands = Application.GetTypes()
            .Where(t => t.Name.EndsWith("Command", StringComparison.Ordinal) && !t.IsAbstract)
            .Where(t => t.GetProperties().Length > 1) // commands carrying only an id need no validator
            .ToList();
        var validated = Application.GetTypes()
            .Where(t => !t.IsAbstract)
            .SelectMany(t => t.GetInterfaces())
            .Where(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(IValidator<>))
            .Select(i => i.GetGenericArguments()[0])
            .ToHashSet();

        commands.Where(c => !validated.Contains(c)).Select(c => c.Name).ToList().ShouldBeEmpty();
    }

    [Fact]
    public void Domain_entities_do_not_expose_public_setters()
    {
        var allowed = new HashSet<string>
        {
            nameof(AuditableEntity.CreatedAt), nameof(AuditableEntity.CreatedBy), nameof(AuditableEntity.ModifiedAt),
            nameof(AuditableEntity.ModifiedBy), nameof(AuditableEntity.ConcurrencyStamp),
        };

        var offenders = Domain.GetTypes()
            .Where(t => t.IsClass && t.Namespace?.StartsWith("Meridian.Domain", StringComparison.Ordinal) == true)
            .SelectMany(t => t.GetProperties(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
                .Where(p => p.SetMethod?.IsPublic == true && !p.SetMethod.ReturnParameter.GetRequiredCustomModifiers().Any(m => m.Name == "IsExternalInit"))
                .Where(p => !allowed.Contains(p.Name))
                .Select(p => $"{t.Name}.{p.Name}"))
            .ToList();

        offenders.ShouldBeEmpty("Domain state must change through behaviour methods, not setters.");
    }
}
