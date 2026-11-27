namespace Meridian.Application.Abstractions;

/// <summary>Marker for a command or query that returns <typeparamref name="TResponse"/>.</summary>
#pragma warning disable CA1040 // Marker interface is intentional
public interface IRequest<TResponse>;
#pragma warning restore CA1040

public interface IRequestHandler<in TRequest, TResponse>
    where TRequest : IRequest<TResponse>
{
    Task<TResponse> Handle(TRequest request, CancellationToken cancellationToken);
}

/// <summary>
/// Sends a request through the pipeline (logging → validation → handler).
/// A deliberately small in-house replacement for MediatR (which is now commercially licensed).
/// </summary>
public interface IDispatcher
{
    Task<TResponse> Send<TResponse>(IRequest<TResponse> request, CancellationToken cancellationToken = default);
}
