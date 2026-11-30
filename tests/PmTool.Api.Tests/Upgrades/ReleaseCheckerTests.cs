using System.Net;
using Microsoft.Extensions.Logging.Abstractions;
using PmTool.Api.Tests.Support;
using PmTool.Api.Upgrades;

namespace PmTool.Api.Tests.Upgrades;

[TestFixture]
[Parallelizable(ParallelScope.All)]
public sealed class ReleaseCheckerTests
{
    private static readonly ServerBuildInfo Build = new(new SemanticVersion(0, 1, 0), null, null, ServerBuildInfo.LocalBuild, false);

    private sealed record Setup(ReleaseChecker Checker, FakeFeedHandler Handler, ManualTimeProvider Time);

    private static Setup Create(bool checkEnabled = true)
    {
        var handler = new FakeFeedHandler
        {
            OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Json(FakeFeedHandler.Array(FakeFeedHandler.Release("v0.2.0")))),
        };
        var options = new UpdatesOptions(checkEnabled, "example-org/example", new Uri("https://api.example.test/"), null);
        var time = new ManualTimeProvider();
        var feed = new ReleaseFeed(new SingleHandlerClientFactory(handler), options, Build);
        return new Setup(new ReleaseChecker(feed, options, time, NullLogger<ReleaseChecker>.Instance), handler, time);
    }

    [Test]
    public async Task Check_Success_StoresTheReleasesAndTheTime()
    {
        // Arrange
        var setup = Create();

        // Act
        var snapshot = await setup.Checker.CheckAsync(isManual: false, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(snapshot.CheckedAt, Is.EqualTo(setup.Time.GetUtcNow()));
            Assert.That(snapshot.Error, Is.Null);
            Assert.That(snapshot.Releases.Select(release => release.Version), Is.EqualTo(new[] { "0.2.0" }));
            Assert.That(setup.Checker.Current, Is.SameAs(snapshot));
        }
    }

    [Test]
    public async Task Check_CheckDisabled_NeverCallsGitHub()
    {
        // Arrange
        var setup = Create(checkEnabled: false);

        // Act
        var snapshot = await setup.Checker.CheckAsync(isManual: true, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(setup.Handler.CallCount, Is.Zero);
            Assert.That(snapshot, Is.EqualTo(ReleaseSnapshot.Empty));
            Assert.That(setup.Checker.IsEnabled, Is.False);
        }
    }

    [Test]
    public async Task Check_ManualWithinSixtySeconds_DoesNotAskAgain()
    {
        // Arrange
        var setup = Create();
        await setup.Checker.CheckAsync(isManual: true, CancellationToken.None);
        setup.Time.Advance(TimeSpan.FromSeconds(59));

        // Act
        await setup.Checker.CheckAsync(isManual: true, CancellationToken.None);

        // Assert
        Assert.That(setup.Handler.CallCount, Is.EqualTo(1));
    }

    [Test]
    public async Task Check_ManualAfterSixtySeconds_AsksAgain()
    {
        // Arrange
        var setup = Create();
        await setup.Checker.CheckAsync(isManual: true, CancellationToken.None);
        setup.Time.Advance(TimeSpan.FromSeconds(60));

        // Act
        await setup.Checker.CheckAsync(isManual: true, CancellationToken.None);

        // Assert
        Assert.That(setup.Handler.CallCount, Is.EqualTo(2));
    }

    [Test]
    public async Task Check_BackgroundIsNotHeldBackByTheManualCooldown()
    {
        // Arrange
        var setup = Create();
        await setup.Checker.CheckAsync(isManual: true, CancellationToken.None);

        // Act
        await setup.Checker.CheckAsync(isManual: false, CancellationToken.None);

        // Assert
        Assert.That(setup.Handler.CallCount, Is.EqualTo(2));
    }

    [Test]
    public async Task Check_FailureRightAfterSuccess_KeepsTheKnownReleasesAndRecordsTheError()
    {
        // Arrange
        var setup = Create();
        await setup.Checker.CheckAsync(isManual: false, CancellationToken.None);
        setup.Time.Advance(TimeSpan.FromHours(12));
        setup.Handler.OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Status(HttpStatusCode.TooManyRequests));

        // Act
        var snapshot = await setup.Checker.CheckAsync(isManual: false, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(snapshot.Error, Is.EqualTo(UpgradeRules.CheckErrorRateLimited));
            Assert.That(snapshot.CheckedAt, Is.EqualTo(setup.Time.GetUtcNow()));
            Assert.That(snapshot.Releases.Select(release => release.Version), Is.EqualTo(new[] { "0.2.0" }));
        }
    }

    [Test]
    public async Task Check_SuccessAfterFailure_ClearsTheError()
    {
        // Arrange
        var setup = Create();
        setup.Handler.OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Status(HttpStatusCode.BadGateway));
        await setup.Checker.CheckAsync(isManual: false, CancellationToken.None);
        setup.Handler.OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Json("[]"));

        // Act
        var snapshot = await setup.Checker.CheckAsync(isManual: false, CancellationToken.None);

        // Assert
        Assert.That(snapshot.Error, Is.Null);
    }

    [Test]
    public async Task Check_ManyManualChecksAtOnce_AreMergedIntoOneRequest()
    {
        // Arrange
        var setup = Create();
        setup.Handler.OnSend = async (_, _) =>
        {
            await Task.Delay(100);
            return FakeFeedHandler.Json("[]");
        };

        // Act
        await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => setup.Checker.CheckAsync(isManual: true, CancellationToken.None)));

        // Assert
        Assert.That(setup.Handler.CallCount, Is.EqualTo(1));
    }

    [Test]
    public async Task Worker_RunOnce_ChecksAndSwallowsFailures()
    {
        // Arrange
        var setup = Create();
        var worker = new ReleaseCheckWorker(setup.Checker, ReleaseCheckSchedule.Default);

        // Act
        await worker.RunOnceAsync(CancellationToken.None);
        setup.Handler.OnSend = (_, _) => throw new InvalidOperationException("unexpected");
        setup.Time.Advance(TimeSpan.FromHours(12));

        // Assert：意外的例外不讓整個背景服務停下來。
        Assert.That(async () => await worker.RunOnceAsync(CancellationToken.None), Throws.Nothing);
        Assert.That(setup.Checker.Current.Releases, Has.Count.EqualTo(1));
    }

    [Test]
    public async Task Worker_Start_ChecksAfterTheFirstDelayAndStopsWhenTheHostStops()
    {
        // Arrange
        var setup = Create();
        var worker = new ReleaseCheckWorker(setup.Checker, new ReleaseCheckSchedule(TimeSpan.FromMilliseconds(20), TimeSpan.FromHours(1)));

        // Act
        await worker.StartAsync(CancellationToken.None);
        var deadline = DateTime.UtcNow.AddSeconds(5);
        while (setup.Handler.CallCount == 0 && DateTime.UtcNow < deadline)
        {
            await Task.Delay(10);
        }

        var stopTask = worker.StopAsync(CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(setup.Handler.CallCount, Is.EqualTo(1));
            Assert.That(await Task.WhenAny(stopTask, Task.Delay(TimeSpan.FromSeconds(5))), Is.SameAs(stopTask), "主機關閉時背景服務要停");
        }
    }

    [Test]
    public async Task Worker_StopBeforeTheFirstDelay_NeverChecks()
    {
        // Arrange
        var setup = Create();
        var worker = new ReleaseCheckWorker(setup.Checker, ReleaseCheckSchedule.Default);

        // Act
        await worker.StartAsync(CancellationToken.None);
        await worker.StopAsync(CancellationToken.None);

        // Assert
        Assert.That(setup.Handler.CallCount, Is.Zero);
    }

    [Test]
    public void DefaultSchedule_IsTheDocumentedOne()
    {
        using (Assert.EnterMultipleScope())
        {
            Assert.That(ReleaseCheckSchedule.Default.FirstDelay, Is.EqualTo(TimeSpan.FromMinutes(1)));
            Assert.That(ReleaseCheckSchedule.Default.Interval, Is.EqualTo(TimeSpan.FromHours(12)));
        }
    }

    private static (ReleaseChecker Checker, FakeFeedHandler Handler, CapturingLoggerProvider Logs) CreateWithLogs()
    {
        var handler = new FakeFeedHandler
        {
            OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Json(FakeFeedHandler.Array(FakeFeedHandler.Release("v0.2.0")))),
        };
        var options = new UpdatesOptions(true, "example-org/example", new Uri("https://api.example.test/"), null);
        var logs = new CapturingLoggerProvider();
        var logger = Microsoft.Extensions.Logging.LoggerFactoryExtensions.CreateLogger<ReleaseChecker>(new Microsoft.Extensions.Logging.LoggerFactory([logs]));
        var feed = new ReleaseFeed(new SingleHandlerClientFactory(handler), options, Build);
        return (new ReleaseChecker(feed, options, new ManualTimeProvider(), logger), handler, logs);
    }

    [Test]
    public async Task Check_UnexpectedException_RecordsInvalidResponseKeepsKnownReleasesAndLogsWithoutTheContent()
    {
        // Arrange
        var (checker, handler, logs) = CreateWithLogs();
        await checker.CheckAsync(isManual: false, CancellationToken.None);
        handler.OnSend = (_, _) => throw new InvalidOperationException("SECRET-RESPONSE-CONTENT");

        // Act
        var snapshot = await checker.CheckAsync(isManual: false, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(snapshot.Error, Is.EqualTo(UpgradeRules.CheckErrorInvalidResponse));
            Assert.That(snapshot.CheckedAt, Is.Not.Null);
            Assert.That(snapshot.Releases.Select(release => release.Version), Is.EqualTo(new[] { "0.2.0" }));
            Assert.That(logs.Entries.Any(entry => entry.Level == Microsoft.Extensions.Logging.LogLevel.Warning), Is.True);
            Assert.That(logs.Lines, Has.None.Contains("SECRET-RESPONSE-CONTENT"));
        }
    }

    [Test]
    public async Task Worker_UnexpectedException_StillUpdatesTheSnapshotError()
    {
        // Arrange
        var (checker, handler, _) = CreateWithLogs();
        handler.OnSend = (_, _) => throw new UriFormatException("bad");
        var worker = new ReleaseCheckWorker(checker, ReleaseCheckSchedule.Default);

        // Act
        await worker.RunOnceAsync(CancellationToken.None);

        // Assert
        Assert.That(checker.Current.Error, Is.EqualTo(UpgradeRules.CheckErrorInvalidResponse));
    }

    [Test]
    public void Check_CallerCancelled_StillThrowsCancellation()
    {
        // Arrange
        var (checker, handler, _) = CreateWithLogs();
        using var cts = new CancellationTokenSource();
        handler.OnSend = (_, _) =>
        {
            cts.Cancel();
            throw new OperationCanceledException(cts.Token);
        };

        // Assert
        Assert.ThrowsAsync<OperationCanceledException>(() => checker.CheckAsync(isManual: false, cts.Token));
    }
}
