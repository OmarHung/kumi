using PmTool.Api.Upgrades;

namespace PmTool.Api.Tests.Upgrades;

[TestFixture]
[Parallelizable(ParallelScope.All)]
public sealed class UpdaterHeartbeatFormTests
{
    private const string RunId = "0190a000-0000-7000-8000-0000000000c1";

    private static string Run(params (string Key, string Value)[] overrides)
    {
        var fields = new Dictionary<string, string>
        {
            ["protocol"] = "1",
            ["installState"] = "ready",
            ["installedVersion"] = "0.1.0",
            ["runId"] = RunId,
            ["runFrom"] = "0.1.0",
            ["runTo"] = "0.2.0",
            ["runState"] = "running",
            ["runStep"] = "backup",
            ["runError"] = "",
            ["runStartedAt"] = "1795000000",
            ["runFinishedAt"] = "",
            ["runBackup"] = "",
        };
        foreach (var (key, value) in overrides)
        {
            fields[key] = value;
        }

        return string.Join('&', fields.Select(pair => $"{pair.Key}={Uri.EscapeDataString(pair.Value)}"));
    }

    private static string Idle(params (string Key, string Value)[] overrides)
    {
        var fields = new Dictionary<string, string> { ["protocol"] = "1", ["installState"] = "ready", ["installedVersion"] = "" };
        foreach (var (key, value) in overrides)
        {
            fields[key] = value;
        }

        return string.Join('&', fields.Select(pair => $"{pair.Key}={Uri.EscapeDataString(pair.Value)}"));
    }

