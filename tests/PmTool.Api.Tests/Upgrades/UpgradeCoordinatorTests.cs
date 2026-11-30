using PmTool.Api.Tests.Support;
using PmTool.Api.Upgrades;

namespace PmTool.Api.Tests.Upgrades;

[TestFixture]
[Parallelizable(ParallelScope.All)]
public sealed class UpgradeCoordinatorTests
{
    private static readonly UpgradeRequester Owner = new(Guid.Parse("0190a000-0000-7000-8000-0000000000b1"), "Owner Example");
    private static readonly SemanticVersion Target = new(0, 2, 0);

    private sealed record Setup(UpgradeCoordinator Coordinator, ManualTimeProvider Time);

    private static Setup Create() => CreateWith(new ManualTimeProvider());

    private static Setup CreateWith(ManualTimeProvider time) => new(new UpgradeCoordinator(time), time);

    private static UpdaterHeartbeat Beat(string installState = "ready", UpgradeRun? run = null) =>
        new(installState, new SemanticVersion(0, 1, 0), run);

    private static UpgradeRun Run(Guid id, string state = "running", string? step = "backup", DateTimeOffset? startedAt = null) =>
        new(id, "0.1.0", "0.2.0", state, step, null, startedAt ?? new DateTimeOffset(2026, 11, 13, 9, 0, 0, TimeSpan.Zero), null, null);

    private static Guid Request(Setup setup)
    {
        var result = setup.Coordinator.RequestUpgrade(Target, isKnownRelease: true, Owner);
        Assert.That(result.Outcome, Is.EqualTo(UpgradeRequestOutcome.Accepted));
        return result.RequestId!.Value;
    }

