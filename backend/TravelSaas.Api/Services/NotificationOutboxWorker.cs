namespace TravelSaas.Api.Services;

/// <summary>
/// Background worker that retries pending NotificationOutbox items using exponential backoff.
/// Gracefully stops on host shutdown and never crashes the application on transient provider errors.
/// </summary>
public sealed class NotificationOutboxWorker : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<NotificationOutboxWorker> _logger;
    private readonly TimeSpan _interval;

    public NotificationOutboxWorker(
        IServiceScopeFactory scopeFactory,
        IConfiguration configuration,
        ILogger<NotificationOutboxWorker> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
        var seconds = configuration.GetValue<int?>("Notifications:WorkerIntervalSeconds") ?? 60;
        _interval = TimeSpan.FromSeconds(Math.Clamp(seconds, 10, 3600));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("NotificationOutboxWorker started with interval {IntervalSeconds}s.", _interval.TotalSeconds);

        using var timer = new PeriodicTimer(_interval);
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var scope = _scopeFactory.CreateAsyncScope();
                var dispatcher = scope.ServiceProvider.GetRequiredService<INotificationDispatcher>();
                var processed = await dispatcher.ProcessPendingAsync(25, stoppingToken);
                if (processed > 0)
                {
                    _logger.LogInformation("NotificationOutboxWorker processed {Count} pending notification(s).", processed);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogWarning("NotificationOutboxWorker tick encountered an error: {ErrorMessage}", ex.Message);
            }

            try
            {
                await timer.WaitForNextTickAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
        }

        _logger.LogInformation("NotificationOutboxWorker stopped gracefully.");
    }
}
