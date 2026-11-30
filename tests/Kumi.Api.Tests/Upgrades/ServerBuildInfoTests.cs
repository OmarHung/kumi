using Kumi.Api.Upgrades;

namespace Kumi.Api.Tests.Upgrades;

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
            Assert.That(info.Version.ToString(), Is.EqualTo(ProjectFileVersion()));
            Assert.That(info.Build, Is.EqualTo(ServerBuildInfo.LocalBuild));
            Assert.That(info.IsDirty, Is.False);
            Assert.That(info.Commit, Is.Null.Or.Matches("^[0-9a-f]{40}$"));
        }
    }

    /// <summary>專案檔（src/Kumi.Api/Kumi.Api.csproj）寫的 &lt;Version&gt;：發版時 prepare.sh 改它，這個測試跟著它走。</summary>
    private static string ProjectFileVersion()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "Kumi.slnx")))
        {
            directory = directory.Parent;
        }

        Assert.That(directory, Is.Not.Null, "找不到 repo 的根目錄（Kumi.slnx）");
        var project = File.ReadAllText(Path.Combine(directory!.FullName, "src", "Kumi.Api", "Kumi.Api.csproj"));
        var match = System.Text.RegularExpressions.Regex.Match(project, "<Version>([^<]+)</Version>");
        Assert.That(match.Success, Is.True, "專案檔裡沒有 <Version>");
        return match.Groups[1].Value;
    }
}