    [Test]
    public void Snapshot_NeverHeardFromTheUpdater_IsOfflineAndEmpty()
    {
        // Act
        var status = Create().Coordinator.Snapshot();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(status.IsOnline, Is.False);
            Assert.That(status.LastSeenAt, Is.Null);
            Assert.That(status.InstallState, Is.Null);
            Assert.That(status.Pending, Is.Null);
            Assert.That(status.Run, Is.Null);
        }
    }

    [Test]
    public void Heartbeat_IsRecordedAndTheUpdaterStaysOnlineForFortyFiveSeconds()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat("dirty"));

        // Act
        setup.Time.Advance(TimeSpan.FromSeconds(45));
        var online = setup.Coordinator.Snapshot();
        setup.Time.Advance(TimeSpan.FromSeconds(1));
        var offline = setup.Coordinator.Snapshot();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(online.IsOnline, Is.True);
            Assert.That(online.InstallState, Is.EqualTo("dirty"));
            Assert.That(online.InstalledVersion, Is.EqualTo(new SemanticVersion(0, 1, 0)));
            Assert.That(offline.IsOnline, Is.False);
            Assert.That(offline.InstallState, Is.EqualTo("dirty"), "離線之後仍保留最後一次的回報");
        }
    }

    [Test]
    public void Request_UpdaterNeverSeen_IsOffline() =>
        Assert.That(Create().Coordinator.RequestUpgrade(Target, true, Owner).Outcome, Is.EqualTo(UpgradeRequestOutcome.UpdaterOffline));

    [Test]
    public void Request_UpdaterWentQuiet_IsOffline()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat());
        setup.Time.Advance(TimeSpan.FromSeconds(46));

        // Assert
        Assert.That(setup.Coordinator.RequestUpgrade(Target, true, Owner).Outcome, Is.EqualTo(UpgradeRequestOutcome.UpdaterOffline));
    }

    [TestCase("not_git")]
    [TestCase("dirty")]
    [TestCase("not_release")]
    [TestCase("unknown")]
    public void Request_InstallNotReady_IsRefused(string installState)
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat(installState));

        // Assert
        Assert.That(setup.Coordinator.RequestUpgrade(Target, true, Owner).Outcome, Is.EqualTo(UpgradeRequestOutcome.InstallNotReady));
    }

    [Test]
    public void Request_UnknownRelease_IsRefusedAfterTheOtherChecks()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat());

        // Assert
        Assert.That(setup.Coordinator.RequestUpgrade(Target, false, Owner).Outcome, Is.EqualTo(UpgradeRequestOutcome.ReleaseUnknown));
    }

    [Test]
    public void Request_Ready_CreatesAPendingRequestWithWhoAskedAndWhen()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat());

        // Act
        var requestId = Request(setup);
        var pending = setup.Coordinator.Snapshot().Pending;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(pending!.RequestId, Is.EqualTo(requestId));
            Assert.That(pending.Version, Is.EqualTo(Target));
            Assert.That(pending.RequestedBy, Is.EqualTo(Owner));
            Assert.That(pending.RequestedAt, Is.EqualTo(setup.Time.GetUtcNow()));
        }
    }

    [Test]
    public void Request_AlreadyPending_IsInProgress()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat());
        Request(setup);

        // Assert
        Assert.That(setup.Coordinator.RequestUpgrade(Target, true, Owner).Outcome, Is.EqualTo(UpgradeRequestOutcome.InProgress));
    }

    [Test]
    public void Request_ARunIsRunning_IsInProgress()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat(run: Run(Guid.NewGuid())));

        // Assert
        Assert.That(setup.Coordinator.RequestUpgrade(Target, true, Owner).Outcome, Is.EqualTo(UpgradeRequestOutcome.InProgress));
    }

    [Test]
    public void Heartbeat_WithoutARun_ClearsTheRecordedRun()
    {
        // Arrange：主機上的人處理完失敗、執行了 updater.sh acknowledge，更新程式之後的心跳不再帶那次執行
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat(run: Run(Guid.NewGuid(), state: "failed", step: "rollback")));

        // Act
        setup.Coordinator.RecordHeartbeat(Beat());

        // Assert
        Assert.That(setup.Coordinator.Snapshot().Run, Is.Null);
    }

    [Test]
    public void Request_AfterTheLastRunFinished_IsAccepted()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat(run: Run(Guid.NewGuid(), state: "failed", step: null)));

        // Assert
        Assert.That(setup.Coordinator.RequestUpgrade(Target, true, Owner).Outcome, Is.EqualTo(UpgradeRequestOutcome.Accepted));
    }

    [Test]
    public void Heartbeat_WithAPendingRequestAndNoRun_ReturnsTheUpgradeAction()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat());
        var requestId = Request(setup);

        // Act
        var action = setup.Coordinator.RecordHeartbeat(Beat());

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(action!.RequestId, Is.EqualTo(requestId));
            Assert.That(action.Version, Is.EqualTo(Target));
        }
    }

    [Test]
    public void Heartbeat_ThePreviousFinishedRun_StillGetsTheUpgradeAction()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat());
        Request(setup);

        // Act
        var action = setup.Coordinator.RecordHeartbeat(Beat(run: Run(Guid.NewGuid(), state: "succeeded", step: null)));

        // Assert
        Assert.That(action, Is.Not.Null);
    }

    [Test]
    public void Heartbeat_AnotherRunIsRunning_GetsNoAction_AndTheRequestStaysPending()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat());
        Request(setup);

        // Act
        var action = setup.Coordinator.RecordHeartbeat(Beat(run: Run(Guid.NewGuid())));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(action, Is.Null);
            Assert.That(setup.Coordinator.Snapshot().Pending, Is.Not.Null);
        }
    }

    [Test]
    public void Heartbeat_CarryingTheRequestId_AdoptsTheRequestAndRecordsTheRun()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat());
        var requestId = Request(setup);
        setup.Coordinator.RecordHeartbeat(Beat());

        // Act
        var action = setup.Coordinator.RecordHeartbeat(Beat(run: Run(requestId, step: "pull")));
        var status = setup.Coordinator.Snapshot();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(action, Is.Null);
            Assert.That(status.Pending, Is.Null);
            Assert.That(status.Run!.RunId, Is.EqualTo(requestId));
            Assert.That(status.Run.Step, Is.EqualTo("pull"));
        }
    }

    [Test]
    public void Heartbeat_AdoptsEvenWhenItArrivesAfterTheRequestExpired()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat());
        var requestId = Request(setup);
        setup.Coordinator.RecordHeartbeat(Beat());
        setup.Time.Advance(TimeSpan.FromSeconds(121));

        // Act：更新程式在期限後才回報，但那個升級確實已經在跑。
        setup.Coordinator.RecordHeartbeat(Beat(run: Run(requestId)));

        // Assert
        Assert.That(setup.Coordinator.Snapshot().Run!.RunId, Is.EqualTo(requestId));
    }

    [Test]
    public void Heartbeat_RunProgress_ReplacesTheStoredRun()
    {
        // Arrange
        var setup = Create();
        var runId = Guid.NewGuid();
        setup.Coordinator.RecordHeartbeat(Beat(run: Run(runId, step: "backup")));

        // Act
        setup.Coordinator.RecordHeartbeat(Beat(run: Run(runId, state: "rolled_back", step: "rollback") with { Error = "deploy_failed", BackupFile = "pre-upgrade-1.dump" }));
        var run = setup.Coordinator.Snapshot().Run!;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(run.State, Is.EqualTo("rolled_back"));
            Assert.That(run.Error, Is.EqualTo("deploy_failed"));
            Assert.That(run.BackupFile, Is.EqualTo("pre-upgrade-1.dump"));
        }
    }

    [Test]
    public void Pending_NotAdoptedWithinTwoMinutes_IsDiscarded()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat());
        Request(setup);

        // Act
        setup.Time.Advance(TimeSpan.FromSeconds(120));
        var stillThere = setup.Coordinator.Snapshot().Pending;
        setup.Time.Advance(TimeSpan.FromSeconds(1));
        var gone = setup.Coordinator.Snapshot().Pending;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(stillThere, Is.Not.Null);
            Assert.That(gone, Is.Null);
        }
    }

    [Test]
    public void Heartbeat_ExpiredRequest_IsNotHandedOut()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat());
        Request(setup);
        setup.Time.Advance(TimeSpan.FromSeconds(121));

        // Assert
        Assert.That(setup.Coordinator.RecordHeartbeat(Beat()), Is.Null);
    }

    [Test]
    public void Request_AfterTheOldOneExpired_IsAcceptedAgain()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat());
        Request(setup);
        setup.Time.Advance(TimeSpan.FromSeconds(30));
        setup.Coordinator.RecordHeartbeat(Beat());
        setup.Time.Advance(TimeSpan.FromSeconds(91));
        setup.Coordinator.RecordHeartbeat(Beat());

        // Assert
        Assert.That(setup.Coordinator.RequestUpgrade(Target, true, Owner).Outcome, Is.EqualTo(UpgradeRequestOutcome.Accepted));
    }

    [Test]
    public void Cancel_NothingPending_IsDone() =>
        Assert.That(Create().Coordinator.Cancel(), Is.EqualTo(UpgradeCancelOutcome.Done));

    [Test]
    public void Cancel_PendingNotYetHandedOut_RemovesIt()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat());
        Request(setup);

        // Act
        var outcome = setup.Coordinator.Cancel();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(outcome, Is.EqualTo(UpgradeCancelOutcome.Done));
            Assert.That(setup.Coordinator.Snapshot().Pending, Is.Null);
            Assert.That(setup.Coordinator.RecordHeartbeat(Beat()), Is.Null, "取消之後不會再交給更新程式");
        }
    }

    [Test]
    public void Cancel_AlreadyHandedToTheUpdater_IsAlreadyStarted()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat());
        Request(setup);
        setup.Coordinator.RecordHeartbeat(Beat());

        // Assert
        Assert.That(setup.Coordinator.Cancel(), Is.EqualTo(UpgradeCancelOutcome.AlreadyStarted));
    }

    [Test]
    public void Cancel_RequestAdoptedAndStillRunning_IsAlreadyStarted()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat());
        var requestId = Request(setup);
        setup.Coordinator.RecordHeartbeat(Beat());
        setup.Coordinator.RecordHeartbeat(Beat(run: Run(requestId)));

        // Assert
        Assert.That(setup.Coordinator.Cancel(), Is.EqualTo(UpgradeCancelOutcome.AlreadyStarted));
    }

    [Test]
    public void Cancel_RequestAdoptedAndFinished_IsDone()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat());
        var requestId = Request(setup);
        setup.Coordinator.RecordHeartbeat(Beat(run: Run(requestId)));
        setup.Coordinator.RecordHeartbeat(Beat(run: Run(requestId, state: "succeeded", step: null)));

        // Assert
        Assert.That(setup.Coordinator.Cancel(), Is.EqualTo(UpgradeCancelOutcome.Done));
    }

    [Test]
    public void Cancel_ARunStartedFromTheHostByHandAndStillRunning_IsAlreadyStarted()
    {
        // Arrange：不管是誰觸發的，正在跑的升級都不能用取消停下來。
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat(run: Run(Guid.NewGuid())));

        // Assert
        Assert.That(setup.Coordinator.Cancel(), Is.EqualTo(UpgradeCancelOutcome.AlreadyStarted));
    }

    [Test]
    public async Task ConcurrentHeartbeatsAndRequests_NeverHandOutTwoDifferentRequests()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat());

        // Act
        var requests = Enumerable.Range(0, 32)
            .Select(_ => Task.Run(() => setup.Coordinator.RequestUpgrade(Target, true, Owner)))
            .ToArray();
        var beats = Enumerable.Range(0, 32).Select(_ => Task.Run(() => setup.Coordinator.RecordHeartbeat(Beat()))).ToArray();
        await Task.WhenAll(requests.Cast<Task>().Concat(beats));

        // Assert
        var accepted = requests.Select(task => task.Result).Where(result => result.Outcome == UpgradeRequestOutcome.Accepted).ToArray();
        var handedOut = beats.Select(task => task.Result?.RequestId).Where(id => id is not null).Distinct().ToArray();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(accepted, Has.Length.EqualTo(1));
            Assert.That(handedOut.Length, Is.LessThanOrEqualTo(1));
        }
    }

    [Test]
    public void Cancel_RequestExpiredAfterBeingHandedOut_AndTheUpdaterReportsItsRunLater_IsAlreadyStarted()
    {
        // Arrange：更新程式領走了，但在要求過期之後才回報執行。
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat());
        var requestId = Request(setup);
        setup.Coordinator.RecordHeartbeat(Beat());
        setup.Time.Advance(UpgradeRules.PendingRequestLifetime + TimeSpan.FromSeconds(1));
        _ = setup.Coordinator.Snapshot();
        setup.Coordinator.RecordHeartbeat(Beat(run: Run(requestId)));

        // Assert
        Assert.That(setup.Coordinator.Cancel(), Is.EqualTo(UpgradeCancelOutcome.AlreadyStarted));
    }

    [Test]
    public void Heartbeat_LateRunningForAnAlreadyFinishedRun_DoesNotOverwriteTheFinalState()
    {
        // Arrange
        var setup = Create();
        var runId = Guid.NewGuid();
        var finished = Run(runId, state: "succeeded", step: null) with { FinishedAt = new DateTimeOffset(2026, 11, 13, 9, 5, 0, TimeSpan.Zero) };
        setup.Coordinator.RecordHeartbeat(Beat(run: finished));

        // Act
        setup.Coordinator.RecordHeartbeat(Beat(run: Run(runId, step: "verify")));

        // Assert
        var run = setup.Coordinator.Snapshot().Run!;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(run.State, Is.EqualTo("succeeded"));
            Assert.That(run.FinishedAt, Is.EqualTo(finished.FinishedAt));
            Assert.That(run.Step, Is.Null);
        }
    }

    [Test]
    public void Heartbeat_RunningForANewRunAfterAFinishedOne_ReplacesIt()
    {
        // Arrange
        var setup = Create();
        setup.Coordinator.RecordHeartbeat(Beat(run: Run(Guid.NewGuid(), state: "failed", step: null)));
        var next = Guid.NewGuid();

        // Act
        setup.Coordinator.RecordHeartbeat(Beat(run: Run(next)));

        // Assert
        Assert.That(setup.Coordinator.Snapshot().Run!.RunId, Is.EqualTo(next));
    }
}
