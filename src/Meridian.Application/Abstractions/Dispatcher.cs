using System.Collections.Concurrent;
using System.Diagnostics;
using FluentValidation;
using FluentValidation.Results;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Meridian.Application.Abstractions;

internal sealed partial class Dispatcher(IServiceProvider serviceProvider, ILogger<Dispatcher> logger) : IDispatcher
{
    private static readonly ConcurrentDictionary<Type, object> Wrappers = new();

    public async Task<TResponse> Send<TResponse>(IRequest<TResponse> request, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        var requestType = request.GetType();
        var wrapper = (RequestHandlerWrapper<TResponse>)Wrappers.GetOrAdd(
            requestType,
            t => Activator.CreateInstance(typeof(RequestHandlerWrapperImpl<,>).MakeGenericType(t, typeof(TResponse)))!);

        var started = Stopwatch.GetTimestamp();
        try
        {
            return await wrapper.Handle(request, serviceProvider, cancellationToken);
        }
        finally
        {
            LogHandled(logger, requestType.Name, Stopwatch.GetElapsedTime(started).TotalMilliseconds);
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Handled {RequestName} in {ElapsedMs:F1} ms")]
    private static partial void LogHandled(ILogger logger, string requestName, double elapsedMs);

    private abstract class RequestHandlerWrapper<TResponse>
    {
        public abstract Task<TResponse> Handle(object request, IServiceProvider services, CancellationToken cancellationToken);
    }

    private sealed class RequestHandlerWrapperImpl<TRequest, TResponse> : RequestHandlerWrapper<TResponse>
        where TRequest : IRequest<TResponse>
    {
        public override async Task<TResponse> Handle(object request, IServiceProvider services, CancellationToken cancellationToken)
        {
            var typed = (TRequest)request;

            var validators = services.GetServices<IValidator<TRequest>>().ToList();
            if (validators.Count > 0)
            {
                var context = new ValidationContext<TRequest>(typed);
                var results = await Task.WhenAll(validators.Select(v => v.ValidateAsync(context, cancellationToken)));
                List<ValidationFailure> failures = [.. results.SelectMany(r => r.Errors).Where(f => f is not null)];
                if (failures.Count > 0)
                {
                    throw new ValidationException(failures);
                }
            }

            var handler = services.GetRequiredService<IRequestHandler<TRequest, TResponse>>();
            return await handler.Handle(typed, cancellationToken);
        }
    }
}
