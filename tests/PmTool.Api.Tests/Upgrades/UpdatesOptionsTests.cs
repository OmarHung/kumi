using Microsoft.Extensions.Configuration;
using PmTool.Api.Upgrades;

namespace PmTool.Api.Tests.Upgrades;

[TestFixture]
[Parallelizable(ParallelScope.All)]
public sealed class UpdatesOptionsTests
{
    private static readonly string ValidToken = "kup_" + new string('a', 43);

    private static IConfiguration Config(params (string Key, string? Value)[] values) =>
        new ConfigurationBuilder().AddInMemoryCollection(values.Select(pair => new KeyValuePair<string, string?>(pair.Key, pair.Value))).Build();

    [Test]
    public void Read_NothingSet_UsesTheDefaults()
    {
        // Act
        var options = UpdatesOptions.Read(Config());

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(options.CheckEnabled, Is.True);
            Assert.That(options.Repository, Is.EqualTo("OmarHung/kumi"));
            Assert.That(options.ApiBaseUrl.AbsoluteUri, Is.EqualTo("https://api.github.com/"));
            Assert.That(options.UpdaterToken, Is.Null);
            Assert.That(options.DeployedAt, Is.Null);
            Assert.That(options.ReleasesPageUrl, Is.EqualTo("https://github.com/OmarHung/kumi/releases"));
        }
    }

    [Test]
    public void Read_AllSettings_AreUsed()
    {
        // Act
        var options = UpdatesOptions.Read(Config(
            (UpdatesOptions.CheckEnabledSetting, "false"),
            (UpdatesOptions.RepositorySetting, "example-org/example.repo_1"),
            (UpdatesOptions.ApiBaseUrlSetting, "http://localhost:5055/"),
            (UpdatesOptions.UpdaterTokenSetting, $" {ValidToken} ")));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(options.CheckEnabled, Is.False);
            Assert.That(options.Repository, Is.EqualTo("example-org/example.repo_1"));
            Assert.That(options.ApiBaseUrl.Port, Is.EqualTo(5055));
            Assert.That(options.UpdaterToken, Is.EqualTo(ValidToken));
        }
    }

    [TestCase("2026-11-30T15:40:00+08:00")]
    [TestCase("2026-11-30T07:40:00Z")]
    public void Read_DeployedAt_IsKeptInUtc(string value)
    {
        // Act
        var options = UpdatesOptions.Read(Config((UpdatesOptions.DeployedAtSetting, value)));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(options.DeployedAt, Is.EqualTo(new DateTimeOffset(2026, 11, 30, 7, 40, 0, TimeSpan.Zero)));
            Assert.That(options.DeployedAt!.Value.Offset, Is.EqualTo(TimeSpan.Zero));
        }
    }

    [TestCase("yesterday")]
    [TestCase("2026-13-01T00:00:00Z")]
    [TestCase("1700000000")]
    public void Read_BadDeployedAt_Throws(string value) =>
        Assert.That(() => UpdatesOptions.Read(Config((UpdatesOptions.DeployedAtSetting, value))),
            Throws.InvalidOperationException.With.Message.Contains(UpdatesOptions.DeployedAtSetting));

    [TestCase("no-slash")]
    [TestCase("a/b/c")]
    [TestCase("/repo")]
    [TestCase("owner/")]
    [TestCase("own er/repo")]
    [TestCase("owner/re?po")]
    public void Read_BadRepository_Throws(string repository) =>
        Assert.That(() => UpdatesOptions.Read(Config((UpdatesOptions.RepositorySetting, repository))),
            Throws.InvalidOperationException.With.Message.Contains(UpdatesOptions.RepositorySetting));

    [TestCase("not a url")]
    [TestCase("api.github.com")]
    [TestCase("ftp://example.com")]
    [TestCase("https://user:pass@example.com")]
    [TestCase("https://example.com/?x=1")]
    [TestCase("https://example.com/#frag")]
    public void Read_BadApiBaseUrl_Throws(string url) =>
        Assert.That(() => UpdatesOptions.Read(Config((UpdatesOptions.ApiBaseUrlSetting, url))),
            Throws.InvalidOperationException.With.Message.Contains(UpdatesOptions.ApiBaseUrlSetting));

    [TestCase("kup_", 42, 'a')]
    [TestCase("kup_", 44, 'a')]
    [TestCase("pmt_", 43, 'a')]
    [TestCase("kup_", 43, '+')]
    public void Read_BadToken_ThrowsWithoutEchoingTheValue(string prefix, int length, char fill)
    {
        // Arrange
        var token = prefix + new string(fill, length);

        // Act
        var exception = Assert.Throws<InvalidOperationException>(() => UpdatesOptions.Read(Config((UpdatesOptions.UpdaterTokenSetting, token))));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(exception!.Message, Does.Contain(UpdatesOptions.UpdaterTokenSetting));
            Assert.That(exception.Message, Does.Not.Contain(token[4..]));
        }
    }

    [Test]
    public void Read_BadCheckEnabledFlag_Throws() =>
        Assert.That(() => UpdatesOptions.Read(Config((UpdatesOptions.CheckEnabledSetting, "maybe"))), Throws.InvalidOperationException);
}
