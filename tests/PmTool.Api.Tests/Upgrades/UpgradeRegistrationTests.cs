using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using PmTool.Api.Tests.Support;
using PmTool.Api.Upgrades;

namespace PmTool.Api.Tests.Upgrades;

/// <summary>設定在啟動時驗證、背景檢查只在開著時註冊。</summary>
[TestFixture]
[Parallelizable(ParallelScope.All)]
public sealed class UpgradeRegistrationTests
{
    private static ApiFactory FactoryWith(params (string Key, string Value)[] settings) => new(
        FakeBlueprintValidator.Passing(),
        new ApiFactoryOptions { Settings = settings.ToDictionary(pair => pair.Key, pair => (string?)pair.Value) });

    [TestCase(UpdatesOptions.RepositorySetting, "not-a-repo")]
    [TestCase(UpdatesOptions.ApiBaseUrlSetting, "ftp://example.test")]
    [TestCase(UpdatesOptions.UpdaterTokenSetting, "kup_too-short")]
    [TestCase(UpdatesOptions.CheckEnabledSetting, "perhaps")]
    [TestCase(UpdatesOptions.DeployedAtSetting, "yesterday")]
    public void Startup_BadUpdatesSetting_FailsTheHostStart(string key, string value)
    {
        // Arrange
        using var factory = FactoryWith((key, value));

        // Assert
        Assert.That(() => factory.CreateClient(), Throws.InvalidOperationException.With.Message.Contains(key));
    }

    [Test]
    public void Startup_CheckDisabled_DoesNotRegisterTheBackgroundCheck()
    {
        // Arrange
        using var factory = FactoryWith((UpdatesOptions.CheckEnabledSetting, "false"));

        // Assert
        Assert.That(factory.Services.GetServices<IHostedService>().OfType<ReleaseCheckWorker>(), Is.Empty);
    }

    [Test]
    public void Startup_CheckEnabled_RegistersTheBackgroundCheck()
    {
        // Arrange
        using var factory = FactoryWith((UpdatesOptions.CheckEnabledSetting, "true"));

        // Assert
        Assert.That(factory.Services.GetServices<IHostedService>().OfType<ReleaseCheckWorker>(), Has.Exactly(1).Items);
    }
}
