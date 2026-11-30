using PmTool.Api.Upgrades;

namespace PmTool.Api.Tests.Upgrades;

[TestFixture]
[Parallelizable(ParallelScope.All)]
public sealed class SemanticVersionTests
{
    [TestCase("0.0.0", 0, 0, 0)]
    [TestCase("0.1.0", 0, 1, 0)]
    [TestCase("1.20.300", 1, 20, 300)]
    [TestCase("10.0.9", 10, 0, 9)]
    public void TryParse_ValidVersion_ReturnsTheSegments(string text, int major, int minor, int patch)
    {
        // Act
        var parsed = SemanticVersion.TryParse(text, out var version);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(parsed, Is.True);
            Assert.That(version, Is.EqualTo(new SemanticVersion(major, minor, patch)));
            Assert.That(version!.ToString(), Is.EqualTo(text));
        }
    }

    [TestCase(null)]
    [TestCase("")]
    [TestCase("1")]
    [TestCase("1.2")]
    [TestCase("1.2.3.4")]
    [TestCase("01.2.3")]
    [TestCase("1.02.3")]
    [TestCase("1.2.03")]
    [TestCase("v1.2.3")]
    [TestCase("1.2.3-rc1")]
    [TestCase("1.2.3+build")]
    [TestCase(" 1.2.3")]
    [TestCase("1.2.3 ")]
    [TestCase("1.2.3\n")]
    [TestCase("-1.2.3")]
    [TestCase("1.2.x")]
    [TestCase("１.２.３")]
    [TestCase("1.2.9999999999")]
    public void TryParse_InvalidVersion_ReturnsFalse(string? text)
    {
        // Act
        var parsed = SemanticVersion.TryParse(text, out var version);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(parsed, Is.False);
            Assert.That(version, Is.Null);
        }
    }

    [TestCase("v0.2.0", true)]
    [TestCase("v10.0.1", true)]
    [TestCase("0.2.0", false)]
    [TestCase("V0.2.0", false)]
    [TestCase("v", false)]
    [TestCase("v0.2", false)]
    [TestCase("v0.2.0-beta", false)]
    [TestCase("vv0.2.0", false)]
    [TestCase("release-0.2.0", false)]
    public void TryParseTag_OnlyAcceptsLowercaseVPlusVersion(string tag, bool expected) =>
        Assert.That(SemanticVersion.TryParseTag(tag, out _), Is.EqualTo(expected));

    [TestCase("0.1.0", "0.2.0")]
    [TestCase("0.9.9", "0.10.0")]
    [TestCase("1.0.0", "2.0.0")]
    [TestCase("1.2.3", "1.2.4")]
    [TestCase("1.9.0", "1.10.0")]
    public void CompareTo_NumericPerSegment_NotAsText(string lower, string higher)
    {
        // Arrange
        SemanticVersion.TryParse(lower, out var low);
        SemanticVersion.TryParse(higher, out var high);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(low! < high!, Is.True);
            Assert.That(high! > low!, Is.True);
            Assert.That(low!.CompareTo(high), Is.LessThan(0));
            Assert.That(high!.CompareTo(low), Is.GreaterThan(0));
            Assert.That(low <= high, Is.True);
            Assert.That(high >= low, Is.True);
        }
    }

    [Test]
    public void CompareTo_EqualVersions_IsZero() =>
        Assert.That(new SemanticVersion(1, 2, 3).CompareTo(new SemanticVersion(1, 2, 3)), Is.Zero);
}
