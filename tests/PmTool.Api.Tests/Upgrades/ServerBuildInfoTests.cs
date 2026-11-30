using PmTool.Api.Upgrades;

namespace PmTool.Api.Tests.Upgrades;

[TestFixture]
[Parallelizable(ParallelScope.All)]
public sealed class ServerBuildInfoTests
{
    [Test]
    public void FromAssembly_TheApiAssembly_ReportsTheVersionInTheProjectFile()
    {
        // Act
        var info = ServerBuildInfo.FromAssembly(typeof(UpdatesOptions).Assembly);

        // Assert：測試的組建沒有帶建置參數，所以是本機建置、沒有未提交的修改標記。
        using (Assert.EnterMultipleScope())
        {
            Assert.That(info.Version, Is.EqualTo(new SemanticVersion(0, 1, 0)));
            Assert.That(info.Build, Is.EqualTo(ServerBuildInfo.LocalBuild));
            Assert.That(info.IsDirty, Is.False);
            Assert.That(info.Commit, Is.Null.Or.Matches("^[0-9a-f]{40}$"));
        }
    }
}