    [Test]
    public void TryParse_IdleHeartbeat_HasNoRun()
    {
        // Act
        var parsed = UpdaterHeartbeatForm.TryParse(Idle(), out var heartbeat, out var badField);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(parsed, Is.True);
            Assert.That(badField, Is.Null);
            Assert.That(heartbeat!.InstallState, Is.EqualTo("ready"));
            Assert.That(heartbeat.InstalledVersion, Is.Null);
            Assert.That(heartbeat.Run, Is.Null);
        }
    }

    [Test]
    public void TryParse_OnlyTheRequiredFields_IsAccepted() =>
        Assert.That(UpdaterHeartbeatForm.TryParse("protocol=1&installState=not_git", out var heartbeat, out _) && heartbeat!.Run is null, Is.True);

    [Test]
    public void TryParse_FullRun_ConvertsEveryField()
    {
        // Act
        var parsed = UpdaterHeartbeatForm.TryParse(
            Run(("runState", "rolled_back"), ("runStep", "rollback"), ("runError", "deploy_failed"), ("runFinishedAt", "1795000100"), ("runBackup", "pre-upgrade_2026-11-30.dump")),
            out var heartbeat,
            out _);

        // Assert
        var run = heartbeat!.Run!;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(parsed, Is.True);
            Assert.That(heartbeat.InstalledVersion, Is.EqualTo(new SemanticVersion(0, 1, 0)));
            Assert.That(run.RunId, Is.EqualTo(Guid.Parse(RunId)));
            Assert.That(run.FromVersion, Is.EqualTo("0.1.0"));
            Assert.That(run.ToVersion, Is.EqualTo("0.2.0"));
            Assert.That(run.State, Is.EqualTo("rolled_back"));
            Assert.That(run.Step, Is.EqualTo("rollback"));
            Assert.That(run.Error, Is.EqualTo("deploy_failed"));
            Assert.That(run.StartedAt, Is.EqualTo(DateTimeOffset.FromUnixTimeSeconds(1795000000)));
            Assert.That(run.FinishedAt, Is.EqualTo(DateTimeOffset.FromUnixTimeSeconds(1795000100)));
            Assert.That(run.BackupFile, Is.EqualTo("pre-upgrade_2026-11-30.dump"));
        }
    }

    [Test]
    public void TryParse_EmptyOptionalRunFields_BecomeNull()
    {
        // Act
        UpdaterHeartbeatForm.TryParse(Run(("runStep", "")), out var heartbeat, out _);

        // Assert
        var run = heartbeat!.Run!;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(run.Step, Is.Null);
            Assert.That(run.Error, Is.Null);
            Assert.That(run.FinishedAt, Is.Null);
            Assert.That(run.BackupFile, Is.Null);
        }
    }

    [TestCase("protocol", "2")]
    [TestCase("protocol", "")]
    [TestCase("protocol", "01")]
    [TestCase("protocol", " 1")]
    [TestCase("installState", "")]
    [TestCase("installState", "Ready")]
    [TestCase("installState", "weird")]
    [TestCase("installedVersion", "1.2")]
    [TestCase("installedVersion", "v0.1.0")]
    [TestCase("installedVersion", "0.1.0\n")]
    [TestCase("runId", "not-a-guid")]
    [TestCase("runId", "{0190a000-0000-7000-8000-0000000000c1}")]
    [TestCase("runId", "0190a00000007000800000000000000c1")]
    [TestCase("runFrom", "")]
    [TestCase("runFrom", "0.1")]
    [TestCase("runTo", "")]
    [TestCase("runTo", "01.2.3")]
    [TestCase("runState", "")]
    [TestCase("runState", "Running")]
    [TestCase("runState", "paused")]
    [TestCase("runStep", "teleport")]
    [TestCase("runStep", "Backup")]
    [TestCase("runError", "Has Space")]
    [TestCase("runError", "UPPER")]
    [TestCase("runError", "with-dash")]
    [TestCase("runBackup", "../etc/passwd")]
    [TestCase("runBackup", "a b")]
    [TestCase("runBackup", "<script>")]
    [TestCase("runStartedAt", "")]
    [TestCase("runStartedAt", "abc")]
    [TestCase("runStartedAt", "-5")]
    [TestCase("runStartedAt", "+5")]
    [TestCase("runStartedAt", "0")]
    [TestCase("runStartedAt", "1.5")]
    [TestCase("runStartedAt", "99999999999")]
    [TestCase("runStartedAt", "٣٣٣٣")]
    [TestCase("runFinishedAt", "x")]
    [TestCase("runFinishedAt", "99999999999")]
    public void TryParse_BadField_IsRejectedAndNamed(string field, string value)
    {
        // Act
        var parsed = UpdaterHeartbeatForm.TryParse(Run((field, value)), out var heartbeat, out var badField);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(parsed, Is.False);
            Assert.That(heartbeat, Is.Null);
            Assert.That(badField, Is.EqualTo(field));
        }
    }

    [TestCase("runError", 41)]
    [TestCase("runBackup", 121)]
    public void TryParse_ValueLongerThanTheLimit_IsRejected(string field, int length)
    {
        // Act
        var parsed = UpdaterHeartbeatForm.TryParse(Run((field, new string('a', length))), out _, out var badField);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(parsed, Is.False);
            Assert.That(badField, Is.EqualTo(field));
        }
    }

    [TestCase("runError", 40)]
    [TestCase("runBackup", 120)]
    public void TryParse_ValueAtTheLimit_IsAccepted(string field, int length) =>
        Assert.That(UpdaterHeartbeatForm.TryParse(Run((field, new string('a', length))), out _, out _), Is.True);

    [TestCase("runFrom", "0.1.0")]
    [TestCase("runTo", "0.2.0")]
    [TestCase("runState", "running")]
    [TestCase("runStep", "backup")]
    [TestCase("runError", "busy")]
    [TestCase("runStartedAt", "1795000000")]
    [TestCase("runFinishedAt", "1795000100")]
    [TestCase("runBackup", "x.dump")]
    public void TryParse_RunDetailsWithoutARunId_AreRejected(string field, string value)
    {
        // Act
        var parsed = UpdaterHeartbeatForm.TryParse(Idle((field, value)), out _, out var badField);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(parsed, Is.False);
            Assert.That(badField, Is.EqualTo(field));
        }
    }

    [TestCase("protocol=1&protocol=1&installState=ready")]
    [TestCase("protocol=1&installState=ready&installState=dirty")]
    [TestCase("")]
    [TestCase("%%%")]
    [TestCase("installState=ready")]
    [TestCase("protocol=1")]
    public void TryParse_DuplicatedOrMissingOrMalformedBody_IsRejected(string body) =>
        Assert.That(UpdaterHeartbeatForm.TryParse(body, out _, out _), Is.False);

    [Test]
    public void TryParse_UnknownExtraFields_AreIgnored() =>
        Assert.That(UpdaterHeartbeatForm.TryParse(Idle(("somethingNew", "x")), out _, out _), Is.True);

    [TestCase("running", "1795000100")]
    [TestCase("succeeded", "")]
    [TestCase("failed", "")]
    [TestCase("rolled_back", "")]
    [TestCase("rejected", "")]
    [TestCase("succeeded", "1794999999")]
    public void TryParse_FinishTimeThatDoesNotMatchTheState_IsRejectedAndNamed(string state, string finishedAt)
    {
        // Act
        var parsed = UpdaterHeartbeatForm.TryParse(Run(("runState", state), ("runFinishedAt", finishedAt)), out _, out var badField);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(parsed, Is.False);
            Assert.That(badField, Is.EqualTo("runFinishedAt"));
        }
    }

    [TestCase("succeeded")]
    [TestCase("failed")]
    [TestCase("rolled_back")]
    [TestCase("rejected")]
    public void TryParse_TerminalStateFinishedTheSameSecondItStarted_IsAccepted(string state) =>
        Assert.That(UpdaterHeartbeatForm.TryParse(Run(("runState", state), ("runFinishedAt", "1795000000")), out _, out _), Is.True);
}
